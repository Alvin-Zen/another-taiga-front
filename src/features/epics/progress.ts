import type { Epic, EpicPatch, EpicProgress, EpicProgressSegment, EpicStory } from './types';

/**
 * Aggregates related user story completion into segmented bar buckets.
 * Preserves semantic status colors and calculates closed/total percentage cleanly.
 */
export function computeEpicProgress(stories: readonly EpicStory[]): EpicProgress {
  const total = stories.length;
  if (total === 0) {
    return {
      total: 0,
      closed: 0,
      open: 0,
      blocked: 0,
      percent: 0,
      segments: [],
    };
  }

  let closed = 0;
  let blocked = 0;
  const buckets = new Map<
    string,
    { label: string; color: string; count: number; isClosed: boolean }
  >();

  for (const story of stories) {
    if (story.isClosed) closed += 1;
    if (story.isBlocked) blocked += 1;

    const bucketKey = `${story.isClosed ? 'closed' : 'open'}:${story.status}`;
    const existing = buckets.get(bucketKey);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(bucketKey, {
        label: story.statusName,
        color: story.statusColor,
        count: 1,
        isClosed: story.isClosed,
      });
    }
  }

  // Order closed segments first from inline-start so completion progress visually leads.
  const ordered = [...buckets.entries()].sort(([, a], [, b]) => {
    if (a.isClosed !== b.isClosed) return a.isClosed ? -1 : 1;
    return b.count - a.count;
  });

  const segments: EpicProgressSegment[] = ordered.map(([key, bucket]) => ({
    key,
    label: bucket.label,
    color: bucket.color,
    count: bucket.count,
    percentage: (bucket.count / total) * 100,
    isClosed: bucket.isClosed,
  }));

  return {
    total,
    closed,
    open: total - closed,
    blocked,
    percent: Math.round((closed / total) * 100),
    segments,
  };
}

export interface ThreeWayDiffResult {
  disjoint: boolean;
  overlappingKeys: Array<keyof EpicPatch>;
  serverChangedKeys: Array<keyof EpicPatch>;
  localChangedKeys: Array<keyof EpicPatch>;
  rebasedPatch: EpicPatch;
}

const PATCHABLE_KEYS: ReadonlyArray<keyof EpicPatch> = [
  'subject',
  'description',
  'color',
  'status',
  'assignedTo',
];

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/**
 * 3-way field diff per ADR-0001 §2.3 for Taiga 6 HTTP 400 (`body.version`) OCC responses.
 * - Disjoint edits: auto-rebase onto `latestServer.version`.
 * - Overlapping edits: return conflict keys for interactive resolution dialog.
 */
export function computeThreeWayOccDiff(
  baseSnapshot: Epic,
  localPatch: EpicPatch,
  latestServer: Epic
): ThreeWayDiffResult {
  const serverChangedKeys: Array<keyof EpicPatch> = [];
  const localChangedKeys: Array<keyof EpicPatch> = [];
  const overlappingKeys: Array<keyof EpicPatch> = [];
  const rebasedPatch: EpicPatch = {};

  for (const key of PATCHABLE_KEYS) {
    const serverChanged = !valuesEqual(latestServer[key], baseSnapshot[key]);
    const hasLocalChange =
      Object.prototype.hasOwnProperty.call(localPatch, key) &&
      localPatch[key] !== undefined &&
      !valuesEqual(localPatch[key], baseSnapshot[key]);

    if (serverChanged) serverChangedKeys.push(key);
    if (hasLocalChange) {
      localChangedKeys.push(key);
      if (serverChanged && !valuesEqual(localPatch[key], latestServer[key])) {
        overlappingKeys.push(key);
      } else {
        Object.assign(rebasedPatch, { [key]: localPatch[key] });
      }
    }
  }

  return {
    disjoint: overlappingKeys.length === 0,
    overlappingKeys,
    serverChangedKeys,
    localChangedKeys,
    rebasedPatch,
  };
}
