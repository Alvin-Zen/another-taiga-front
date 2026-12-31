import type {
  KanbanStatus,
  KanbanSwimlane,
  KanbanUserStory,
  StatusHeatmapSegment,
  StoryMoveIntent,
  SwimlaneHeatmapSummary,
  SwimlaneRowDescriptor,
} from './types';

export const UNCATEGORIZED_SWIMLANE_KEY = 'swimlane-null';

export function getSwimlaneKey(swimlaneId: number | null): string {
  return swimlaneId === null ? UNCATEGORIZED_SWIMLANE_KEY : `swimlane-${swimlaneId}`;
}

export function getCellKey(swimlaneId: number | null, statusId: number): string {
  return `${getSwimlaneKey(swimlaneId)}::status-${statusId}`;
}

/**
 * Builds ordered swimlane rows and explicitly includes a `swimlane: null`
 * uncategorized bucket whenever uncategorized stories exist or when explicitly requested.
 */
export function buildSwimlaneRows(
  swimlanes: readonly KanbanSwimlane[],
  stories: readonly KanbanUserStory[],
  options: { includeEmptyUncategorized?: boolean; uncategorizedLabel?: string } = {}
): SwimlaneRowDescriptor[] {
  const { includeEmptyUncategorized = true, uncategorizedLabel = 'Unassigned' } = options;

  const sortedSwimlanes = [...swimlanes].sort((a, b) => a.order - b.order || a.id - b.id);
  const rows: SwimlaneRowDescriptor[] = sortedSwimlanes.map((lane) => ({
    key: getSwimlaneKey(lane.id),
    id: lane.id,
    name: lane.name,
    order: lane.order,
    isUncategorized: false,
  }));

  const hasNullStories = stories.some((story) => story.swimlaneId === null);
  if (hasNullStories || includeEmptyUncategorized || rows.length === 0) {
    rows.push({
      key: UNCATEGORIZED_SWIMLANE_KEY,
      id: null,
      name: uncategorizedLabel,
      order: Number.MAX_SAFE_INTEGER,
      isUncategorized: true,
    });
  }

  return rows;
}

/**
 * Groups user stories into a deterministic `Swimlane x Status` matrix map
 * keyed by `getCellKey(swimlaneId, statusId)`.
 */
export function groupStoriesByCell(
  stories: readonly KanbanUserStory[],
  swimlaneRows: readonly SwimlaneRowDescriptor[],
  statuses: readonly KanbanStatus[]
): Map<string, KanbanUserStory[]> {
  const matrix = new Map<string, KanbanUserStory[]>();

  for (const lane of swimlaneRows) {
    for (const status of statuses) {
      matrix.set(getCellKey(lane.id, status.id), []);
    }
  }

  for (const story of stories) {
    const key = getCellKey(story.swimlaneId, story.statusId);
    const bucket = matrix.get(key);
    if (bucket) {
      bucket.push(story);
    } else {
      matrix.set(key, [story]);
    }
  }

  for (const bucket of matrix.values()) {
    bucket.sort((a, b) => a.kanbanOrder - b.kanbanOrder || a.id - b.id);
  }

  return matrix;
}

/**
 * Computes inline miniature segmented heatmap data for a collapsed swimlane row.
 */
export function computeSwimlaneHeatmap(
  swimlaneId: number | null,
  statuses: readonly KanbanStatus[],
  matrix: ReadonlyMap<string, readonly KanbanUserStory[]>
): SwimlaneHeatmapSummary {
  const counts = statuses.map((status) => {
    const items = matrix.get(getCellKey(swimlaneId, status.id)) ?? [];
    return { status, count: items.length };
  });

  const total = counts.reduce((sum, entry) => sum + entry.count, 0);

  const segments: StatusHeatmapSegment[] = counts.map(({ status, count }) => {
    const isOverWip = status.wipLimit !== null && count > status.wipLimit;
    return {
      statusId: status.id,
      statusName: status.name,
      color: status.color,
      count,
      fraction: total > 0 ? count / total : 0,
      wipLimit: status.wipLimit,
      isOverWip,
    };
  });

  const overWipStatuses = segments.filter((segment) => segment.isOverWip);

  return {
    total,
    overWipStatuses,
    hasWipWarning: overWipStatuses.length > 0,
    segments,
  };
}

/**
 * Returns the flat visual reading order of visible story refs (skipping collapsed swimlanes)
 * for `J` / `K` cursor traversal.
 */
export function getVisibleStoryRefs(
  swimlaneRows: readonly SwimlaneRowDescriptor[],
  statuses: readonly KanbanStatus[],
  matrix: ReadonlyMap<string, readonly KanbanUserStory[]>,
  collapsedSwimlaneKeys: ReadonlySet<string>
): number[] {
  const refs: number[] = [];

  for (const lane of swimlaneRows) {
    if (collapsedSwimlaneKeys.has(lane.key)) {
      continue;
    }
    for (const status of statuses) {
      const bucket = matrix.get(getCellKey(lane.id, status.id));
      if (!bucket) continue;
      for (const story of bucket) {
        refs.push(story.ref);
      }
    }
  }

  return refs;
}

/**
 * Optimistically moves a story to a target `(swimlaneId, statusId, targetIndex)`
 * and re-indexes affected bucket `kanbanOrder` values.
 */
export function applyOptimisticMove(
  stories: readonly KanbanUserStory[],
  intent: StoryMoveIntent
): {
  nextStories: KanbanUserStory[];
  orderedTargetIds: number[];
  afterUserstoryId?: number;
} {
  const movingStory = stories.find((s) => s.id === intent.storyId);
  if (!movingStory) {
    return { nextStories: [...stories], orderedTargetIds: [] };
  }

  const isSameCell =
    intent.fromStatusId === intent.toStatusId &&
    intent.fromSwimlaneId === intent.toSwimlaneId;

  let insertionIndex = intent.targetIndex;
  if (isSameCell && intent.targetIndex < Number.MAX_SAFE_INTEGER) {
    const originalSameCell = stories
      .filter(
        (s) =>
          s.swimlaneId === intent.fromSwimlaneId &&
          s.statusId === intent.fromStatusId
      )
      .sort((a, b) => a.kanbanOrder - b.kanbanOrder || a.id - b.id);
    const sourceIndex = originalSameCell.findIndex((s) => s.id === intent.storyId);
    if (sourceIndex !== -1 && sourceIndex < intent.targetIndex) {
      insertionIndex = intent.targetIndex - 1;
    }
  }

  const targetBucket = stories
    .filter(
      (s) =>
        s.id !== intent.storyId &&
        s.swimlaneId === intent.toSwimlaneId &&
        s.statusId === intent.toStatusId
    )
    .sort((a, b) => a.kanbanOrder - b.kanbanOrder || a.id - b.id);

  const clampedIndex = Math.max(0, Math.min(insertionIndex, targetBucket.length));
  const updatedMovingStory: KanbanUserStory = {
    ...movingStory,
    statusId: intent.toStatusId,
    swimlaneId: intent.toSwimlaneId,
  };

  targetBucket.splice(clampedIndex, 0, updatedMovingStory);

  const orderMap = new Map<number, number>();
  targetBucket.forEach((story, idx) => {
    orderMap.set(story.id, idx + 1);
  });

  if (!isSameCell) {
    const sourceBucket = stories
      .filter(
        (s) =>
          s.id !== intent.storyId &&
          s.swimlaneId === intent.fromSwimlaneId &&
          s.statusId === intent.fromStatusId
      )
      .sort((a, b) => a.kanbanOrder - b.kanbanOrder || a.id - b.id);
    sourceBucket.forEach((story, idx) => {
      orderMap.set(story.id, idx + 1);
    });
  }

  const nextStories = stories.map((story) => {
    if (story.id === intent.storyId) {
      return {
        ...updatedMovingStory,
        kanbanOrder: orderMap.get(story.id) ?? 1,
      };
    }
    const nextOrder = orderMap.get(story.id);
    if (nextOrder !== undefined && nextOrder !== story.kanbanOrder) {
      return { ...story, kanbanOrder: nextOrder };
    }
    return story;
  });

  const afterUserstoryId =
    clampedIndex > 0 ? targetBucket[clampedIndex - 1]?.id : undefined;

  return {
    nextStories,
    orderedTargetIds: targetBucket.map((story) => story.id),
    afterUserstoryId,
  };
}

/**
 * Computes compact member initials for avatar fallbacks.
 */
export function getMemberInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

/**
 * Formats story points deterministically for `tabular-nums` display.
 */
export function formatPoints(points: number | null | undefined): string {
  if (points === null || points === undefined || Number.isNaN(points)) {
    return '—';
  }
  return Number.isInteger(points) ? String(points) : points.toFixed(1);
}

/**
 * Checks whether keyboard shortcuts must be bypassed because focus/target is inside
 * an editable input, select, contenteditable, combobox, cmdk input, or CodeMirror editor.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;

  if (target.closest('input, textarea, select')) return true;
  if (target.closest('[contenteditable="true"], [contenteditable=""]')) return true;
  if (target.closest('[cmdk-input], [role="combobox"], .cm-editor')) return true;

  return false;
}
