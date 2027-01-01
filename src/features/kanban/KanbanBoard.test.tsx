import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, act, within, renderHook, cleanup } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  KanbanBoard,
  applyOptimisticMove,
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

  it('reorders same-cell cards without off-by-one errors across top/bottom edges and adjacent no-ops', () => {
    const base: KanbanUserStory[] = [
      { ...STORIES[0], id: 1, ref: 1, statusId: 1, swimlaneId: 10, kanbanOrder: 1 },
      { ...STORIES[0], id: 2, ref: 2, statusId: 1, swimlaneId: 10, kanbanOrder: 2 },
      { ...STORIES[0], id: 3, ref: 3, statusId: 1, swimlaneId: 10, kanbanOrder: 3 },
    ];

    const move = (storyId: number, targetIndex: number) =>
      applyOptimisticMove(base, {
        storyId,
        fromStatusId: 1,
        fromSwimlaneId: 10,
        toStatusId: 1,
        toSwimlaneId: 10,
        targetIndex,
      }).orderedTargetIds;

    // A(0) -> C(2) top edge (raw index 2): should land immediately before C => [2, 1, 3]
    expect(move(1, 2)).toEqual([2, 1, 3]);
    // A(0) -> C(2) bottom edge (raw index 3): should land after C => [2, 3, 1]
    expect(move(1, 3)).toEqual([2, 3, 1]);
    // A(0) -> B(1) top edge (raw index 1): adjacent no-op => [1, 2, 3]
    expect(move(1, 1)).toEqual([1, 2, 3]);
    // A(0) -> Move to bottom (MAX_SAFE_INTEGER) => [2, 3, 1]
    expect(move(1, Number.MAX_SAFE_INTEGER)).toEqual([2, 3, 1]);
    // C(2) -> A(0) top edge (raw index 0): upward move => [3, 1, 2]
    expect(move(3, 0)).toEqual([3, 1, 2]);
    // C(2) -> A(0) bottom edge (raw index 1): upward move => [1, 3, 2]
    expect(move(3, 1)).toEqual([1, 3, 2]);
    // B(1) -> A(0) bottom edge (raw index 1): adjacent no-op => [1, 2, 3]
    expect(move(2, 1)).toEqual([1, 2, 3]);
  });
});

describe('kanban.css — bidirectional sticky, 36px collapsed bar, craft rules', () => {
  it('declares logical sticky axes, portal tokens, narrow reflow, exit keyframes, and craft rules', () => {
    const cssPath = path.resolve(__dirname, 'kanban.css');
    const css = readFileSync(cssPath, 'utf8');

    expect(css).toContain('.kanban-root,\n.kanban-popover');
    expect(css).toContain("[data-theme='dark'] .kanban-root,\n[data-theme='dark'] .kanban-popover");
    expect(css).toContain('inset-block-start: 0');
    expect(css).toContain('inset-inline-start: 0');
    expect(css).toContain('scroll-padding-block-start: var(--kb-header-h)');
    expect(css).toContain('--kb-header-h: 36px');
    expect(css).toContain('--kb-collapsed-h: 36px');
    expect(css).toContain('overscroll-behavior: contain');
    expect(css).toContain('@media (hover: hover)');
    expect(css).toContain('@media (max-width: 640px)');
    expect(css).toContain('@container (max-width: 640px)');
    expect(css).toContain('transition-property: opacity, transform;');
    expect(css).toContain('transition-duration: 150ms;');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('border: 1px solid transparent');
    expect(css).toContain("min-height: 100%;");
    expect(css).toContain(".kanban-matrix[data-single-lane='true'] .kanban-cell");
    expect(css).toContain('max-height: none;');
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

  it('omits internal afterUserstoryId and rolls back failed cell even when another cell succeeds concurrently', async () => {
    const onCommit = vi.fn();
    const onRollback = vi.fn();
    const onStaleResponseIgnored = vi.fn();

    let rejectCellA!: (err: Error) => void;
    let resolveCellB!: () => void;

    const onBulkUpdateOrder = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectCellA = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveCellB = resolve;
          })
      );

    const { result } = renderHook(() =>
      useKanbanOrderQueue({
        projectId: 3,
        debounceMs: 50,
        onBulkUpdateOrder,
        onCommit,
        onRollback,
        onStaleResponseIgnored,
      })
    );

    act(() => {
      result.current.enqueue({ statusId: 1, swimlaneId: 10, bulkStories: [2, 1] });
      result.current.enqueue({ statusId: 2, swimlaneId: 10, bulkStories: [4, 3] });
    });

    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    expect(onBulkUpdateOrder.mock.calls[0]?.[0]).not.toHaveProperty('afterUserstoryId');
    expect(onBulkUpdateOrder.mock.calls[1]?.[0]).not.toHaveProperty('afterUserstoryId');

    await act(async () => {
      resolveCellB();
      await Promise.resolve();
    });
    await act(async () => {
      rejectCellA(new Error('cell A server failure'));
      await Promise.resolve();
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(
      expect.objectContaining({ statusId: 2, swimlaneId: 10, clientEpoch: 2 })
    );
    expect(onStaleResponseIgnored).not.toHaveBeenCalled();
    expect(onRollback).toHaveBeenCalledTimes(1);
    expect(onRollback).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ statusId: 1, swimlaneId: 10, clientEpoch: 1 })
    );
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
    const heatmapBar = screen.getByTestId('swimlane-heatmap-bar');
    expect(heatmapBar).toBeInTheDocument();
    expect(heatmapBar).toHaveAttribute('role', 'gridcell');
    expect(heatmapBar).toHaveAttribute('aria-colspan', '3');
    expect(screen.getByTestId('swimlane-heatmap-total')).toHaveTextContent('3 cards');
    expect(screen.getByTestId('swimlane-heatmap-wip-warning')).toHaveTextContent('WIP In Progress 2/1');

    // Uncategorized `swimlane: null` story is rendered in its explicit bucket
    expect(screen.getByLabelText('#104 Uncategorized swimlane card')).toBeInTheDocument();
  });

  it('inherits host density when omitted, sets roving tabIndex=0 on first card, and mounts portals inside .kanban-root with dir', async () => {
    render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES}
        members={MEMBERS}
        dir="rtl"
      />
    );

    const section = screen.getByLabelText('Kanban board');
    expect(section).not.toHaveAttribute('data-density');

    const firstCard = screen.getByLabelText('#101 Implement sticky axes');
    const secondCard = screen.getByLabelText('#102 Add collapsed heatmap bar');
    expect(firstCard).toHaveAttribute('tabindex', '0');
    expect(secondCard).toHaveAttribute('tabindex', '-1');

    // Quick-edit popover mounts inside .kanban-root with dir="rtl"
    fireEvent.focus(firstCard);
    fireEvent.keyDown(window, { key: 's' });
    const statusPicker = screen.getByTestId('quick-picker-status');
    expect(section).toContainElement(statusPicker);
    expect(statusPicker).toHaveAttribute('dir', 'rtl');

    // While picker is open, J/K must not steal focus to another card behind it
    fireEvent.keyDown(window, { key: 'j' });
    expect(firstCard).toHaveAttribute('data-active', 'true');
    expect(secondCard).toHaveAttribute('data-active', 'false');

    fireEvent.keyDown(window, { key: 'Escape' });

    // Move Card dropdown menu also portals inside .kanban-root with RTL context
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move card #101' }), { key: 'Enter' });
    const moveMenu = await screen.findByRole('menu');
    expect(section).toContainElement(moveMenu);
    const rtlAncestor = moveMenu.closest('[dir="rtl"]');
    expect(rtlAncestor).not.toBeNull();
    expect(section).toContainElement(rtlAncestor as HTMLElement);
  });

  it('rolls back failed quick-patch and announces error in aria-live region', async () => {
    let rejectQuickPatch!: (err: Error) => void;
    const onQuickPatch = vi.fn().mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectQuickPatch = reject;
        })
    );

    render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES}
        members={MEMBERS}
        pointOptions={POINT_OPTIONS}
        onQuickPatch={onQuickPatch}
      />
    );

    fireEvent.focus(screen.getByLabelText('#101 Implement sticky axes'));
    fireEvent.keyDown(window, { key: 'p' });
    fireEvent.click(within(screen.getByTestId('quick-picker-points')).getByRole('button', { name: '5' }));
    expect(within(screen.getByLabelText('#101 Implement sticky axes')).getByText('5')).toBeInTheDocument();

    await act(async () => {
      rejectQuickPatch(new Error('patch rejected'));
      await Promise.resolve();
    });

    expect(within(screen.getByLabelText('#101 Implement sticky axes')).getByText('3')).toBeInTheDocument();
    expect(screen.getByTestId('kanban-live-region')).toHaveTextContent(
      'Failed to update #101. Reverted changes.'
    );
  });

  it('advances confirmed snapshot on committed bulk order so later failure reverts only the latest move', async () => {
    vi.useFakeTimers();
    try {
      const onBulkUpdateOrder = vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('second move failed'));

      render(
        <KanbanBoard
          projectId={3}
          statuses={STATUSES}
          swimlanes={SWIMLANES}
          stories={STORIES}
          members={MEMBERS}
          debounceMs={50}
          onBulkUpdateOrder={onBulkUpdateOrder}
        />
      );

      // Move #103 (index 1 in In Progress) to top -> succeeds
      fireEvent.keyDown(screen.getByRole('button', { name: 'Move card #103' }), { key: 'Enter' });
      const moveMenu1 = screen.getByRole('menu');
      fireEvent.click(within(moveMenu1).getByRole('menuitem', { name: 'Move to top' }));

      await act(async () => {
        vi.advanceTimersByTime(50);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(onBulkUpdateOrder).toHaveBeenCalledTimes(1);

      const inProgressCell = screen.getByRole('gridcell', { name: /Platform — In Progress/ });
      expect(
        within(inProgressCell)
          .getAllByRole('article')
          .map((el) => el.getAttribute('data-story-ref'))
      ).toEqual(['103', '102']);

      // Move #103 back to bottom -> fails; should revert to committed [103, 102], NOT initial [102, 103]
      fireEvent.keyDown(screen.getByRole('button', { name: 'Move card #103' }), { key: 'Enter' });
      const moveMenu2 = screen.getByRole('menu');
      fireEvent.click(within(moveMenu2).getByRole('menuitem', { name: 'Move to bottom' }));

      await act(async () => {
        vi.advanceTimersByTime(50);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(onBulkUpdateOrder).toHaveBeenCalledTimes(2);
      expect(
        within(inProgressCell)
          .getAllByRole('article')
          .map((el) => el.getAttribute('data-story-ref'))
      ).toEqual(['103', '102']);
    } finally {
      vi.useRealTimers();
    }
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

  it('tracks J/K cursor cleanly across virtualized columns (>12 cards)', () => {
    const manyStories: KanbanUserStory[] = Array.from({ length: 20 }, (_, i) => ({
      id: 1000 + i,
      ref: 500 + i,
      subject: `Virtual card ${i + 1}`,
      statusId: 1,
      swimlaneId: 10,
      kanbanOrder: i + 1,
      assignedToId: null,
      totalPoints: 1,
      milestoneId: null,
      epics: [],
      isBlocked: false,
      version: 1,
    }));

    const { container } = render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={manyStories}
      />
    );

    expect(container.querySelector('.kanban-cell-virtual-list')).not.toBeNull();

    // Advance cursor with J multiple times beyond initial viewport
    for (let i = 0; i < 15; i += 1) {
      fireEvent.keyDown(window, { key: 'j' });
    }

    // Backtrack once with K; must not throw when target may be outside mounted overscan
    fireEvent.keyDown(window, { key: 'k' });
    expect(container.querySelector('.kanban-cell-virtual-list')).not.toBeNull();
  });

  it('expands single swimlane matrix to fill viewport height and updates when collapsing peers', () => {
    const { container } = render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={[]}
        stories={STORIES.map((story) => ({ ...story, swimlaneId: null }))}
      />
    );

    const matrix = container.querySelector('.kanban-matrix') as HTMLElement;
    expect(matrix).toHaveAttribute('data-single-lane', 'true');
    expect(matrix.style.gridTemplateRows).toBe('auto minmax(120px, 1fr)');

    cleanup();

    // Multi-swimlane starts false; collapsing all but one switches to single-lane fill
    const multi = render(
      <KanbanBoard
        projectId={3}
        statuses={STATUSES}
        swimlanes={SWIMLANES}
        stories={STORIES.filter((s) => s.swimlaneId !== null)}
        includeEmptyUncategorized={false}
      />
    );
    const multiMatrix = multi.container.querySelector('.kanban-matrix') as HTMLElement;
    expect(multiMatrix).toHaveAttribute('data-single-lane', 'false');
    expect(multiMatrix.style.gridTemplateRows).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Collapse swimlane Mobile' }));
    expect(multiMatrix).toHaveAttribute('data-single-lane', 'true');
    expect(multiMatrix.style.gridTemplateRows).toBe('auto minmax(120px, 1fr) var(--kb-collapsed-h)');
  });

  it('renders all 13 cards before scrolling when a column just crosses the virtualization threshold', () => {
    const doneStories: KanbanUserStory[] = Array.from({ length: 13 }, (_, i) => ({
      id: 2000 + i,
      ref: 16 - i,
      subject: `Done card ${i + 1}`,
      statusId: 3,
      swimlaneId: null,
      kanbanOrder: i + 1,
      assignedToId: null,
      totalPoints: 1,
      milestoneId: null,
      epics: [],
      isBlocked: false,
      version: 1,
    }));

    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
    const originalClientHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'clientHeight'
    );
    const originalClientWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'clientWidth'
    );
    HTMLElement.prototype.getBoundingClientRect = function mockRect() {
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 260,
        bottom: 480,
        width: 260,
        height: 480,
        toJSON: () => ({}),
      } as DOMRect;
    };
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => 480,
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 260,
    });

    try {
      render(
        <KanbanBoard
          projectId={3}
          statuses={STATUSES}
          swimlanes={[]}
          stories={doneStories}
          density="comfortable"
        />
      );

      const doneCell = screen.getByRole('gridcell', { name: /Done \(13\)/ });
      expect(doneCell.querySelector('.kanban-cell-virtual-list')).not.toBeNull();
      expect(within(doneCell).getAllByRole('article')).toHaveLength(13);
      expect(within(doneCell).getByLabelText('#16 Done card 1')).toBeInTheDocument();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect;
      if (originalClientHeight) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight);
      }
      if (originalClientWidth) {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
      }
    }
  });
});
