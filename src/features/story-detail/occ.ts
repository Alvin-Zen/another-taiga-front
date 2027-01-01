import type { OccConflictField } from '../../components/ui';
import type { StoryDetail, StoryPatch } from './types';

export const STORY_FIELD_LABELS: Record<keyof StoryPatch, string> = {
  subject: 'Title',
  description: 'Description',
  statusId: 'Status',
  assignedTo: 'Assignee',
  milestoneId: 'Sprint',
  swimlaneId: 'Swimlane',
  points: 'Story points',
  tags: 'Tags',
  isBlocked: 'Blocked state',
  blockedNote: 'Blocked reason',
};

const PATCHABLE_KEYS: readonly (keyof StoryPatch)[] = [
  'subject',
  'description',
  'statusId',
  'assignedTo',
  'milestoneId',
  'swimlaneId',
  'points',
  'tags',
  'isBlocked',
  'blockedNote',
];

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const recordA = a as Record<string, unknown>;
  const recordB = b as Record<string, unknown>;
  const keysA = Object.keys(recordA);
  const keysB = Object.keys(recordB);
  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(recordB, key)) return false;
    if (!deepEqual(recordA[key], recordB[key])) return false;
  }
  return true;
}

export function isOccConflictResponse(status: number, body: unknown): boolean {
  if (status === 409 || status === 412) return true;
  if (status !== 400) return false;
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  return Object.prototype.hasOwnProperty.call(record, 'version');
}

export interface ThreeWayDiffResult {
  serverChangedKeys: (keyof StoryPatch)[];
  localChangedKeys: (keyof StoryPatch)[];
  overlappingKeys: (keyof StoryPatch)[];
}

/**
 * 3-way field diff per ADR-0001 §2.3:
 * compares baseSnapshot, localPatch, and latestServer to decide between
 * silent disjoint-field auto-rebase and interactive same-field resolution.
 */
export function computeThreeWayDiff(
  baseSnapshot: StoryDetail,
  localPatch: StoryPatch,
  latestServer: StoryDetail
): ThreeWayDiffResult {
  const serverChangedKeys: (keyof StoryPatch)[] = [];
  const localChangedKeys: (keyof StoryPatch)[] = [];
  const overlappingKeys: (keyof StoryPatch)[] = [];

  for (const key of PATCHABLE_KEYS) {
    const serverChanged = !deepEqual(latestServer[key], baseSnapshot[key]);
    const hasLocal = Object.prototype.hasOwnProperty.call(localPatch, key);
    const localChanged = hasLocal && !deepEqual(localPatch[key], baseSnapshot[key]);

    if (serverChanged) serverChangedKeys.push(key);
    if (localChanged) localChangedKeys.push(key);
    // Exclude fields where both local and server converged to the exact same value.
    if (serverChanged && localChanged && !deepEqual(localPatch[key], latestServer[key])) {
      overlappingKeys.push(key);
    }
  }

  return { serverChangedKeys, localChangedKeys, overlappingKeys };
}

export function buildOccConflictFields(
  overlappingKeys: (keyof StoryPatch)[],
  localPatch: StoryPatch,
  latestServer: StoryDetail
): OccConflictField[] {
  return overlappingKeys.map((key) => ({
    key,
    label: STORY_FIELD_LABELS[key],
    localValue: localPatch[key],
    serverValue: latestServer[key],
  }));
}

export class OccConflictError extends Error {
  readonly resourceLabel: string;
  readonly baseSnapshot: StoryDetail;
  readonly localPatch: StoryPatch;
  readonly latestServer: StoryDetail;
  readonly overlappingKeys: (keyof StoryPatch)[];

  constructor(params: {
    resourceLabel: string;
    baseSnapshot: StoryDetail;
    localPatch: StoryPatch;
    latestServer: StoryDetail;
    overlappingKeys: (keyof StoryPatch)[];
  }) {
    super(
      `Version conflict on ${params.resourceLabel}: overlapping fields ${params.overlappingKeys.join(', ')}`
    );
    this.name = 'OccConflictError';
    this.resourceLabel = params.resourceLabel;
    this.baseSnapshot = params.baseSnapshot;
    this.localPatch = params.localPatch;
    this.latestServer = params.latestServer;
    this.overlappingKeys = params.overlappingKeys;
  }
}

export function buildStoryPatch(base: StoryDetail, draft: StoryDetail): StoryPatch {
  const patch: StoryPatch = {};

  if (draft.subject !== base.subject) patch.subject = draft.subject;
  // Byte-for-byte exact equality check: never emit description when untouched.
  if (draft.description !== base.description) patch.description = draft.description;
  if (draft.statusId !== base.statusId) patch.statusId = draft.statusId;
  if (draft.assignedTo !== base.assignedTo) patch.assignedTo = draft.assignedTo;
  if (draft.milestoneId !== base.milestoneId) patch.milestoneId = draft.milestoneId;
  if (draft.swimlaneId !== base.swimlaneId) patch.swimlaneId = draft.swimlaneId;
  if (!deepEqual(draft.points, base.points)) patch.points = { ...draft.points };
  if (!deepEqual(draft.tags, base.tags)) patch.tags = [...draft.tags];
  if (draft.isBlocked !== base.isBlocked) patch.isBlocked = draft.isBlocked;
  if (draft.blockedNote !== base.blockedNote) patch.blockedNote = draft.blockedNote;

  return patch;
}

export function mergeResolvedPatch(
  basePatch: StoryPatch,
  latestServer: StoryDetail,
  resolved: Record<string, unknown>
): StoryPatch {
  const nextPatch: StoryPatch = {};

  for (const key of PATCHABLE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(resolved, key)) {
      const value = resolved[key];
      if (!deepEqual(value, latestServer[key])) {
        (nextPatch as Record<string, unknown>)[key] = value;
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(basePatch, key)) {
      const value = basePatch[key];
      if (!deepEqual(value, latestServer[key])) {
        (nextPatch as Record<string, unknown>)[key] = value;
      }
    }
  }

  return nextPatch;
}
