import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import {
  ArrowRightLeft,
  Columns2,
  List,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import { isInsideModalOrMenuRole } from '../../command-palette/activeStoryTarget';
import { calculateRoleCapacityBreakdown } from '../capacity';
import {
  isTextInputTarget,
  mapKeyToPicker,
  resolveActiveStoryRef,
  togglePeekParamInUrl,
  type QuickPickerType,
} from '../shortcuts';
import type {
  BacklogDataAdapter,
  BacklogDensity,
  BacklogMilestone,
  BacklogProject,
  BacklogStory,
  BacklogViewMode,
  BulkOrderItem,
  MilestoneInput,
  StoryPatch,
} from '../types';
import { useDebouncedBulkOrder, type BulkOrderErrorContext } from '../useDebouncedBulkOrder';
import type { StoryMoveDirection } from './BacklogRow';
import { MilestoneDialog } from './MilestoneDialog';
import { QuickPicker } from './QuickPicker';
import { RoleCapacityBar } from './RoleCapacityBar';
import { StoryCreateDialog } from './StoryCreateDialog';
import { VirtualizedStoryList } from './VirtualizedStoryList';
import '../backlog.css';

export interface BacklogWorkspaceProps {
  project: BacklogProject;
  initialStories: BacklogStory[];
  initialMilestones: BacklogMilestone[];
  defaultViewMode?: BacklogViewMode;
  viewMode?: BacklogViewMode;
  onViewModeChange?: (nextMode: BacklogViewMode) => void;
  defaultDensity?: BacklogDensity;
  onDensityChange?: (nextDensity: BacklogDensity) => void;
  embeddedInShell?: boolean;
  defaultTargetMilestoneId?: number | null;
  debounceOrderMs?: number;
  adapter?: BacklogDataAdapter;
  dir?: 'ltr' | 'rtl';
  theme?: 'light' | 'dark';
  onTogglePeek?: (storyRef: number) => void;
  onVisibleStoryRefsChange?: (refs: number[]) => void;
  activePeekRef?: number | null;
}

function reorderStories(
  stories: BacklogStory[],
  draggedIds: number[],
  targetStoryId: number | null,
  targetMilestoneId: number | null,
  edge: 'top' | 'bottom'
): { nextStories: BacklogStory[]; orderedItems: { us_id: number; order: number }[] } {
  const draggedSet = new Set(draggedIds);
  const movedStories = stories.filter((s) => draggedSet.has(s.id));
  if (movedStories.length === 0) {
    return { nextStories: stories, orderedItems: [] };
  }

  const updatedMoved = movedStories.map((s) => ({
    ...s,
    milestone: targetMilestoneId,
  }));

  const remaining = stories.filter((s) => !draggedSet.has(s.id));
  const targetBucket = remaining
    .filter((s) => s.milestone === targetMilestoneId)
    .sort((a, b) =>
      targetMilestoneId === null
        ? a.backlogOrder - b.backlogOrder
        : a.sprintOrder - b.sprintOrder
    );

  let insertIndex = targetBucket.length;
  if (targetStoryId !== null) {
    const foundIdx = targetBucket.findIndex((s) => s.id === targetStoryId);
    if (foundIdx >= 0) {
      insertIndex = edge === 'top' ? foundIdx : foundIdx + 1;
    }
  }

  const nextBucket = [
    ...targetBucket.slice(0, insertIndex),
    ...updatedMoved,
    ...targetBucket.slice(insertIndex),
  ];

  const orderedItems = nextBucket.map((story, idx) => ({
    us_id: story.id,
    order: (idx + 1) * 10,
  }));

  const orderMap = new Map(orderedItems.map((item) => [item.us_id, item.order]));
  const nextStories = stories.map((story) => {
    const newOrder = orderMap.get(story.id);
    if (newOrder === undefined) return story;
    if (targetMilestoneId === null) {
      return { ...story, milestone: null, backlogOrder: newOrder };
    }
    return { ...story, milestone: targetMilestoneId, sprintOrder: newOrder };
  });

  return { nextStories, orderedItems };
}

/**
 * Dual-Pane Sprint Planning Workbench & Virtualized Backlog (`US-#8`, `DESIGN.md §4–§7.2`).
 */
export function BacklogWorkspace({
  project,
  initialStories,
  initialMilestones,
  defaultViewMode = 'split',
  viewMode: controlledViewMode,
  onViewModeChange,
  defaultDensity = 'compact',
  onDensityChange,
  embeddedInShell = false,
  defaultTargetMilestoneId,
  debounceOrderMs = 200,
  adapter,
  dir,
  theme,
  onTogglePeek,
  onVisibleStoryRefsChange,
  activePeekRef,
}: BacklogWorkspaceProps) {
  const { t } = useI18n();
  const [stories, setStories] = useState<BacklogStory[]>(initialStories);
  const [milestones, setMilestones] = useState<BacklogMilestone[]>(initialMilestones);
  const [viewMode, setViewModeState] = useState<BacklogViewMode>(
    controlledViewMode ?? defaultViewMode
  );
  const [density, setDensityState] = useState<BacklogDensity>(defaultDensity);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [hoveredRef, setHoveredRef] = useState<number | null>(null);
  const [focusedRef, setFocusedRef] = useState<number | null>(
    () => initialStories[0]?.ref ?? null
  );
  const [focusRequestToken, setFocusRequestToken] = useState(0);
  const [activePicker, setActivePicker] = useState<{
    type: QuickPickerType;
    storyRef: number;
  } | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [milestoneDialogState, setMilestoneDialogState] = useState<{
    open: boolean;
    milestone: BacklogMilestone | null;
  }>({ open: false, milestone: null });
  const [announcement, setAnnouncement] = useState('');

  const [targetMilestoneId, setTargetMilestoneId] = useState<number | null>(() => {
    if (defaultTargetMilestoneId !== undefined) return defaultTargetMilestoneId;
    const active = initialMilestones.find((m) => !m.closed);
    return active?.id ?? initialMilestones[0]?.id ?? null;
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastFocusedRefBeforeOverlay = useRef<HTMLElement | null>(null);
  const latestEpochByBucketRef = useRef<Map<number | null, number>>(new Map());
  const pendingOrderSnapshotsRef = useRef<
    Map<number | null, Map<number, Pick<BacklogStory, 'milestone' | 'backlogOrder' | 'sprintOrder'>>>
  >(new Map());

  useEffect(() => {
    if (pendingOrderSnapshotsRef.current.size === 0) {
      setStories(initialStories);
    }
  }, [initialStories]);

  useEffect(() => {
    setMilestones(initialMilestones);
    setTargetMilestoneId((prev) => {
      if (prev !== null && initialMilestones.some((m) => m.id === prev)) {
        return prev;
      }
      const active = initialMilestones.find((m) => !m.closed);
      return active?.id ?? initialMilestones[0]?.id ?? null;
    });
  }, [initialMilestones]);

  useEffect(() => {
    setDensityState(defaultDensity);
  }, [defaultDensity]);

  useEffect(() => {
    if (controlledViewMode !== undefined) {
      setViewModeState(controlledViewMode);
    }
  }, [controlledViewMode]);

  const setViewMode = useCallback(
    (nextMode: BacklogViewMode) => {
      setViewModeState(nextMode);
      onViewModeChange?.(nextMode);
    },
    [onViewModeChange]
  );

  const handleToggleDensity = useCallback(() => {
    setDensityState((prev) => {
      const next = prev === 'compact' ? 'comfortable' : 'compact';
      onDensityChange?.(next);
      return next;
    });
  }, [onDensityChange]);

  const announce = useCallback((message: string) => {
    setAnnouncement('');
    queueMicrotask(() => setAnnouncement(message));
  }, []);

  const commitBulkOrder = useCallback(
    async (milestoneId: number | null, items: BulkOrderItem[], clientEpoch: number) => {
      if (!adapter?.bulkUpdateBacklogOrder) return;
      await adapter.bulkUpdateBacklogOrder(milestoneId, items, clientEpoch);
      if ((latestEpochByBucketRef.current.get(milestoneId) ?? clientEpoch) === clientEpoch) {
        pendingOrderSnapshotsRef.current.delete(milestoneId);
      }
    },
    [adapter]
  );

  const handleBulkOrderError = useCallback(
    (error: unknown, { milestoneId, epoch }: BulkOrderErrorContext) => {
      const latestForBucket = latestEpochByBucketRef.current.get(milestoneId) ?? epoch;
      if (epoch < latestForBucket) return;

      const bucketSnapshot = pendingOrderSnapshotsRef.current.get(milestoneId);
      pendingOrderSnapshotsRef.current.delete(milestoneId);
      if (bucketSnapshot && bucketSnapshot.size > 0) {
        setStories((prev) =>
          prev.map((story) => {
            const restored = bucketSnapshot.get(story.id);
            return restored ? { ...story, ...restored } : story;
          })
        );
      }

      const reason = error instanceof Error && error.message ? error.message : 'Request failed';
      const destName =
        milestoneId === null
          ? 'Backlog'
          : milestones.find((m) => m.id === milestoneId)?.name ?? 'Sprint';
      announce(`Failed to save order for ${destName} (${reason}). Reverted changes; try again.`);
    },
    [milestones, announce]
  );

  const { scheduleReorder } = useDebouncedBulkOrder({
    delayMs: debounceOrderMs,
    onCommit: commitBulkOrder,
    onError: handleBulkOrderError,
  });

  const filteredStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stories;
    return stories.filter(
      (story) =>
        story.subject.toLowerCase().includes(q) ||
        `#${story.ref}`.includes(q)
    );
  }, [stories, searchQuery]);

  const backlogStories = useMemo(
    () =>
      filteredStories
        .filter((s) => s.milestone === null)
        .sort((a, b) => a.backlogOrder - b.backlogOrder),
    [filteredStories]
  );

  const targetMilestone = useMemo(
    () => milestones.find((m) => m.id === targetMilestoneId) ?? null,
    [milestones, targetMilestoneId]
  );

  const targetSprintStories = useMemo(() => {
    if (targetMilestoneId === null) return [];
    return filteredStories
      .filter((s) => s.milestone === targetMilestoneId)
      .sort((a, b) => a.sprintOrder - b.sprintOrder);
  }, [filteredStories, targetMilestoneId]);

  const targetCapacityItems = useMemo(
    () =>
      calculateRoleCapacityBreakdown(
        stories.filter((s) => targetMilestoneId !== null && s.milestone === targetMilestoneId),
        project,
        targetMilestone
      ),
    [stories, project, targetMilestone, targetMilestoneId]
  );

  const visibleOrderedStories = useMemo(() => {
    if (viewMode === 'split') {
      return [...backlogStories, ...targetSprintStories];
    }
    const sprintGroups = milestones
      .slice()
      .sort((a, b) => a.order - b.order)
      .flatMap((m) =>
        filteredStories
          .filter((s) => s.milestone === m.id)
          .sort((a, b) => a.sprintOrder - b.sprintOrder)
      );
    return [...sprintGroups, ...backlogStories];
  }, [viewMode, backlogStories, targetSprintStories, milestones, filteredStories]);

  const restoreFocus = useCallback(() => {
    const prev = lastFocusedRefBeforeOverlay.current;
    if (prev && typeof prev.focus === 'function') {
      prev.focus();
    }
    lastFocusedRefBeforeOverlay.current = null;
  }, []);

  const handleApplyStoryPatch = useCallback(
    (storyRef: number, patch: StoryPatch, message: string) => {
      const target = stories.find((s) => s.ref === storyRef);
      if (!target) return;

      const previousSnapshot = target;
      const optimistic: BacklogStory = {
        ...target,
        ...patch,
        version: target.version + 1,
      };

      // 0ms optimistic state update (capacity waterline bars snap immediately)
      setStories((prev) =>
        prev.map((item) => (item.id === target.id ? optimistic : item))
      );
      announce(message);

      if (adapter?.patchStory) {
        Promise.resolve(adapter.patchStory(target.id, patch, target.version))
          .then((serverStory) => {
            if (serverStory) {
              setStories((prev) =>
                prev.map((item) =>
                  item.id === target.id ? { ...item, ...serverStory } : item
                )
              );
            }
          })
          .catch((error: unknown) => {
            setStories((prev) =>
              prev.map((item) => (item.id === target.id ? previousSnapshot : item))
            );
            const reason =
              error instanceof Error && error.message ? error.message : 'Request failed';
            announce(
              `Failed to update #${storyRef} (${reason}). Reverted changes; try again.`
            );
          });
      }
    },
    [stories, adapter, announce]
  );

  const handleDropStory = useCallback(
    (
      draggedIds: number[],
      targetStoryId: number | null,
      destMilestoneId: number | null,
      edge: 'top' | 'bottom'
    ) => {
      const { nextStories, orderedItems } = reorderStories(
        stories,
        draggedIds,
        targetStoryId,
        destMilestoneId,
        edge
      );
      if (orderedItems.length === 0) return;

      let bucketSnapshot = pendingOrderSnapshotsRef.current.get(destMilestoneId);
      if (!bucketSnapshot) {
        bucketSnapshot = new Map();
        pendingOrderSnapshotsRef.current.set(destMilestoneId, bucketSnapshot);
      }
      for (const item of orderedItems) {
        if (!bucketSnapshot.has(item.us_id)) {
          const prevStory = stories.find((s) => s.id === item.us_id);
          if (prevStory) {
            bucketSnapshot.set(item.us_id, {
              milestone: prevStory.milestone,
              backlogOrder: prevStory.backlogOrder,
              sprintOrder: prevStory.sprintOrder,
            });
          }
        }
      }

      setStories(nextStories);
      const epoch = scheduleReorder(destMilestoneId, orderedItems);
      latestEpochByBucketRef.current.set(destMilestoneId, epoch);
      const destName =
        destMilestoneId === null
          ? 'Backlog'
          : milestones.find((m) => m.id === destMilestoneId)?.name ?? 'Sprint';
      announce(`Reordered ${draggedIds.length} story(ies) in ${destName}`);
    },
    [stories, milestones, scheduleReorder, announce]
  );

  const handleMoveStoryInBucket = useCallback(
    (storyId: number, direction: StoryMoveDirection) => {
      const target = stories.find((s) => s.id === storyId);
      if (!target) return;

      const bucket = stories
        .filter((s) => s.milestone === target.milestone)
        .sort((a, b) =>
          target.milestone === null
            ? a.backlogOrder - b.backlogOrder
            : a.sprintOrder - b.sprintOrder
        );
      const currentIdx = bucket.findIndex((s) => s.id === storyId);
      if (currentIdx < 0) return;

      let anchor: BacklogStory | undefined;
      let edge: 'top' | 'bottom' = 'top';
      let verb = '';

      if (direction === 'up') {
        if (currentIdx <= 0) return;
        anchor = bucket[currentIdx - 1];
        edge = 'top';
        verb = 'up in';
      } else if (direction === 'down') {
        if (currentIdx >= bucket.length - 1) return;
        anchor = bucket[currentIdx + 1];
        edge = 'bottom';
        verb = 'down in';
      } else if (direction === 'top') {
        if (currentIdx <= 0) return;
        anchor = bucket[0];
        edge = 'top';
        verb = 'to top of';
      } else {
        if (currentIdx >= bucket.length - 1) return;
        anchor = bucket[bucket.length - 1];
        edge = 'bottom';
        verb = 'to bottom of';
      }

      if (!anchor) return;
      handleDropStory([target.id], anchor.id, target.milestone, edge);
      setFocusedRef(target.ref);
      setFocusRequestToken((t) => t + 1);

      const destName =
        target.milestone === null
          ? 'Backlog'
          : milestones.find((m) => m.id === target.milestone)?.name ?? 'Sprint';
      announce(`Moved #${target.ref} ${verb} ${destName}`);
    },
    [stories, milestones, handleDropStory, announce]
  );

  const handleToggleSelect = useCallback((storyId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(storyId)) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
  }, []);

  const handleBulkMoveSelected = useCallback(
    (destMilestoneId: number | null) => {
      const ids = Array.from(selectedIds);
      if (ids.length === 0) return;
      handleDropStory(ids, null, destMilestoneId, 'bottom');
      setSelectedIds(new Set());
    },
    [selectedIds, handleDropStory]
  );

  const handleOpenPeek = useCallback(
    (storyRef: number) => {
      if (onTogglePeek) {
        onTogglePeek(storyRef);
        announce(`Toggled peek for #${storyRef}`);
        return;
      }
      const nextPeek = togglePeekParamInUrl(storyRef, adapter?.onPeekChange);
      announce(nextPeek ? `Opened peek for #${storyRef}` : `Closed peek for #${storyRef}`);
    },
    [adapter, announce, onTogglePeek]
  );

  useEffect(() => {
    if (!onVisibleStoryRefsChange) return;
    onVisibleStoryRefsChange(visibleOrderedStories.map((s) => s.ref));
  }, [onVisibleStoryRefsChange, visibleOrderedStories]);

  useEffect(() => {
    if (typeof activePeekRef === 'number') {
      setFocusedRef(activePeekRef);
    }
  }, [activePeekRef]);

  const handleCreateStories = useCallback(
    async ({
      titles,
      statusId,
      milestoneId,
    }: {
      titles: string[];
      statusId: number | undefined;
      milestoneId: number | null;
    }) => {
      const payload = {
        project_id: project.id,
        status_id: statusId,
        milestone_id: milestoneId,
        bulk_stories: titles.join('\n'),
      };

      if (adapter?.bulkCreateStories) {
        const created = await adapter.bulkCreateStories(payload);
        setStories((prev) => [...prev, ...created]);
        announce(`Created ${created.length} story(ies)`);
        return;
      }

      const maxId = stories.reduce((max, s) => Math.max(max, s.id), 0);
      const maxRef = stories.reduce((max, s) => Math.max(max, s.ref), 0);
      const maxOrder = stories.reduce(
        (max, s) => Math.max(max, s.backlogOrder, s.sprintOrder),
        0
      );
      const defaultStatus = statusId ?? project.statuses[0]?.id ?? 1;

      const synthetic: BacklogStory[] = titles.map((subject, idx) => ({
        id: maxId + idx + 1,
        ref: maxRef + idx + 1,
        subject,
        status: defaultStatus,
        milestone: milestoneId,
        backlogOrder: maxOrder + (idx + 1) * 10,
        sprintOrder: maxOrder + (idx + 1) * 10,
        assignedTo: null,
        points: {},
        epics: [],
        isBlocked: false,
        version: 1,
      }));

      setStories((prev) => [...prev, ...synthetic]);
      announce(`Created ${synthetic.length} story(ies)`);
    },
    [project, adapter, stories, announce]
  );

  const handleSaveMilestone = useCallback(
    async (input: MilestoneInput, existingId: number | null) => {
      if (existingId === null) {
        if (adapter?.createMilestone) {
          const created = await adapter.createMilestone(input);
          setMilestones((prev) => [...prev, created]);
          setTargetMilestoneId(created.id);
          announce(`Created sprint ${created.name}`);
          return;
        }
        const nextId = milestones.reduce((max, m) => Math.max(max, m.id), 0) + 1;
        const created: BacklogMilestone = {
          id: nextId,
          name: input.name,
          slug: input.name.toLowerCase().replace(/\s+/g, '-'),
          estimatedStart: input.estimatedStart,
          estimatedFinish: input.estimatedFinish,
          closed: false,
          order: milestones.length + 1,
        };
        setMilestones((prev) => [...prev, created]);
        setTargetMilestoneId(created.id);
        announce(`Created sprint ${created.name}`);
        return;
      }

      if (adapter?.updateMilestone) {
        const updated = await adapter.updateMilestone(existingId, input);
        setMilestones((prev) =>
          prev.map((m) => (m.id === existingId ? updated : m))
        );
        announce(`Updated sprint ${updated.name}`);
        return;
      }

      setMilestones((prev) =>
        prev.map((m) => (m.id === existingId ? { ...m, ...input } : m))
      );
      announce(`Updated sprint ${input.name}`);
    },
    [adapter, milestones, announce]
  );

  const handleDeleteMilestone = useCallback(
    async (milestoneId: number) => {
      if (adapter?.deleteMilestone) {
        await adapter.deleteMilestone(milestoneId);
      }
      setMilestones((prev) => {
        const remaining = prev.filter((m) => m.id !== milestoneId);
        if (targetMilestoneId === milestoneId) {
          setTargetMilestoneId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
      setStories((prev) =>
        prev.map((s) =>
          s.milestone === milestoneId ? { ...s, milestone: null } : s
        )
      );
      announce('Deleted sprint and moved its stories back to Backlog');
    },
    [adapter, targetMilestoneId, announce]
  );

  // Global keyboard shortcuts with 100% input / CodeMirror `.cm-editor` silent bypass
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (isTextInputTarget(event.target)) return;
      if (createDialogOpen || milestoneDialogState.open || activePicker) return;
      if (isInsideModalOrMenuRole(event.target)) return;

      const key = event.key;
      const isPeekOpen = activePeekRef !== null && activePeekRef !== undefined;

      // Single-key/chord keyboard reordering alternative (WCAG 2.5.7 / ADR-0001 §4.1)
      if (event.altKey && !event.metaKey && !event.ctrlKey) {
        if (key === 'ArrowUp' || key === 'ArrowDown') {
          const activeRef = resolveActiveStoryRef(hoveredRef, focusedRef);
          if (activeRef === null) return;
          const activeStory = stories.find((s) => s.ref === activeRef);
          if (!activeStory) return;
          event.preventDefault();
          handleMoveStoryInBucket(activeStory.id, key === 'ArrowUp' ? 'up' : 'down');
        }
        return;
      }

      if (event.metaKey || event.ctrlKey) return;

      if (key === 'j' || key === 'J') {
        if (isPeekOpen) return;
        if (visibleOrderedStories.length === 0) return;
        event.preventDefault();
        const currentIdx = visibleOrderedStories.findIndex(
          (s) => s.ref === focusedRef
        );
        const nextIdx =
          currentIdx < 0
            ? 0
            : Math.min(visibleOrderedStories.length - 1, currentIdx + 1);
        setFocusedRef(visibleOrderedStories[nextIdx]!.ref);
        setFocusRequestToken((t) => t + 1);
        return;
      }

      if (key === 'k' || key === 'K') {
        if (isPeekOpen) return;
        if (visibleOrderedStories.length === 0) return;
        event.preventDefault();
        const currentIdx = visibleOrderedStories.findIndex(
          (s) => s.ref === focusedRef
        );
        const prevIdx = currentIdx <= 0 ? 0 : currentIdx - 1;
        setFocusedRef(visibleOrderedStories[prevIdx]!.ref);
        setFocusRequestToken((t) => t + 1);
        return;
      }

      if (key === 'f' || key === 'F' || key === '/') {
        if (embeddedInShell) return;
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (key === 'c' || key === 'C') {
        event.preventDefault();
        lastFocusedRefBeforeOverlay.current =
          document.activeElement as HTMLElement | null;
        setCreateDialogOpen(true);
        return;
      }

      if (key === 'Escape') {
        if (selectedIds.size > 0) {
          event.preventDefault();
          setSelectedIds(new Set());
        }
        return;
      }

      const activeRef = resolveActiveStoryRef(hoveredRef, focusedRef);
      if (activeRef === null) return;

      if (key === ' ' || key === 'Enter') {
        if (isPeekOpen && key === ' ') return;
        const el = event.target as HTMLElement | null;
        if (
          el &&
          typeof el.closest === 'function' &&
          el.closest('button, a, [role="menuitem"], [role="tab"], input[type="checkbox"]')
        ) {
          return;
        }
        event.preventDefault();
        handleOpenPeek(activeRef);
        return;
      }

      const picker = mapKeyToPicker(key);
      if (picker) {
        event.preventDefault();
        lastFocusedRefBeforeOverlay.current =
          document.activeElement as HTMLElement | null;
        setActivePicker({ type: picker, storyRef: activeRef });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePeekRef,
    embeddedInShell,
    stories,
    visibleOrderedStories,
    focusedRef,
    hoveredRef,
    activePicker,
    createDialogOpen,
    milestoneDialogState.open,
    selectedIds,
    handleOpenPeek,
    handleMoveStoryInBucket,
  ]);

  const activePickerStory = activePicker
    ? stories.find((s) => s.ref === activePicker.storyRef) ?? null
    : null;

  return (
    <section
      className="backlog-root"
      data-density={density}
      data-theme={theme}
      data-view-mode={viewMode}
      dir={dir}
      aria-label={`${project.name} Backlog`}
    >
      {/* Persistent empty live region for polite screen-reader updates */}
      <div className="backlog-sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {/* Single-row toolbar */}
      <header className="backlog-toolbar">
        <div className="backlog-toolbar-group">
          <div role="group" aria-label={t('backlog.planningLayout')} className="backlog-toolbar-group">
            <button
              type="button"
              className={`backlog-btn backlog-btn-icon-leading${
                viewMode === 'single' ? ' backlog-btn-active' : ''
              }`}
              aria-pressed={viewMode === 'single'}
              onClick={() => setViewMode('single')}
            >
              <List size={14} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
              <span>{t('backlog.singleList')}</span>
            </button>
            <button
              type="button"
              className={`backlog-btn backlog-btn-icon-leading${
                viewMode === 'split' ? ' backlog-btn-active' : ''
              }`}
              aria-pressed={viewMode === 'split'}
              onClick={() => setViewMode('split')}
            >
              <Columns2
                size={14}
                strokeWidth={2}
                absoluteStrokeWidth
                aria-hidden="true"
              />
              <span>{t('backlog.splitPlanning')}</span>
            </button>
          </div>

          {!embeddedInShell && (
            <div className="backlog-search-wrap">
              <Search
                size={14}
                strokeWidth={1.5}
                absoluteStrokeWidth
                className="backlog-search-icon"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                aria-label="Filter stories"
                className="backlog-search-input"
                placeholder="Filter stories (/)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="backlog-search-clear"
                  aria-label="Clear filter"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={12} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="backlog-toolbar-group">
          {!embeddedInShell && (
            <button
              type="button"
              className="backlog-btn"
              aria-label={`Switch row density (current: ${density})`}
              onClick={handleToggleDensity}
            >
              {density === 'compact' ? 'Compact 32px' : 'Comfortable 40px'}
            </button>
          )}

          <button
            type="button"
            className="backlog-btn"
            onClick={() => setMilestoneDialogState({ open: true, milestone: null })}
          >
            {t('backlog.newSprint')}
          </button>

          <button
            type="button"
            className="backlog-btn backlog-btn-primary backlog-btn-icon-leading"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus size={14} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" />
            <span>{t('backlog.newStories')}</span>
          </button>
        </div>
      </header>

      <div className="backlog-stage">
        {selectedIds.size > 0 && (
          <div className="backlog-bulk-bar" role="region" aria-label={t('backlog.bulkActionsLabel')}>
            <span className="backlog-tabular">
              {t('backlog.selectedCount', { count: selectedIds.size })}
            </span>
            <div className="backlog-toolbar-group">
              {targetMilestone && (
                <button
                  type="button"
                  className="backlog-btn backlog-btn-icon-leading"
                  onClick={() => handleBulkMoveSelected(targetMilestone.id)}
                >
                  <ArrowRightLeft
                    size={14}
                    strokeWidth={2}
                    absoluteStrokeWidth
                    className="backlog-rtl-flip"
                    aria-hidden="true"
                  />
                  <span>{t('backlog.moveToTarget', { name: targetMilestone.name })}</span>
                </button>
              )}
              <button
                type="button"
                className="backlog-btn"
                onClick={() => handleBulkMoveSelected(null)}
              >
                {t('backlog.moveToBacklog')}
              </button>
              <button
                type="button"
                className="backlog-btn"
                onClick={() => setSelectedIds(new Set())}
              >
                {t('backlog.clearSelection')}
              </button>
            </div>
          </div>
        )}

        {viewMode === 'split' ? (
          <div
            className="backlog-split-grid"
            data-testid="backlog-split-grid"
          >
            {/* Left Pane: Unscheduled Backlog Pool */}
            <section className="backlog-pane" aria-label={t('backlog.poolTitle')}>
              <div className="backlog-pane-header">
                <div className="backlog-pane-title-group">
                  <h2 className="backlog-pane-title">{t('backlog.poolTitle')}</h2>
                  <span className="backlog-count-pill backlog-tabular">
                    {backlogStories.length}
                  </span>
                </div>
              </div>

              <VirtualizedStoryList
                stories={backlogStories}
                project={project}
                density={density}
                containerMilestoneId={null}
                label={t('backlog.backlogStoriesLabel')}
                emptyText={t('backlog.emptyPool')}
                selectedIds={selectedIds}
                focusedRef={focusedRef}
                focusRequestToken={focusRequestToken}
                testId="backlog-pool-list"
                onToggleSelect={handleToggleSelect}
                onHoverChange={setHoveredRef}
                onFocusStory={setFocusedRef}
                onOpenPeek={handleOpenPeek}
                onMoveStory={handleMoveStoryInBucket}
                onDropStory={handleDropStory}
              />
            </section>

            {/* Right Pane: Target Sprint Bucket + Per-Role Capacity Waterline Bar */}
            <section className="backlog-pane" aria-label={t('backlog.targetSprintBucket')}>
              <div className="backlog-pane-header">
                <div className="backlog-pane-title-group">
                  <h2 className="backlog-pane-title">
                    {targetMilestone ? targetMilestone.name : t('backlog.noSprintSelected')}
                  </h2>
                  <span className="backlog-count-pill backlog-tabular">
                    {targetSprintStories.length}
                  </span>
                </div>

                <div className="backlog-toolbar-group">
                  <select
                    aria-label={t('backlog.selectTargetSprint')}
                    className="backlog-select"
                    value={targetMilestoneId !== null ? String(targetMilestoneId) : ''}
                    onChange={(e) =>
                      setTargetMilestoneId(e.target.value ? Number(e.target.value) : null)
                    }
                  >
                    {milestones.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                        {m.closed ? ` (${t('backlog.closed')})` : ''}
                      </option>
                    ))}
                  </select>

                  {targetMilestone && (
                    <button
                      type="button"
                      className="backlog-btn"
                      aria-label={t('backlog.editSprintLabel', { name: targetMilestone.name })}
                      onClick={() =>
                        setMilestoneDialogState({
                          open: true,
                          milestone: targetMilestone,
                        })
                      }
                    >
                      <Settings2
                        size={14}
                        strokeWidth={2}
                        absoluteStrokeWidth
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>
              </div>

              {targetMilestone && (
                <RoleCapacityBar
                  items={targetCapacityItems}
                  label={`${targetMilestone.name} role capacity`}
                />
              )}

              <VirtualizedStoryList
                stories={targetSprintStories}
                project={project}
                density={density}
                containerMilestoneId={targetMilestoneId}
                label={
                  targetMilestone
                    ? `${targetMilestone.name} stories`
                    : t('backlog.targetSprintStoriesLabel')
                }
                emptyText={t('backlog.emptyTargetSprint')}
                selectedIds={selectedIds}
                focusedRef={focusedRef}
                focusRequestToken={focusRequestToken}
                testId="target-sprint-list"
                onToggleSelect={handleToggleSelect}
                onHoverChange={setHoveredRef}
                onFocusStory={setFocusedRef}
                onOpenPeek={handleOpenPeek}
                onMoveStory={handleMoveStoryInBucket}
                onDropStory={handleDropStory}
              />
            </section>
          </div>
        ) : (
          /* Single-Stream List Mode */
          <div className="backlog-single-scroll" data-testid="backlog-single-stream">
            {milestones
              .slice()
              .sort((a, b) => a.order - b.order)
              .map((milestone) => {
                const sprintStories = filteredStories
                  .filter((s) => s.milestone === milestone.id)
                  .sort((a, b) => a.sprintOrder - b.sprintOrder);
                const capItems = calculateRoleCapacityBreakdown(
                  stories.filter((s) => s.milestone === milestone.id),
                  project,
                  milestone
                );

                return (
                  <section
                    key={milestone.id}
                    className="backlog-section-card"
                    aria-label={milestone.name}
                  >
                    <div className="backlog-pane-header">
                      <div className="backlog-pane-title-group">
                        <h2 className="backlog-pane-title">{milestone.name}</h2>
                        <span className="backlog-count-pill backlog-tabular">
                          {sprintStories.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="backlog-btn"
                        aria-label={t('backlog.editSprintLabel', { name: milestone.name })}
                        onClick={() =>
                          setMilestoneDialogState({ open: true, milestone })
                        }
                      >
                        {t('backlog.editSprint')}
                      </button>
                    </div>
                    <RoleCapacityBar
                      items={capItems}
                      compact
                      label={`${milestone.name} role capacity`}
                    />
                    <VirtualizedStoryList
                      stories={sprintStories}
                      project={project}
                      density={density}
                      containerMilestoneId={milestone.id}
                      label={`${milestone.name} stories`}
                      emptyText={t('backlog.emptySprint')}
                      selectedIds={selectedIds}
                      focusedRef={focusedRef}
                      focusRequestToken={focusRequestToken}
                      onToggleSelect={handleToggleSelect}
                      onHoverChange={setHoveredRef}
                      onFocusStory={setFocusedRef}
                      onOpenPeek={handleOpenPeek}
                      onMoveStory={handleMoveStoryInBucket}
                      onDropStory={handleDropStory}
                    />
                  </section>
                );
              })}

            <section
              className="backlog-section-card backlog-section-card-grow"
              aria-label={t('backlog.poolTitle')}
            >
              <div className="backlog-pane-header">
                <div className="backlog-pane-title-group">
                  <h2 className="backlog-pane-title">{t('backlog.poolTitle')}</h2>
                  <span className="backlog-count-pill backlog-tabular">
                    {backlogStories.length}
                  </span>
                </div>
              </div>
              <VirtualizedStoryList
                stories={backlogStories}
                project={project}
                density={density}
                containerMilestoneId={null}
                label={t('backlog.backlogStoriesLabel')}
                emptyText={t('backlog.emptyPool')}
                selectedIds={selectedIds}
                focusedRef={focusedRef}
                focusRequestToken={focusRequestToken}
                testId="backlog-pool-list"
                onToggleSelect={handleToggleSelect}
                onHoverChange={setHoveredRef}
                onFocusStory={setFocusedRef}
                onOpenPeek={handleOpenPeek}
                onMoveStory={handleMoveStoryInBucket}
                onDropStory={handleDropStory}
              />
            </section>
          </div>
        )}
      </div>

      {/* Instant 0ms Quick Picker (S / A / P / M / E) */}
      {activePicker && activePickerStory && (
        <QuickPicker
          pickerType={activePicker.type}
          story={activePickerStory}
          project={project}
          milestones={milestones}
          onApply={(patch, message) =>
            handleApplyStoryPatch(activePickerStory.ref, patch, message)
          }
          onClose={() => {
            setActivePicker(null);
            restoreFocus();
          }}
        />
      )}

      {/* Single / Bulk Create Stories Dialog */}
      <StoryCreateDialog
        open={createDialogOpen}
        onOpenChange={(open) => {
          setCreateDialogOpen(open);
          if (!open) restoreFocus();
        }}
        statuses={project.statuses}
        milestones={milestones}
        defaultMilestoneId={viewMode === 'split' ? targetMilestoneId : null}
        onCreate={handleCreateStories}
      />

      {/* Sprint / Milestone CRUD Dialog */}
      <MilestoneDialog
        open={milestoneDialogState.open}
        onOpenChange={(open) => {
          setMilestoneDialogState((prev) => ({ ...prev, open }));
          if (!open) restoreFocus();
        }}
        milestone={milestoneDialogState.milestone}
        onSave={handleSaveMilestone}
        onDelete={handleDeleteMilestone}
      />
    </section>
  );
}
