import { HTTPError } from 'ky';

export type OccSnapshot = Record<string, unknown> & { version?: number };

export interface OccConflictFieldDetail {
  key: string;
  baseValue: unknown;
  localValue: unknown;
  serverValue: unknown;
}

export interface OccConflictErrorDetails<T extends OccSnapshot = OccSnapshot> {
  resource: string;
  baseSnapshot: T;
  localPatch: Partial<T> & { version?: number };
  latestServer: T;
  overlappingKeys: string[];
  cause?: unknown;
}

/**
 * Thrown when a 3-way OCC diff detects that both the local user and the server
 * modified at least one overlapping field. Consumed by `<OccConflictDialog />`
 * for side-by-side per-field resolution.
 */
export class OccConflictError<T extends OccSnapshot = OccSnapshot> extends Error {
  readonly resource: string;
  readonly baseSnapshot: T;
  readonly localPatch: Partial<T> & { version?: number };
  readonly latestServer: T;
  readonly overlappingKeys: string[];
  readonly localVersion?: number;
  readonly serverVersion?: number;
  readonly fields: OccConflictFieldDetail[];

  constructor(details: OccConflictErrorDetails<T>) {
    const summary = details.overlappingKeys.join(', ');
    super(
      `OCC conflict on ${details.resource}: overlapping fields (${summary}).`,
      details.cause !== undefined ? { cause: details.cause } : undefined
    );
    this.name = 'OccConflictError';
    this.resource = details.resource;
    this.baseSnapshot = details.baseSnapshot;
    this.localPatch = details.localPatch;
    this.latestServer = details.latestServer;
    this.overlappingKeys = details.overlappingKeys;
    this.localVersion =
      typeof details.localPatch.version === 'number'
        ? details.localPatch.version
        : typeof details.baseSnapshot.version === 'number'
          ? details.baseSnapshot.version
          : undefined;
    this.serverVersion =
      typeof details.latestServer.version === 'number' ? details.latestServer.version : undefined;
    this.fields = details.overlappingKeys.map((key) => ({
      key,
      baseValue: details.baseSnapshot[key],
      localValue: details.localPatch[key],
      serverValue: details.latestServer[key],
    }));
  }
}

export interface ThreeWayFieldDiff {
  serverChangedKeys: string[];
  localChangedKeys: string[];
  overlappingKeys: string[];
}

export function deepEqual(a: unknown, b: unknown, seen = new WeakMap<object, WeakSet<object>>()): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }

  // Handle cycles defensively.
  let seenForA = seen.get(a);
  if (seenForA?.has(b)) return true;
  if (!seenForA) {
    seenForA = new WeakSet<object>();
    seen.set(a, seenForA);
  }
  seenForA.add(b);

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i], seen)) return false;
    }
    return true;
  }

  const keysA = Object.keys(a as Record<string, unknown>);
  const keysB = Object.keys(b as Record<string, unknown>);
  if (keysA.length !== keysB.length) return false;

  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(recB, key)) return false;
    if (!deepEqual(recA[key], recB[key], seen)) return false;
  }
  return true;
}

/**
 * Computes a 3-way field-level diff across `(baseSnapshot, localPatch, latestServer)`.
 * The `version` key is excluded because it is expected to diverge during OCC conflicts.
 */
export function computeThreeWayFieldDiff<T extends OccSnapshot>(
  baseSnapshot: T,
  localPatch: Partial<T>,
  latestServer: T
): ThreeWayFieldDiff {
  const localChangedKeys: string[] = [];
  const serverChangedKeys: string[] = [];

  for (const key of Object.keys(localPatch)) {
    if (key === 'version') continue;
    const localValue = localPatch[key];
    if (localValue === undefined) continue;
    if (!deepEqual(localValue, baseSnapshot[key])) {
      localChangedKeys.push(key);
    }
  }

  const serverKeys = new Set([...Object.keys(baseSnapshot), ...Object.keys(latestServer)]);
  for (const key of serverKeys) {
    if (key === 'version') continue;
    if (!deepEqual(latestServer[key], baseSnapshot[key])) {
      serverChangedKeys.push(key);
    }
  }

  const serverChangedSet = new Set(serverChangedKeys);
  const overlappingKeys = localChangedKeys.filter((key) => serverChangedSet.has(key));

  return {
    serverChangedKeys,
    localChangedKeys,
    overlappingKeys,
  };
}

export function isOccConflictStatus(status: number): boolean {
  return status === 400 || status === 409 || status === 412;
}

/**
 * Inspects a Taiga 6 error response JSON payload to determine whether it represents
 * a `version` OCC validation error (HTTP `400`).
 */
export function hasOccVersionError(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as Record<string, unknown>;

  if ('version' in record && record.version !== undefined && record.version !== null) {
    if (Array.isArray(record.version) && record.version.length > 0) return true;
    if (typeof record.version === 'string' && record.version.trim().length > 0) return true;
  }

  if (
    typeof record._error_message === 'string' &&
    record._error_message.toLowerCase().includes('version')
  ) {
    return true;
  }

  return false;
}

export async function isOccHttpError(error: unknown): Promise<boolean> {
  if (!(error instanceof HTTPError)) return false;
  const { status } = error.response;
  if (status === 409 || status === 412) return true;
  if (status !== 400) return false;

  if (error.data !== undefined) {
    return hasOccVersionError(error.data);
  }

  if (error.response.bodyUsed) {
    return false;
  }

  try {
    const payload: unknown = await error.response.clone().json();
    return hasOccVersionError(payload);
  } catch {
    return false;
  }
}

export interface AutoRebaseEvent<T extends OccSnapshot> {
  resource: string;
  previousVersion?: number;
  newVersion?: number;
  rebasedPatch: Partial<T> & { version?: number };
  diff: ThreeWayFieldDiff;
}

export interface ExecuteWithOccRebaseOptions<T extends OccSnapshot, TResult = T> {
  resource: string;
  baseSnapshot: T;
  localPatch: Partial<T> & { version?: number };
  sendPatch: (patch: Partial<T> & { version?: number }) => Promise<TResult>;
  fetchLatest: () => Promise<T>;
  onAutoRebase?: (event: AutoRebaseEvent<T>) => void;
}

/**
 * Executes a `PATCH`/`PUT` mutation with Taiga 6 HTTP `400` (`body.version`) OCC
 * interception (also compatible with `409`/`412`).
 *
 * - Disjoint field changes: automatically rebases onto `latestServer.version` and
 *   retries **once** silently, invoking `onAutoRebase`.
 * - Overlapping field changes: throws `OccConflictError` for interactive resolution.
 */
export async function executeWithOccRebase<T extends OccSnapshot, TResult = T>(
  options: ExecuteWithOccRebaseOptions<T, TResult>
): Promise<TResult> {
  const { resource, baseSnapshot, localPatch, sendPatch, fetchLatest, onAutoRebase } = options;

  try {
    return await sendPatch(localPatch);
  } catch (error) {
    const occ = await isOccHttpError(error);
    if (!occ) {
      throw error;
    }

    const latestServer = await fetchLatest();
    const diff = computeThreeWayFieldDiff(baseSnapshot, localPatch, latestServer);

    if (diff.overlappingKeys.length > 0) {
      throw new OccConflictError({
        resource,
        baseSnapshot,
        localPatch,
        latestServer,
        overlappingKeys: diff.overlappingKeys,
        cause: error,
      });
    }

    const rebasedPatchRecord: Record<string, unknown> = {
      version: latestServer.version,
    };
    for (const key of diff.localChangedKeys) {
      rebasedPatchRecord[key] = localPatch[key];
    }
    const rebasedPatch = rebasedPatchRecord as Partial<T> & { version?: number };

    try {
      const result = await sendPatch(rebasedPatch);
      onAutoRebase?.({
        resource,
        previousVersion: localPatch.version ?? baseSnapshot.version,
        newVersion: latestServer.version,
        rebasedPatch,
        diff,
      });
      return result;
    } catch (retryError) {
      const retryOcc = await isOccHttpError(retryError);
      if (!retryOcc) {
        throw retryError;
      }

      // Single auto-rebase attempt already exhausted; surface conflict to UI.
      const secondLatest = await fetchLatest();
      const secondDiff = computeThreeWayFieldDiff(baseSnapshot, localPatch, secondLatest);
      throw new OccConflictError({
        resource,
        baseSnapshot,
        localPatch,
        latestServer: secondLatest,
        overlappingKeys:
          secondDiff.overlappingKeys.length > 0 ? secondDiff.overlappingKeys : ['version'],
        cause: retryError,
      });
    }
  }
}
