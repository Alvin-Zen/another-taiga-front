import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import { monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import { isInsideModalOrMenuRole } from '../command-palette/activeStoryTarget';
import { KanbanCell } from './KanbanCell';
import { KanbanIcon } from './KanbanIcon';
import { QuickEditPopover } from './QuickEditPopover';
import { SwimlaneHeatmapBar } from './SwimlaneHeatmapBar';
import {
  applyOptimisticMove,
  buildSwimlaneRows,
  computeSwimlaneHeatmap,
  getCellKey,
  getVisibleStoryRefs,
  groupStoriesByCell,
  isEditableEventTarget,
} from './kanbanUtils';
import { useKanbanOrderQueue } from './useKanbanOrderQueue';
import type {
  BulkKanbanOrderPayload,
  DragStoryData,
  KanbanCardEdge,
  KanbanDensity,
  KanbanEpic,
  KanbanMember,
  KanbanMilestone,
  KanbanPointOption,
  KanbanStatus,
  KanbanSwimlane,
  KanbanUserStory,
  QuickPickerKind,
  StoryMoveIntent,
  StoryQuickPatch,
} from './types';
import './kanban.css';

export interface KanbanBoardProps {
  projectId: number;
  statuses: readonly KanbanStatus[];
  swimlanes: readonly KanbanSwimlane[];
  stories: readonly KanbanUserStory[];
  members?: readonly KanbanMember[];
  pointOptions?: readonly KanbanPointOption[];
  milestones?: readonly KanbanMilestone[];
  epics?: readonly KanbanEpic[];
  density?: KanbanDensity;
  dir?: 'ltr' | 'rtl';
  defaultCollapsedSwimlanes?: readonly string[];
  includeEmptyUncategorized?: boolean;
  uncategorizedLabel?: string;
  debounceMs?: number;
  onBulkUpdateOrder?: (payload: BulkKanbanOrderPayload) => Promise<void> | void;
  onQuickPatch?: (story: KanbanUserStory, patch: StoryQuickPatch) => Promise<void> | void;
  onTogglePeek?: (storyRef: number) => void;
  onStoriesChange?: (nextStories: KanbanUserStory[]) => void;
  onVisibleStoryRefsChange?: (refs: number[]) => void;
  activePeekRef?: number | null;
}

const SHORTCUT_TO_PICKER: Record<string, QuickPickerKind> = {
  s: 'status',
  a: 'assignee',
  p: 'points',
  m: 'milestone',
  e: 'epic',
};

function applyConfirmedOrder(
  snapshot: readonly KanbanUserStory[],
  payload: BulkKanbanOrderPayload
): KanbanUserStory[] {
  const rankById = new Map<number, number>();
  payload.bulkStories.forEach((id, idx) => {
    rankById.set(id, idx + 1);
  });

  const next = snapshot.map((story) => {
    const rank = rankById.get(story.id);
    if (rank === undefined) return story;
    return {
      ...story,
      statusId: payload.statusId,
      swimlaneId: payload.swimlaneId,
      kanbanOrder: rank,
    };
  });

  const vacatedCells = new Set<string>();
  for (const story of snapshot) {
    if (
      rankById.has(story.id) &&
      (story.statusId !== payload.statusId || story.swimlaneId !== payload.swimlaneId)
    ) {
      vacatedCells.add(getCellKey(story.swimlaneId, story.statusId));
    }
  }
  if (vacatedCells.size === 0) return next;

  const orderUpdates = new Map<number, number>();
  for (const cellKey of vacatedCells) {
    const remaining = next
      .filter((s) => getCellKey(s.swimlaneId, s.statusId) === cellKey)
      .sort((a, b) => a.kanbanOrder - b.kanbanOrder || a.id - b.id);
    remaining.forEach((s, idx) => {
      orderUpdates.set(s.id, idx + 1);
    });
  }

  return next.map((story) => {
    const updatedOrder = orderUpdates.get(story.id);
    if (updatedOrder !== undefined && updatedOrder !== story.kanbanOrder) {
      return { ...story, kanbanOrder: updatedOrder };
    }
    return story;
  });
}

function revertCellFromSnapshot(
  current: readonly KanbanUserStory[],
  snapshot: readonly KanbanUserStory[],
  payload: BulkKanbanOrderPayload
): KanbanUserStory[] {
  const snapshotById = new Map(snapshot.map((s) => [s.id, s]));
  const failedCellKey = getCellKey(payload.swimlaneId, payload.statusId);
  const affectedIds = new Set<number>(payload.bulkStories);
  const sourceCells = new Set<string>();

  for (const id of payload.bulkStories) {
    const confirmed = snapshotById.get(id);
    if (confirmed) {
      sourceCells.add(getCellKey(confirmed.swimlaneId, confirmed.statusId));
    }
  }

  for (const story of current) {
    const key = getCellKey(story.swimlaneId, story.statusId);
    if (key === failedCellKey || sourceCells.has(key)) {
      affectedIds.add(story.id);
    }
  }
  for (const story of snapshot) {
    if (getCellKey(story.swimlaneId, story.statusId) === failedCellKey) {
      affectedIds.add(story.id);
    }
  }

  return current.map((story) => {
    if (!affectedIds.has(story.id)) return story;
    const confirmed = snapshotById.get(story.id);
    if (!confirmed) return story;
    return {
      ...story,
      statusId: confirmed.statusId,
      swimlaneId: confirmed.swimlaneId,
      kanbanOrder: confirmed.kanbanOrder,
    };
  });
}

function applyPatchToStory(
  item: KanbanUserStory,
  patch: StoryQuickPatch,
  epics: readonly KanbanEpic[]
): KanbanUserStory {
  const nextEpics =
    patch.epicId === undefined
      ? item.epics
      : patch.epicId === null
        ? []
        : (() => {
            const matched = epics.find((e) => e.id === patch.epicId);
            return matched ? [matched] : item.epics;
          })();

  return {
    ...item,
    ...(patch.statusId !== undefined ? { statusId: patch.statusId } : {}),
    ...(patch.assignedToId !== undefined ? { assignedToId: patch.assignedToId } : {}),
    ...(patch.totalPoints !== undefined ? { totalPoints: patch.totalPoints } : {}),
    ...(patch.milestoneId !== undefined ? { milestoneId: patch.milestoneId } : {}),
    ...(patch.epicId !== undefined ? { epics: nextEpics } : {}),
  };
}

function revertPatchFieldsFromSnapshot(
  item: KanbanUserStory,
  fallback: KanbanUserStory,
  patch: StoryQuickPatch
): KanbanUserStory {
  return {
    ...item,
    ...(patch.statusId !== undefined ? { statusId: fallback.statusId } : {}),
    ...(patch.assignedToId !== undefined ? { assignedToId: fallback.assignedToId } : {}),
    ...(patch.totalPoints !== undefined ? { totalPoints: fallback.totalPoints } : {}),
    ...(patch.milestoneId !== undefined ? { milestoneId: fallback.milestoneId } : {}),
    ...(patch.epicId !== undefined ? { epics: fallback.epics } : {}),
  };
}

/**
 * 2D Swimlane x Status Kanban Board (DESIGN.md §4–§7.1).
 *
 * - Bidirectional sticky axes (status header top, swimlane rail inline-start, corner z-30)
 * - `scroll-padding-block-start: 36px` matching sticky header height
 * - Explicit `swimlane: null` uncategorized swimlane bucket
 * - Collapsed 36px single-row swimlane with inline miniature segmented status heatmap bar
 * - Optimistic debounced `@atlaskit/pragmatic-drag-and-drop` + `clientEpoch` monotonic guard
 * - Zero-navigation single-key quick-edit (`S/A/P/M/E`), `J/K` traversal, `Space` peek toggle
 */
export function KanbanBoard({
  projectId,
  statuses,
  swimlanes,
  stories: initialStories,
  members = [],
  pointOptions = [],
  milestones = [],
  epics = [],
  density,
  dir,
  defaultCollapsedSwimlanes = [],
  includeEmptyUncategorized = true,
  uncategorizedLabel = 'Unassigned',
  debounceMs = 300,
  onBulkUpdateOrder,
  onQuickPatch,
  onTogglePeek,
  onStoriesChange,
  onVisibleStoryRefsChange,
  activePeekRef,
}: KanbanBoardProps) {
  const { t } = useI18n();
  const [rootEl, setRootEl] = useState<HTMLElement | null>(null);
  const [stories, setStories] = useState<KanbanUserStory[]>(() => [...initialStories]);
  const storiesRef = useRef<KanbanUserStory[]>([...initialStories]);
  const storiesSnapshotRef = useRef<KanbanUserStory[]>([...initialStories]);
  const quickPatchEpochRef = useRef<Map<number, number>>(new Map());
  const nextQuickPatchEpochRef = useRef(0);
  const quickPatchesInFlightRef = useRef(0);

  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(
    () => new Set(defaultCollapsedSwimlanes)
  );
  const collapsedKeysRef = useRef<Set<string>>(collapsedKeys);

  // ActiveStoryTarget precedence: hovered card > J/K cursor card (DESIGN.md §6)
  const [hoveredRef, setHoveredRef] = useState<number | null>(null);
  const [cursorRef, setCursorRef] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const [pickerState, setPickerState] = useState<{
    open: boolean;
    kind: QuickPickerKind | null;
    storyRef: number | null;
  }>({ open: false, kind: null, storyRef: null });

  const cardElementsRef = useRef<Map<number, HTMLElement>>(new Map());
  const cellScrollHandlersRef = useRef<Map<string, (storyRef: number) => void>>(new Map());
  const pendingFocusRef = useRef<number | null>(null);

  const registerCardRef = useCallback((ref: number, el: HTMLElement | null) => {
    if (el) {
      cardElementsRef.current.set(ref, el);
      if (pendingFocusRef.current === ref) {
        pendingFocusRef.current = null;
        el.focus();
      }
    } else {
      cardElementsRef.current.delete(ref);
    }
  }, []);

  const registerCellScroller = useCallback(
    (cellKey: string, scroller: ((storyRef: number) => void) | null) => {
      if (scroller) {
        cellScrollHandlersRef.current.set(cellKey, scroller);
      } else {
        cellScrollHandlersRef.current.delete(cellKey);
      }
    },
    []
  );

  const announce = useCallback((message: string) => {
    setAnnouncement(message);
  }, []);

  const handleCommit = useCallback((payload: BulkKanbanOrderPayload) => {
    storiesSnapshotRef.current = applyConfirmedOrder(storiesSnapshotRef.current, payload);
  }, []);

  const handleRollback = useCallback(
    (_error: unknown, payload: BulkKanbanOrderPayload) => {
      const reverted = revertCellFromSnapshot(
        storiesRef.current,
        storiesSnapshotRef.current,
        payload
      );
      storiesRef.current = reverted;
      setStories(reverted);
      onStoriesChange?.(reverted);
      announce(
        `Failed to save card order for epoch ${payload.clientEpoch}. Reverted to last confirmed order.`
      );
    },
    [announce, onStoriesChange]
  );

  const { enqueue, hasPendingActivity } = useKanbanOrderQueue({
    projectId,
    debounceMs,
    onBulkUpdateOrder,
    onCommit: handleCommit,
    onRollback: handleRollback,
  });

  useEffect(() => {
    if (hasPendingActivity() || quickPatchesInFlightRef.current > 0) {
      return;
    }
    const next = [...initialStories];
    storiesRef.current = next;
    storiesSnapshotRef.current = next;
    setStories(next);
  }, [hasPendingActivity, initialStories]);

  const sortedStatuses = useMemo(
    () => [...statuses].sort((a, b) => a.order - b.order || a.id - b.id),
    [statuses]
  );

  const swimlaneRows = useMemo(
    () =>
      buildSwimlaneRows(swimlanes, stories, {
        includeEmptyUncategorized,
        uncategorizedLabel,
      }),
    [swimlanes, stories, includeEmptyUncategorized, uncategorizedLabel]
  );

  const matrix = useMemo(
    () => groupStoriesByCell(stories, swimlaneRows, sortedStatuses),
    [stories, swimlaneRows, sortedStatuses]
  );

  const membersById = useMemo(() => {
    const map = new Map<number, KanbanMember>();
    for (const member of members) {
      map.set(member.id, member);
    }
    return map;
  }, [members]);

  const storiesByRef = useMemo(() => {
    const map = new Map<number, KanbanUserStory>();
    for (const story of stories) {
      map.set(story.ref, story);
    }
    return map;
  }, [stories]);

  const visibleStoryRefs = useMemo(
    () => getVisibleStoryRefs(swimlaneRows, sortedStatuses, matrix, collapsedKeys),
    [swimlaneRows, sortedStatuses, matrix, collapsedKeys]
  );

  useEffect(() => {
    onVisibleStoryRefsChange?.(visibleStoryRefs);
  }, [onVisibleStoryRefsChange, visibleStoryRefs]);

  useEffect(() => {
    if (typeof activePeekRef === 'number' && visibleStoryRefs.includes(activePeekRef)) {
      setCursorRef(activePeekRef);
    }
  }, [activePeekRef, visibleStoryRefs]);

  const activeStoryRef = hoveredRef ?? cursorRef;
  const tabStopStoryRef = activeStoryRef ?? visibleStoryRefs[0] ?? null;

  const commitMoveIntent = useCallback(
    (intent: StoryMoveIntent, announceLabel: string) => {
      const result = applyOptimisticMove(storiesRef.current, intent);
      storiesRef.current = result.nextStories;
      setStories(result.nextStories);
      if (result.orderedTargetIds.length > 0) {
        enqueue({
          statusId: intent.toStatusId,
          swimlaneId: intent.toSwimlaneId,
          bulkStories: result.orderedTargetIds,
        });
      }
      onStoriesChange?.(result.nextStories);
      announce(announceLabel);
    },
    [enqueue, announce, onStoriesChange]
  );

  // Monitor `@atlaskit/pragmatic-drag-and-drop` drops across cards and cells
  useEffect(() => {
    return monitorForElements({
      canMonitor: ({ source }) => source.data.kind === 'kanban-card',
      onDrop: ({ source, location }) => {
        const targets = location.current.dropTargets;
        if (targets.length === 0) return;

        const sourceData = source.data as DragStoryData;
        const primaryTarget = targets[0]?.data;
        if (!primaryTarget) return;

        if (primaryTarget.kind === 'kanban-card-target') {
          const targetIndex = Number(primaryTarget.index ?? 0);
          const edge = (primaryTarget.edge as KanbanCardEdge | undefined) ?? 'bottom';
          const toStatusId = Number(primaryTarget.statusId);
          const toSwimlaneId = (primaryTarget.swimlaneId as number | null) ?? null;
          const statusObj = sortedStatuses.find((s) => s.id === toStatusId);

          commitMoveIntent(
            {
              storyId: sourceData.storyId,
              fromStatusId: sourceData.statusId,
              fromSwimlaneId: sourceData.swimlaneId,
              toStatusId,
              toSwimlaneId,
              targetIndex: edge === 'top' ? targetIndex : targetIndex + 1,
            },
            `Moved #${sourceData.storyRef} to ${statusObj?.name ?? 'column'}`
          );
          return;
        }

        if (primaryTarget.kind === 'kanban-cell') {
          const toStatusId = Number(primaryTarget.statusId);
          const toSwimlaneId = (primaryTarget.swimlaneId as number | null) ?? null;
          const statusObj = sortedStatuses.find((s) => s.id === toStatusId);
          commitMoveIntent(
            {
              storyId: sourceData.storyId,
              fromStatusId: sourceData.statusId,
              fromSwimlaneId: sourceData.swimlaneId,
              toStatusId,
              toSwimlaneId,
              targetIndex: Number.MAX_SAFE_INTEGER,
            },
            `Moved #${sourceData.storyRef} to ${statusObj?.name ?? 'column'}`
          );
        }
      },
    });
  }, [commitMoveIntent, sortedStatuses]);

  const handleToggleSwimlane = useCallback(
    (laneKey: string, laneName: string) => {
      const next = new Set(collapsedKeysRef.current);
      const willCollapse = !next.has(laneKey);
      if (willCollapse) {
        next.add(laneKey);
      } else {
        next.delete(laneKey);
      }
      collapsedKeysRef.current = next;
      setCollapsedKeys(next);
      announce(`${willCollapse ? 'Collapsed' : 'Expanded'} swimlane ${laneName}`);
    },
    [announce]
  );

  const handleApplyQuickPatch = useCallback(
    (story: KanbanUserStory, patch: StoryQuickPatch, message: string) => {
      const previousStory = storiesRef.current.find((item) => item.id === story.id) ?? story;
      const nextStories = storiesRef.current.map((item) =>
        item.id === story.id ? applyPatchToStory(item, patch, epics) : item
      );
      storiesRef.current = nextStories;
      setStories(nextStories);
      onStoriesChange?.(nextStories);
      announce(message);

      if (!onQuickPatch) {
        storiesSnapshotRef.current = storiesSnapshotRef.current.map((item) =>
          item.id === story.id ? applyPatchToStory(item, patch, epics) : item
        );
        return;
      }

      const patchEpoch = nextQuickPatchEpochRef.current + 1;
      nextQuickPatchEpochRef.current = patchEpoch;
      quickPatchEpochRef.current.set(story.id, patchEpoch);

      const rollbackPatch = () => {
        if (quickPatchEpochRef.current.get(story.id) !== patchEpoch) {
          return;
        }
        const snapshotFallback =
          storiesSnapshotRef.current.find((item) => item.id === story.id) ?? previousStory;
        const reverted = storiesRef.current.map((item) =>
          item.id === story.id
            ? revertPatchFieldsFromSnapshot(item, snapshotFallback, patch)
            : item
        );
        storiesRef.current = reverted;
        setStories(reverted);
        onStoriesChange?.(reverted);
        announce(`Failed to update #${story.ref}. Reverted changes.`);
      };

      let result: Promise<void> | void;
      try {
        result = onQuickPatch(story, patch);
      } catch {
        rollbackPatch();
        return;
      }

      quickPatchesInFlightRef.current += 1;
      void Promise.resolve(result)
        .then(() => {
          storiesSnapshotRef.current = storiesSnapshotRef.current.map((item) =>
            item.id === story.id ? applyPatchToStory(item, patch, epics) : item
          );
        })
        .catch(() => {
          rollbackPatch();
        })
        .finally(() => {
          quickPatchesInFlightRef.current = Math.max(0, quickPatchesInFlightRef.current - 1);
        });
    },
    [epics, onQuickPatch, onStoriesChange, announce]
  );

  const handleClosePicker = useCallback(
    (restoreFocus = false) => {
      const targetRef = pickerState.storyRef;
      setPickerState((prev) => ({ ...prev, open: false }));
      if (restoreFocus && targetRef !== null) {
        const el = cardElementsRef.current.get(targetRef);
        el?.focus();
      }
    },
    [pickerState.storyRef]
  );

  const handleTogglePeek = useCallback(
    (ref: number) => {
      setCursorRef(ref);
      onTogglePeek?.(ref);
    },
    [onTogglePeek]
  );

  // Global keyboard handler with 100% input-mode silent bypass (DESIGN.md §6)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableEventTarget(event.target) || isEditableEventTarget(document.activeElement)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (key === 'escape' && pickerState.open) {
        event.preventDefault();
        handleClosePicker(true);
        return;
      }

      if (isInsideModalOrMenuRole(event.target)) {
        return;
      }

      const isPeekOpen = activePeekRef !== null && activePeekRef !== undefined;

      if (key === 'j' || key === 'k') {
        if (isPeekOpen || pickerState.open || visibleStoryRefs.length === 0) return;
        event.preventDefault();
        const currentRef = activeStoryRef;
        const currentIndex =
          currentRef !== null ? visibleStoryRefs.indexOf(currentRef) : -1;

        let nextIndex: number;
        if (key === 'j') {
          nextIndex =
            currentIndex < 0
              ? 0
              : Math.min(currentIndex + 1, visibleStoryRefs.length - 1);
        } else {
          nextIndex =
            currentIndex < 0 ? visibleStoryRefs.length - 1 : Math.max(currentIndex - 1, 0);
        }

        const nextRef = visibleStoryRefs[nextIndex];
        if (nextRef !== undefined) {
          setCursorRef(nextRef);
          const el = cardElementsRef.current.get(nextRef);
          if (el) {
            el.focus();
            if (typeof el.scrollIntoView === 'function') {
              el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
          } else {
            const targetStory = storiesByRef.get(nextRef);
            if (targetStory) {
              pendingFocusRef.current = nextRef;
              cellScrollHandlersRef.current
                .get(getCellKey(targetStory.swimlaneId, targetStory.statusId))
                ?.(nextRef);
            }
          }
        }
        return;
      }

      const pickerKind = SHORTCUT_TO_PICKER[key];
      if (pickerKind && activeStoryRef !== null) {
        event.preventDefault();
        setCursorRef(activeStoryRef);
        const el = cardElementsRef.current.get(activeStoryRef);
        if (!el) {
          const targetStory = storiesByRef.get(activeStoryRef);
          if (targetStory) {
            cellScrollHandlersRef.current
              .get(getCellKey(targetStory.swimlaneId, targetStory.statusId))
              ?.(activeStoryRef);
          }
        }
        setPickerState({ open: true, kind: pickerKind, storyRef: activeStoryRef });
        return;
      }

      if (event.key === ' ' && activeStoryRef !== null) {
        if (isPeekOpen) return;
        // Avoid interfering if a button/menuitem owns focus directly
        const targetEl = event.target instanceof Element ? event.target : null;
        if (targetEl?.closest('button, [role="menuitem"]')) {
          return;
        }
        event.preventDefault();
        handleTogglePeek(activeStoryRef);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activePeekRef,
    activeStoryRef,
    visibleStoryRefs,
    storiesByRef,
    pickerState.open,
    handleClosePicker,
    handleTogglePeek,
  ]);

  const pickerStory =
    pickerState.storyRef !== null ? (storiesByRef.get(pickerState.storyRef) ?? null) : null;
  const pickerAnchor =
    pickerState.storyRef !== null
      ? (cardElementsRef.current.get(pickerState.storyRef) ?? null)
      : null;

  const expandedSwimlaneCount = swimlaneRows.reduce(
    (count, lane) => count + (collapsedKeys.has(lane.key) ? 0 : 1),
    0
  );
  const isSingleExpandedLane = expandedSwimlaneCount === 1;

  const gridTemplateColumns = `var(--kb-rail-w) repeat(${Math.max(
    1,
    sortedStatuses.length
  )}, minmax(var(--kb-col-w), 1fr))`;

  const gridTemplateRows = isSingleExpandedLane
    ? [
        'auto',
        ...swimlaneRows.map((lane) =>
          collapsedKeys.has(lane.key) ? 'var(--kb-collapsed-h)' : 'minmax(120px, 1fr)'
        ),
      ].join(' ')
    : undefined;

  return (
    <section
      ref={setRootEl}
      className="kanban-root"
      data-density={density}
      dir={dir}
      aria-label={t('kanban.boardLabel')}
    >
      {/* Pre-mounted stable polite live region (WCAG 4.1.3) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="kanban-sr-only"
        data-testid="kanban-live-region"
      >
        {announcement}
      </div>

      <div
        className="kanban-viewport"
        data-testid="kanban-viewport"
        role="region"
        aria-label={t('kanban.matrixScrollArea')}
        tabIndex={0}
      >
        <div
          className="kanban-matrix"
          role="grid"
          aria-rowcount={swimlaneRows.length + 1}
          aria-colcount={sortedStatuses.length + 1}
          data-single-lane={isSingleExpandedLane ? 'true' : 'false'}
          style={{ gridTemplateColumns, gridTemplateRows }}
        >
          {/* Sticky Header Row */}
          <div className="kanban-header-row" role="row">
            <div className="kanban-corner-cell" role="columnheader" data-testid="kanban-corner-cell">
              <span>{t('kanban.swimlane')}</span>
              <span className="tabular-nums" style={{ color: 'var(--kb-text-muted)' }}>
                {stories.length}
              </span>
            </div>

            {sortedStatuses.map((status) => {
              const colCount = swimlaneRows.reduce((sum, lane) => {
                const items = matrix.get(getCellKey(lane.id, status.id));
                return sum + (items ? items.length : 0);
              }, 0);
              const isOverWip = status.wipLimit !== null && colCount > status.wipLimit;

              return (
                <div
                  key={status.id}
                  role="columnheader"
                  className="kanban-status-header"
                  data-status-id={status.id}
                  data-over-wip={isOverWip ? 'true' : 'false'}
                >
                  <div className="kanban-status-header-leading">
                    <span
                      className="kanban-status-dot"
                      style={{ backgroundColor: status.color }}
                      aria-hidden="true"
                    />
                    <span className="kanban-status-title" title={status.name}>
                      {status.name}
                    </span>
                  </div>

                  <span
                    className="kanban-wip-badge tabular-nums"
                    data-over-wip={isOverWip ? 'true' : 'false'}
                  >
                    {isOverWip && <KanbanIcon icon={AlertTriangle} size={12} weight={600} />}
                    {status.wipLimit !== null ? `${colCount}/${status.wipLimit}` : colCount}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Swimlane Rows */}
          {swimlaneRows.map((lane) => {
            const isCollapsed = collapsedKeys.has(lane.key);
            const heatmap = computeSwimlaneHeatmap(lane.id, sortedStatuses, matrix);

            return (
              <div
                key={lane.key}
                role="row"
                className="kanban-swimlane-row"
                data-swimlane-key={lane.key}
                data-swimlane-id={lane.id === null ? 'null' : String(lane.id)}
                data-collapsed={isCollapsed ? 'true' : 'false'}
              >
                <div
                  role="rowheader"
                  className="kanban-swimlane-header"
                  data-collapsed={isCollapsed ? 'true' : 'false'}
                  data-swimlane-id={lane.id === null ? 'null' : String(lane.id)}
                >
                  <button
                    type="button"
                    className="kanban-swimlane-toggle"
                    aria-expanded={!isCollapsed}
                    aria-label={`${isCollapsed ? t('kanban.expandSwimlane') : t('kanban.collapseSwimlane')} ${lane.name}`}
                    onClick={() => handleToggleSwimlane(lane.key, lane.name)}
                  >
                    <KanbanIcon
                      icon={isCollapsed ? ChevronRight : ChevronDown}
                      size={14}
                      weight={600}
                      directional={isCollapsed}
                    />
                    <span className="kanban-swimlane-name" title={lane.name}>
                      {lane.name}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <span className="kanban-swimlane-meta tabular-nums">
                      {heatmap.total}
                    </span>
                  )}
                </div>

                {isCollapsed ? (
                  <SwimlaneHeatmapBar
                    swimlaneName={lane.name}
                    summary={heatmap}
                    columnSpan={sortedStatuses.length}
                  />
                ) : (
                  sortedStatuses.map((status) => (
                    <KanbanCell
                      key={getCellKey(lane.id, status.id)}
                      swimlane={lane}
                      status={status}
                      stories={matrix.get(getCellKey(lane.id, status.id)) ?? []}
                      density={density}
                      dir={dir}
                      portalContainer={rootEl}
                      membersById={membersById}
                      statuses={sortedStatuses}
                      swimlaneRows={swimlaneRows}
                      activeStoryRef={activeStoryRef}
                      tabStopStoryRef={tabStopStoryRef}
                      onPointerHover={setHoveredRef}
                      onFocusCard={setCursorRef}
                      onTogglePeek={handleTogglePeek}
                      onMoveIntent={commitMoveIntent}
                      registerCardRef={registerCardRef}
                      registerCellScroller={registerCellScroller}
                    />
                  ))
                )}
              </div>
            );
          })}
        </div>
      </div>

      <QuickEditPopover
        open={pickerState.open}
        kind={pickerState.kind}
        story={pickerStory}
        anchorEl={pickerAnchor}
        dir={dir}
        portalContainer={rootEl}
        statuses={sortedStatuses}
        members={members}
        pointOptions={pointOptions}
        milestones={milestones}
        epics={epics}
        onApplyPatch={handleApplyQuickPatch}
        onClose={handleClosePicker}
      />
    </section>
  );
}
