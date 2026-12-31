import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, act, within, renderHook, cleanup } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  KanbanBoard,
  buildSwimlaneRows,
  computeSwimlaneHeatmap,
  groupStoriesByCell,
  useKanbanOrderQueue,
  type KanbanEpic,
  type KanbanMember,
  type KanbanMilestone,
  type KanbanPointOption,
  type KanbanStatus,
  type KanbanSwimlane,
  type KanbanUserStory,
} from './index';

const STATUSES: KanbanStatus[] = [
  { id: 1, name: 'New', slug: 'new', color: 'oklch(0.6 0.12 240)', order: 1, isClosed: false, wipLimit: null },
  { id: 2, name: 'In Progress', slug: 'in-progress', color: 'oklch(0.65 0.16 55)', order: 2, isClosed: false, wipLimit: 1 },
  { id: 3, name: 'Done', slug: 'done', color: 'oklch(0.62 0.16 145)', order: 3, isClosed: true, wipLimit: null },
];

const SWIMLANES: KanbanSwimlane[] = [
  { id: 10, name: 'Platform', order: 1 },
  { id: 20, name: 'Mobile', order: 2 },
];

const MEMBERS: KanbanMember[] = [
  { id: 101, fullName: 'Ada Lovelace', username: 'ada' },
  { id: 102, fullName: 'Grace Hopper', username: 'grace' },
];

const EPICS: KanbanEpic[] = [
  { id: 201, ref: 12, subject: 'Realtime Sync', color: 'oklch(0.6 0.18 300)' },
];

const MILESTONES: KanbanMilestone[] = [
  { id: 301, name: 'Sprint 14', slug: 'sprint-14', closed: false },
];

const POINT_OPTIONS: KanbanPointOption[] = [
  { id: 1, name: '?', value: null },
  { id: 2, name: '2', value: 2 },
  { id: 3, name: '5', value: 5 },
];

const STORIES: KanbanUserStory[] = [
  {
    id: 1,
    ref: 101,
    subject: 'Implement sticky axes',
    statusId: 1,
    swimlaneId: 10,
    kanbanOrder: 1,
    assignedToId: 101,
    totalPoints: 3,
    milestoneId: 301,
    epics: [EPICS[0]],
    isBlocked: true,
    blockedNote: 'Waiting on token',
    version: 1,
  },
  {
    id: 2,
    ref: 102,
    subject: 'Add collapsed heatmap bar',
    statusId: 2,
    swimlaneId: 10,
    kanbanOrder: 1,
    assignedToId: 102,
    totalPoints: 5,
    milestoneId: null,
    epics: [],
    isBlocked: false,
    version: 1,
  },
  {
    id: 3,
    ref: 103,
    subject: 'Fix WIP counter alignment',
    statusId: 2,
    swimlaneId: 10,
    kanbanOrder: 2,
    assignedToId: null,
    totalPoints: 2,
    milestoneId: null,
    epics: [],
    isBlocked: false,
    version: 1,
  },
  {
    id: 4,
    ref: 104,
    subject: 'Uncategorized swimlane card',
    statusId: 1,
    swimlaneId: null,
    kanbanOrder: 1,
    assignedToId: 101,
    totalPoints: 1,
    milestoneId: null,
    epics: [],
    isBlocked: false,
    version: 1,
  },
];

describe('kanbanUtils — swimlane: null bucketing & heatmap calculation', () => {
  it('explicitly creates a swimlane: null uncategorized bucket', () => {
    const rows = buildSwimlaneRows(SWIMLANES, STORIES);
    const nullRow = rows.find((r) => r.id === null);

    expect(nullRow).toBeDefined();
    expect(nullRow?.isUncategorized).toBe(true);

    const matrix = groupStoriesByCell(STORIES, rows, STATUSES);
    expect(matrix.get('swimlane-null::status-1')?.map((s) => s.ref)).toEqual([104]);
  });

  it('computes proportional heatmap segments and WIP warning correctly', () => {
    const rows = buildSwimlaneRows(SWIMLANES, STORIES);
    const matrix = groupStoriesByCell(STORIES, rows, STATUSES);
    const summary = computeSwimlaneHeatmap(10, STATUSES, matrix);

    expect(summary.total).toBe(3);
    expect(summary.hasWipWarning).toBe(true);
    expect(summary.overWipStatuses).toHaveLength(1);
    expect(summary.overWipStatuses[0]?.statusName).toBe('In Progress');
    expect(summary.segments[0]?.fraction).toBeCloseTo(1 / 3);
    expect(summary.segments[1]?.fraction).toBeCloseTo(2 / 3);
  });
});

describe('kanban.css — bidirectional sticky, 36px collapsed bar, craft rules', () => {
  it('declares logical sticky axes, scroll-padding-block-start: 36px, and 36px collapsed height', () => {
    const cssPath = path.resolve(__dirname, 'kanban.css');
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toContain('inset-block-start: 0');
    expect(css).toContain('inset-inline-start: 0');
    expect(css).toContain('scroll-padding-block-start: var(--kb-header-h)');
    expect(css).toContain('--kb-header-h: 36px');
    expect(css).toContain('--kb-collapsed-h: 36px');
    expect(css).toContain('overscroll-behavior: contain');
    expect(css).toContain('@media (hover: hover)');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('border: 1px solid transparent');
    expect(css).not.toMatch(/transition(?:-property)?\s*:\s*all\b/);
    expect(css).not.toContain(`100${'vw'}`);
  });
});

describe('useKanbanOrderQueue — debounced coalescing & clientEpoch guard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid consecutive moves to the same cell into a single bulk_update_kanban_order call', async () => {
    const onBulkUpdateOrder = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useKanbanOrderQueue({
        projectId: 3,
        debounceMs: 200,
        onBulkUpdateOrder,
      })
    );

    act(() => {
      result.current.enqueue({ statusId: 2, swimlaneId: 10, bulkStories: [1, 2] });
      result.current.enqueue({ statusId: 2, swimlaneId: 10, bulkStories: [2, 1] });
      result.current.enqueue({ statusId: 2, swimlaneId: 10, bulkStories: [3, 2, 1] });
    });

    expect(onBulkUpdateOrder).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(200);
      await Promise.resolve();
    });

    expect(onBulkUpdateOrder).toHaveBeenCalledTimes(1);
    expect(onBulkUpdateOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 3,
        statusId: 2,
        swimlaneId: 10,
        bulkStories: [3, 2, 1],
        clientEpoch: 3,
      })
    );
  });

  it('ignores stale out-of-order responses and only rolls back latest epoch failure', async () => {
    const onStaleResponseIgnored = vi.fn();
    const onRollback = vi.fn();

    let rejectFirst!: (err: Error) => void;
    let resolveSecond!: () => void;

    const onBulkUpdateOrder = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSecond = resolve;
          })
      );

    const { result } = renderHook(() =>
      useKanbanOrderQueue({
        projectId: 3,
        debounceMs: 50,
        onBulkUpdateOrder,
        onStaleResponseIgnored,
        onRollback,
      })
    );

    act(() => {
      result.current.enqueue({ statusId: 1, swimlaneId: null, bulkStories: [1, 2] });
    });
    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    act(() => {
      result.current.enqueue({ statusId: 1, swimlaneId: null, bulkStories: [2, 1] });
    });
    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    // Latest resolves first, older fails later -> must be ignored, no rollback
    await act(async () => {
      resolveSecond();
      await Promise.resolve();
    });
    await act(async () => {
      rejectFirst(new Error('network stale failure'));
      await Promise.resolve();
    });

    expect(onRollback).not.toHaveBeenCalled();
    expect(onStaleResponseIgnored).toHaveBeenCalledWith(1);
  });
});

describe('KanbanBoard — rendering, heatmap, density, RTL, and single-key quick-edit', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders sticky corner, status headers, swimlane: null bucket, and collapsed 36px heatmap bar', () => {
    render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES}
        members={MEMBERS}
        density="comfortable"
        dir="rtl"
        defaultCollapsedSwimlanes={['swimlane-10']}
      />
    );

    const section = screen.getByLabelText('Kanban board');
    expect(section).toHaveAttribute('data-density', 'comfortable');
    expect(section).toHaveAttribute('dir', 'rtl');

    expect(screen.getByTestId('kanban-corner-cell')).toBeInTheDocument();
    expect(screen.getByTestId('swimlane-heatmap-bar')).toBeInTheDocument();
    expect(screen.getByTestId('swimlane-heatmap-total')).toHaveTextContent('3 cards');
    expect(screen.getByTestId('swimlane-heatmap-wip-warning')).toHaveTextContent('WIP In Progress 2/1');

    // Uncategorized `swimlane: null` story is rendered in its explicit bucket
    expect(screen.getByLabelText('#104 Uncategorized swimlane card')).toBeInTheDocument();
  });

  it('toggles swimlane collapse and updates polite aria-live announcement', () => {
    render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES}
        members={MEMBERS}
      />
    );

    const toggleBtn = screen.getByRole('button', { name: 'Collapse swimlane Platform' });
    fireEvent.click(toggleBtn);

    expect(screen.getByTestId('swimlane-heatmap-bar')).toBeInTheDocument();
    expect(screen.getByTestId('kanban-live-region')).toHaveTextContent(
      'Collapsed swimlane Platform'
    );
  });

  it('supports card anatomy fields (ref, title, epic pill, points, avatar, blocked)', () => {
    render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES}
        members={MEMBERS}
      />
    );

    const card = screen.getByLabelText('#101 Implement sticky axes');
    expect(within(card).getByText('#101')).toBeInTheDocument();
    expect(within(card).getByText('Implement sticky axes')).toBeInTheDocument();
    expect(within(card).getByText('Realtime Sync')).toBeInTheDocument();
    expect(within(card).getByText('3')).toBeInTheDocument();
    expect(within(card).getByLabelText('Assigned to Ada Lovelace')).toBeInTheDocument();
    expect(within(card).getByLabelText('Blocked')).toBeInTheDocument();
  });

  it('supports J/K cursor traversal, S/A/P/M/E quick-edit pickers, Space peek, and Esc close', () => {
    const onQuickPatch = vi.fn();
    const onTogglePeek = vi.fn();

    render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES}
        members={MEMBERS}
        pointOptions={POINT_OPTIONS}
        milestones={MILESTONES}
        epics={EPICS}
        onQuickPatch={onQuickPatch}
        onTogglePeek={onTogglePeek}
      />
    );

    // Move cursor to first card (#101)
    fireEvent.keyDown(window, { key: 'j' });
    expect(screen.getByLabelText('#101 Implement sticky axes')).toHaveAttribute(
      'data-active',
      'true'
    );

    // Space toggles peek
    fireEvent.keyDown(window, { key: ' ' });
    expect(onTogglePeek).toHaveBeenCalledWith(101);

    // S opens status picker and applies optimistic patch
    fireEvent.keyDown(window, { key: 's' });
    const statusPicker = screen.getByTestId('quick-picker-status');
    expect(statusPicker).toBeInTheDocument();
    fireEvent.click(within(statusPicker).getByRole('button', { name: 'Done' }));
    expect(onQuickPatch).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 101 }),
      { statusId: 3 }
    );

    // A / P / M / E open their respective pickers and close on Esc
    const pickerCases: Array<[string, string]> = [
      ['a', 'quick-picker-assignee'],
      ['p', 'quick-picker-points'],
      ['m', 'quick-picker-milestone'],
      ['e', 'quick-picker-epic'],
    ];

    for (const [key, testId] of pickerCases) {
      fireEvent.keyDown(window, { key });
      expect(screen.getByTestId(testId)).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
    }
  });

  it('bypasses all single-key shortcuts when focus is inside an editable input or .cm-editor', () => {
    const onTogglePeek = vi.fn();

    render(
      <div>
        <input aria-label="Filter input" />
        <div className="cm-editor">
          <div role="textbox" tabIndex={0} aria-label="CodeMirror editor" />
        </div>
        <KanbanBoard
          projectId={3}
          statuses={STATUSES}
          swimlanes={SWIMLANES}
          stories={STORIES}
          members={MEMBERS}
          onTogglePeek={onTogglePeek}
        />
      </div>
    );

    const card = screen.getByLabelText('#101 Implement sticky axes');
    fireEvent.mouseEnter(card);

    const filterInput = screen.getByLabelText('Filter input');
    filterInput.focus();
    fireEvent.keyDown(filterInput, { key: 's' });
    fireEvent.keyDown(filterInput, { key: ' ' });

    const cmEditor = screen.getByLabelText('CodeMirror editor');
    cmEditor.focus();
    fireEvent.keyDown(cmEditor, { key: 'a' });
    fireEvent.keyDown(cmEditor, { key: 'p' });

    expect(screen.queryByTestId('quick-picker-status')).not.toBeInTheDocument();
    expect(screen.queryByTestId('quick-picker-assignee')).not.toBeInTheDocument();
    expect(screen.queryByTestId('quick-picker-points')).not.toBeInTheDocument();
    expect(onTogglePeek).not.toHaveBeenCalled();
  });
});
