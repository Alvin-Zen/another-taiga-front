import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BacklogWorkspace,
  calculateRoleCapacityBreakdown,
  getRowHeightForDensity,
  isTextInputTarget,
  resolveActiveStoryRef,
  shouldApplyServerEpoch,
  useDebouncedBulkOrder,
  type BacklogMilestone,
  type BacklogProject,
  type BacklogStory,
} from './index';

const mockProject: BacklogProject = {
  id: 3,
  slug: 'another-taiga-front',
  name: 'Another Taiga Front',
  roles: [
    { id: 10, name: 'Front', computable: true, order: 1 },
    { id: 11, name: 'Back', computable: true, order: 2 },
    { id: 12, name: 'QA', computable: true, order: 3 },
    { id: 99, name: 'Stakeholder', computable: false, order: 4 },
  ],
  points: [
    { id: 1, name: '?', value: null, order: 0 },
    { id: 2, name: '1', value: 1, order: 1 },
    { id: 3, name: '3', value: 3, order: 2 },
    { id: 4, name: '5', value: 5, order: 3 },
    { id: 5, name: '8', value: 8, order: 4 },
  ],
  statuses: [
    { id: 101, name: 'New', color: 'oklch(0.6 0.05 260)', isClosed: false, order: 0 },
    { id: 102, name: 'In progress', color: 'oklch(0.6 0.16 250)', isClosed: false, order: 1 },
    { id: 103, name: 'Done', color: 'oklch(0.6 0.16 155)', isClosed: true, order: 2 },
  ],
  epics: [
    { id: 201, ref: 1, subject: 'Wave 3B Backlog', color: 'oklch(0.6 0.16 280)' },
    { id: 202, ref: 2, subject: 'Performance', color: 'oklch(0.6 0.16 160)' },
  ],
  members: [
    { id: 301, fullName: 'Ada Lovelace', username: 'ada', initials: 'AL' },
    { id: 302, fullName: 'Grace Hopper', username: 'grace', initials: 'GH' },
  ],
  roleCapacities: {
    '10': 10,
    '11': 10,
    '12': 6,
  },
};

const mockMilestones: BacklogMilestone[] = [
  {
    id: 501,
    name: 'Sprint 3',
    slug: 'sprint-3',
    estimatedStart: '2027-01-01',
    estimatedFinish: '2027-01-14',
    closed: false,
    order: 1,
    roleCapacities: { '10': 10, '11': 10, '12': 6 },
  },
  {
    id: 502,
    name: 'Sprint 4',
    slug: 'sprint-4',
    estimatedStart: '2027-01-15',
    estimatedFinish: '2027-01-28',
    closed: false,
    order: 2,
  },
];

const mockStories: BacklogStory[] = [
  {
    id: 1,
    ref: 10,
    subject: 'Implement dual-pane planning desk',
    status: 101,
    milestone: null,
    backlogOrder: 10,
    sprintOrder: 0,
    assignedTo: 301,
    points: { '10': 4, '11': 3, '12': 2, '99': 5 }, // Front=5, Back=3, QA=2, Stakeholder ignored
    epics: [201],
    isBlocked: false,
    version: 1,
  },
  {
    id: 2,
    ref: 11,
    subject: 'Optimize virtual row recycling',
    status: 102,
    milestone: null,
    backlogOrder: 20,
    sprintOrder: 0,
    assignedTo: null,
    points: { '10': 3, '11': 2 }, // Front=3, Back=1
    epics: [201, 202],
    isBlocked: true,
    version: 1,
  },
  {
    id: 3,
    ref: 12,
    subject: 'Add role capacity waterline bar',
    status: 102,
    milestone: 501,
    backlogOrder: 0,
    sprintOrder: 10,
    assignedTo: 302,
    points: { '10': 5, '11': 4, '12': 4 }, // Front=8, Back=5, QA=5
    epics: [202],
    isBlocked: false,
    version: 2,
  },
];

function generateThousandStories(): BacklogStory[] {
  return Array.from({ length: 1000 }, (_, i) => ({
    id: 1000 + i,
    ref: 100 + i,
    subject: `Virtualized backlog story #${100 + i}`,
    status: 101,
    milestone: null,
    backlogOrder: (i + 1) * 10,
    sprintOrder: 0,
    assignedTo: i % 2 === 0 ? 301 : 302,
    points: { '10': 3 },
    epics: i % 3 === 0 ? [201] : [],
    isBlocked: false,
    version: 1,
  }));
}

const originalClientHeight = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'clientHeight'
);
const originalClientWidth = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'clientWidth'
);

beforeEach(() => {
  window.history.replaceState(null, '', '/project/another-taiga-front/backlog');
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    value: 480,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    value: 640,
  });
});

afterEach(() => {
  cleanup();
  if (originalClientHeight) {
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight);
  }
  if (originalClientWidth) {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('capacity calculations', () => {
  it('aggregates only computable roles and detects over-capacity', () => {
    const breakdown = calculateRoleCapacityBreakdown(
      [mockStories[0]!, mockStories[2]!],
      mockProject,
      mockMilestones[0]!
    );

    // Stakeholder (id=99, computable=false) must be excluded
    expect(breakdown.map((b) => b.roleName)).toEqual(['Front', 'Back', 'QA']);

    const front = breakdown.find((b) => b.roleId === 10)!;
    expect(front.allocatedPoints).toBe(13); // 5 + 8
    expect(front.capacityPoints).toBe(10);
    expect(front.isOverCapacity).toBe(true);
    expect(front.fillRatio).toBe(1);

    const back = breakdown.find((b) => b.roleId === 11)!;
    expect(back.allocatedPoints).toBe(8); // 3 + 5
    expect(back.isOverCapacity).toBe(false);

    const qa = breakdown.find((b) => b.roleId === 12)!;
    expect(qa.allocatedPoints).toBe(6); // 1 + 5
    expect(qa.isOverCapacity).toBe(false);
  });

  it('guards against stale server epochs', () => {
    expect(shouldApplyServerEpoch(2, 3)).toBe(false);
    expect(shouldApplyServerEpoch(3, 3)).toBe(true);
    expect(shouldApplyServerEpoch(4, 3)).toBe(true);
  });
});

describe('shortcuts helpers', () => {
  it('detects text inputs and CodeMirror editors for silent bypass', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const cmWrap = document.createElement('div');
    cmWrap.className = 'cm-editor';
    const cmContent = document.createElement('div');
    cmWrap.appendChild(cmContent);

    expect(isTextInputTarget(input)).toBe(true);
    expect(isTextInputTarget(textarea)).toBe(true);
    expect(isTextInputTarget(cmContent)).toBe(true);
    expect(isTextInputTarget(document.createElement('div'))).toBe(false);
  });

  it('prioritizes hovered story over J/K keyboard focus', () => {
    expect(resolveActiveStoryRef(22, 11)).toBe(22);
    expect(resolveActiveStoryRef(null, 11)).toBe(11);
    expect(resolveActiveStoryRef(null, null)).toBeNull();
  });
});

describe('useDebouncedBulkOrder', () => {
  it('coalesces rapid reorders and emits monotonic clientEpoch', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();

    const { result } = renderHook(() =>
      useDebouncedBulkOrder({ delayMs: 200, onCommit })
    );

    act(() => {
      const epoch1 = result.current.scheduleReorder(501, [{ us_id: 1, order: 10 }]);
      const epoch2 = result.current.scheduleReorder(501, [
        { us_id: 1, order: 10 },
        { us_id: 2, order: 20 },
      ]);
      expect(epoch1).toBe(1);
      expect(epoch2).toBe(2);
    });

    expect(onCommit).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(
      501,
      [
        { us_id: 1, order: 10 },
        { us_id: 2, order: 20 },
      ],
      2
    );
  });

  it('buffers reorders per milestoneId bucket so cross-pane drags never drop writes', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();

    const { result } = renderHook(() =>
      useDebouncedBulkOrder({ delayMs: 200, onCommit })
    );

    act(() => {
      const epoch1 = result.current.scheduleReorder(501, [{ us_id: 3, order: 10 }]);
      const epoch2 = result.current.scheduleReorder(null, [
        { us_id: 2, order: 10 },
        { us_id: 1, order: 20 },
      ]);
      expect(epoch1).toBe(1);
      expect(epoch2).toBe(2);
    });

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit).toHaveBeenCalledWith(501, [{ us_id: 3, order: 10 }], 1);
    expect(onCommit).toHaveBeenCalledWith(
      null,
      [
        { us_id: 2, order: 10 },
        { us_id: 1, order: 20 },
      ],
      2
    );
  });

  it('catches rejected commits via onError without unhandled promise rejections', async () => {
    vi.useFakeTimers();
    const boom = new Error('OCC version mismatch');
    const onCommit = vi.fn().mockRejectedValue(boom);
    const onError = vi.fn();

    const { result } = renderHook(() =>
      useDebouncedBulkOrder({ delayMs: 50, onCommit, onError })
    );

    act(() => {
      result.current.scheduleReorder(501, [{ us_id: 3, order: 10 }]);
    });

    await act(async () => {
      vi.advanceTimersByTime(50);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(boom, {
      milestoneId: 501,
      items: [{ us_id: 3, order: 10 }],
      epoch: 1,
    });
  });
});

describe('BacklogWorkspace', () => {
  it('switches between Split Planning dual-pane mode and Single List mode', () => {
    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
      />
    );

    expect(screen.getByTestId('backlog-split-grid')).toBeInTheDocument();
    expect(screen.getByTestId('backlog-pool-list')).toBeInTheDocument();
    expect(screen.getByTestId('target-sprint-list')).toBeInTheDocument();
    expect(screen.getByTestId('role-capacity-bar')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Single list/i }));
    expect(screen.getByTestId('backlog-single-stream')).toBeInTheDocument();
    expect(screen.queryByTestId('backlog-split-grid')).not.toBeInTheDocument();
  });

  it('optimistically updates per-role capacity waterline bar in 0ms when pressing M to move a story', async () => {
    const patchStory = vi.fn().mockResolvedValue(undefined);

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        defaultTargetMilestoneId={501}
        adapter={{ patchStory }}
      />
    );

    // Initially Sprint 3 has only #12: Front=8/10, Back=5/10, QA=5/6
    const frontBefore = screen.getByTestId('capacity-role-10');
    expect(frontBefore).toHaveAttribute('data-allocated-points', '8');
    expect(frontBefore).toHaveAttribute('data-over-capacity', 'false');

    // Focus #10 (Front=5, Back=3, QA=2) and press M
    const row10 = screen.getByTestId('backlog-row-10');
    fireEvent.mouseEnter(row10);
    fireEvent.keyDown(window, { key: 'm' });

    const picker = screen.getByTestId('quick-picker-milestone');
    fireEvent.click(within(picker).getByRole('option', { name: /Sprint 3/i }));

    // 0ms optimistic jump: Front 8 -> 13 (> 10, over capacity!)
    const frontAfter = screen.getByTestId('capacity-role-10');
    expect(frontAfter).toHaveAttribute('data-allocated-points', '13');
    expect(frontAfter).toHaveAttribute('data-over-capacity', 'true');
    expect(within(frontAfter).getByText('Over')).toBeInTheDocument();

    expect(patchStory).toHaveBeenCalledWith(1, { milestone: 501 }, 1);
  });

  it('supports J/K cursor movement, S/A/P/E quick pickers, and Space peek toggle', () => {
    const patchStory = vi.fn().mockResolvedValue(undefined);
    const onPeekChange = vi.fn();

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        adapter={{ patchStory, onPeekChange }}
      />
    );

    // Cursor starts on #10; press J to move to #11
    fireEvent.keyDown(window, { key: 'j' });
    expect(screen.getByTestId('backlog-row-11')).toHaveAttribute('data-focused', 'true');

    // Space toggles ?peek=us-11
    fireEvent.keyDown(window, { key: ' ' });
    expect(window.location.search).toBe('?peek=us-11');
    expect(onPeekChange).toHaveBeenCalledWith('us-11');

    fireEvent.keyDown(window, { key: ' ' });
    expect(window.location.search).toBe('');
    expect(onPeekChange).toHaveBeenLastCalledWith(null);

    // S status picker
    fireEvent.keyDown(window, { key: 's' });
    fireEvent.click(
      within(screen.getByTestId('quick-picker-status')).getByRole('option', {
        name: /Done/i,
      })
    );
    expect(patchStory).toHaveBeenCalledWith(2, { status: 103 }, 1);

    // A assignee picker
    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.click(
      within(screen.getByTestId('quick-picker-assignee')).getByRole('option', {
        name: /Grace Hopper/i,
      })
    );
    expect(patchStory).toHaveBeenCalledWith(2, { assignedTo: 302 }, 2);

    // P points picker
    fireEvent.keyDown(window, { key: 'p' });
    fireEvent.click(
      within(screen.getByTestId('quick-picker-points')).getByRole('option', {
        name: /8 pts/i,
      })
    );
    expect(patchStory).toHaveBeenCalledWith(
      2,
      { points: { '10': 5, '11': 2 } },
      3
    );

    // E epic picker
    fireEvent.keyDown(window, { key: 'e' });
    expect(screen.getByTestId('quick-picker-epic')).toBeInTheDocument();
    fireEvent.keyDown(window.document.activeElement ?? window, { key: 'Escape' });
    expect(screen.queryByTestId('quick-picker-epic')).not.toBeInTheDocument();
  });

  it('silently bypasses single-key shortcuts inside filter input and CodeMirror .cm-editor', () => {
    render(
      <div>
        <div className="cm-editor">
          <div contentEditable data-testid="cm-target" />
        </div>
        <BacklogWorkspace
          project={mockProject}
          initialStories={mockStories}
          initialMilestones={mockMilestones}
        />
      </div>
    );

    const searchInput = screen.getByLabelText('Filter stories');
    fireEvent.keyDown(searchInput, { key: 'm' });
    fireEvent.keyDown(searchInput, { key: 's' });
    fireEvent.keyDown(searchInput, { key: ' ' });
    expect(screen.queryByTestId('quick-picker-milestone')).not.toBeInTheDocument();
    expect(screen.queryByTestId('quick-picker-status')).not.toBeInTheDocument();

    const cmTarget = screen.getByTestId('cm-target');
    fireEvent.keyDown(cmTarget, { key: 'p' });
    expect(screen.queryByTestId('quick-picker-points')).not.toBeInTheDocument();
  });

  it('virtualizes 1,000 backlog rows and toggles Compact 32px / Comfortable 40px density', () => {
    const thousandStories = generateThousandStories();
    expect(getRowHeightForDensity('compact')).toBe(32);
    expect(getRowHeightForDensity('comfortable')).toBe(40);

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={thousandStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        defaultDensity="compact"
      />
    );

    const poolList = screen.getByTestId('backlog-pool-list');
    const mountedRows = poolList.querySelectorAll('[data-story-ref]');
    expect(mountedRows.length).toBeGreaterThan(0);
    expect(mountedRows.length).toBeLessThan(60); // far fewer than 1,000 DOM nodes

    const densityBtn = screen.getByRole('button', { name: /Switch row density/i });
    fireEvent.click(densityBtn);
    expect(poolList).toHaveAttribute('data-density', 'comfortable');
  });

  it('supports bulk story creation and RTL rendering', async () => {
    const bulkCreateStories = vi.fn().mockImplementation(async (payload) => {
      const titles = String(payload.bulk_stories).split('\n');
      return titles.map((subject, idx) => ({
        id: 900 + idx,
        ref: 90 + idx,
        subject,
        status: payload.status_id ?? 101,
        milestone: payload.milestone_id ?? null,
        backlogOrder: 100 + idx * 10,
        sprintOrder: 0,
        assignedTo: null,
        points: {},
        epics: [],
        isBlocked: false,
        version: 1,
      }));
    });

    const { container } = render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        dir="rtl"
        adapter={{ bulkCreateStories }}
      />
    );

    expect(container.querySelector('.backlog-root')).toHaveAttribute('dir', 'rtl');

    fireEvent.click(screen.getByRole('button', { name: /New stories/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Bulk create/i }));
    fireEvent.change(screen.getByLabelText(/Story titles/i), {
      target: { value: 'Alpha story\nBeta story' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Create stories$/i }));

    await waitFor(() => {
      expect(bulkCreateStories).toHaveBeenCalledTimes(1);
    });
    expect(bulkCreateStories).toHaveBeenCalledWith(
      expect.objectContaining({
        project_id: 3,
        bulk_stories: 'Alpha story\nBeta story',
      })
    );
  });

  it('resets StoryCreateDialog tab back to Single story when reopened after Cancel', () => {
    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /New stories/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Bulk create/i }));
    expect(screen.getByRole('tab', { name: /Bulk create/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    fireEvent.click(screen.getByRole('button', { name: /New stories/i }));

    expect(screen.getByRole('tab', { name: /Single story/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('tab', { name: /Bulk create/i })).toHaveAttribute(
      'aria-selected',
      'false'
    );
  });

  it('merges authoritative server story returned by patchStory for OCC version sync', async () => {
    const patchStory = vi
      .fn()
      .mockResolvedValueOnce({
        ...mockStories[0]!,
        status: 103,
        version: 7,
      })
      .mockResolvedValueOnce(undefined);

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        adapter={{ patchStory }}
      />
    );

    // First patch returns authoritative version 7
    fireEvent.keyDown(window, { key: 's' });
    fireEvent.click(
      within(screen.getByTestId('quick-picker-status')).getByRole('option', {
        name: /Done/i,
      })
    );
    await waitFor(() => {
      expect(patchStory).toHaveBeenCalledWith(1, { status: 103 }, 1);
    });

    // Second patch must send expectedVersion = 7 (not optimistic 2)
    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.click(
      within(screen.getByTestId('quick-picker-assignee')).getByRole('option', {
        name: /Grace Hopper/i,
      })
    );
    await waitFor(() => {
      expect(patchStory).toHaveBeenNthCalledWith(2, 1, { assignedTo: 302 }, 7);
    });
  });

  it('syncs StoryCreateDialog default milestone when target sprint changes', () => {
    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        defaultTargetMilestoneId={501}
      />
    );

    // Open and close once with Sprint 3 selected
    fireEvent.click(screen.getByRole('button', { name: /New stories/i }));
    expect(screen.getByLabelText('Destination')).toHaveValue('501');
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));

    // Switch target sprint to Sprint 4 and reopen
    fireEvent.change(screen.getByLabelText('Select target sprint'), {
      target: { value: '502' },
    });
    fireEvent.click(screen.getByRole('button', { name: /New stories/i }));
    expect(screen.getByLabelText('Destination')).toHaveValue('502');
  });

  it('requires explicit two-step confirmation before deleting a sprint', async () => {
    const deleteMilestone = vi.fn().mockResolvedValue(undefined);

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        defaultTargetMilestoneId={501}
        adapter={{ deleteMilestone }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Edit sprint Sprint 3/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Delete sprint$/i }));

    expect(deleteMilestone).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Delete 'Sprint 3'\? Stories in this sprint will move back to Backlog\./i)
    ).toBeInTheDocument();

    // Cancel confirmation keeps sprint intact
    const confirmRegion = screen.getByRole('alertdialog');
    fireEvent.click(within(confirmRegion).getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(deleteMilestone).not.toHaveBeenCalled();

    // Trigger confirmation again and confirm
    fireEvent.click(screen.getByRole('button', { name: /^Delete sprint$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Confirm delete sprint$/i }));

    await waitFor(() => {
      expect(deleteMilestone).toHaveBeenCalledWith(501);
    });
  });

  it('keeps QuickPicker Close and Role tabs safe from Enter hijacking and moves DOM focus with arrows', () => {
    const patchStory = vi.fn().mockResolvedValue(undefined);

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        adapter={{ patchStory }}
      />
    );

    fireEvent.keyDown(window, { key: 'p' });
    const picker = screen.getByTestId('quick-picker-points');

    // ArrowDown moves real DOM focus from first option to second option
    const options = within(picker).getAllByRole('option');
    expect(options[0]).toHaveFocus();
    fireEvent.keyDown(within(picker).getByRole('listbox'), { key: 'ArrowDown' });
    expect(options[1]).toHaveFocus();

    // Pressing Enter on role tab switches role without selecting an option or closing
    const backTab = within(picker).getByRole('tab', { name: 'Back' });
    backTab.focus();
    fireEvent.keyDown(backTab, { key: 'Enter' });
    fireEvent.click(backTab);
    expect(backTab).toHaveAttribute('aria-selected', 'true');
    expect(picker).toBeInTheDocument();
    expect(patchStory).not.toHaveBeenCalled();

    // Pressing Enter on close button closes picker without patching
    const closeBtn = within(picker).getByRole('button', { name: 'Close picker' });
    closeBtn.focus();
    fireEvent.keyDown(closeBtn, { key: 'Enter' });
    fireEvent.click(closeBtn);
    expect(screen.queryByTestId('quick-picker-points')).not.toBeInTheDocument();
    expect(patchStory).not.toHaveBeenCalled();
  });

  it('syncs DOM focus on J/K, opens Peek on Enter, avoids role="option" nesting, and supports Alt+Arrow reordering with rollback on error', async () => {
    const bulkUpdateBacklogOrder = vi.fn().mockRejectedValue(new Error('Network offline'));
    const onPeekChange = vi.fn();

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={mockStories}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        debounceOrderMs={40}
        adapter={{ bulkUpdateBacklogOrder, onPeekChange }}
      />
    );

    // No BacklogRow uses role="option" wrapping interactive checkbox
    const row10 = screen.getByTestId('backlog-row-10');
    expect(row10).not.toHaveAttribute('role', 'option');
    const row10Btn = row10.querySelector('[data-row-primary="true"]') as HTMLButtonElement;
    expect(row10Btn).toBeInTheDocument();

    // J moves real DOM focus to #11 primary button
    fireEvent.keyDown(window, { key: 'j' });
    const row11 = screen.getByTestId('backlog-row-11');
    const row11Btn = row11.querySelector('[data-row-primary="true"]') as HTMLButtonElement;
    expect(row11Btn).toHaveFocus();

    // Enter opens Peek Dock
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(window.location.search).toBe('?peek=us-11');
    expect(onPeekChange).toHaveBeenCalledWith('us-11');

    // Alt+ArrowUp moves #11 above #10 in Backlog Pool
    fireEvent.keyDown(window, { key: 'ArrowUp', altKey: true });
    const poolList = screen.getByTestId('backlog-pool-list');
    const orderAfterMove = Array.from(poolList.querySelectorAll('[data-story-ref]')).map((el) =>
      el.getAttribute('data-story-ref')
    );
    expect(orderAfterMove).toEqual(['11', '10']);

    // Wait for debounced reorder commit to reject and roll back order
    await waitFor(
      () => {
        expect(bulkUpdateBacklogOrder).toHaveBeenCalledWith(
          null,
          [
            { us_id: 2, order: 10 },
            { us_id: 1, order: 20 },
          ],
          1
        );
      },
      { timeout: 1000 }
    );

    await waitFor(() => {
      const rolledBackOrder = Array.from(poolList.querySelectorAll('[data-story-ref]')).map(
        (el) => el.getAttribute('data-story-ref')
      );
      expect(rolledBackOrder).toEqual(['10', '11']);
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Failed to save order for Backlog/i);
    });
  });

  it('reports filtered and ordered visible story refs via onVisibleStoryRefsChange', () => {
    const onVisibleStoryRefsChange = vi.fn();
    const storiesWithOtherSprint: BacklogStory[] = [
      ...mockStories,
      {
        id: 4,
        ref: 13,
        subject: 'Sprint 4 planning item',
        status: 101,
        milestone: 502,
        backlogOrder: 0,
        sprintOrder: 10,
        assignedTo: null,
        points: {},
        epics: [],
        isBlocked: false,
        version: 1,
      },
    ];

    render(
      <BacklogWorkspace
        project={mockProject}
        initialStories={storiesWithOtherSprint}
        initialMilestones={mockMilestones}
        defaultViewMode="split"
        defaultTargetMilestoneId={501}
        onVisibleStoryRefsChange={onVisibleStoryRefsChange}
      />
    );

    // Split mode order: backlogStories first ([10, 11]), then target sprint 501 stories ([12]); #13 in sprint 502 is excluded
    const splitRefs = onVisibleStoryRefsChange.mock.calls.at(-1)?.[0] as number[];
    expect(splitRefs).toEqual([10, 11, 12]);

    // Switching to single list mode orders sprint groups first ([12, 13]), then backlog ([10, 11])
    fireEvent.click(screen.getByRole('button', { name: /Single list/i }));
    const singleRefs = onVisibleStoryRefsChange.mock.calls.at(-1)?.[0] as number[];
    expect(singleRefs).toEqual([12, 13, 10, 11]);

    // Filtering narrows the reported visible sequence to matching cards only
    const searchInput = screen.getByRole('searchbox', { name: /Filter stories/i });
    fireEvent.change(searchInput, { target: { value: '#12' } });
    const filteredRefs = onVisibleStoryRefsChange.mock.calls.at(-1)?.[0] as number[];
    expect(filteredRefs).toEqual([12]);
  });
});
