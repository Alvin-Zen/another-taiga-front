import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';
import type { TaigaChangeEvent } from './protocol';
import type { TaigaEventsClient } from './TaigaEventsClient';

export type ReconcileResult =
  | { action: 'dropped'; reason: 'self_echo' | 'stale_version' | 'no_keys' }
  | { action: 'deferred'; keys: QueryKey[] }
  | { action: 'invalidated'; keys: QueryKey[] };

export interface RealtimeCacheReconcilerOptions {
  queryClient: QueryClient;
  localSessionId: string;
  /**
   * Maps a normalized `TaigaChangeEvent` to one or more TanStack Query keys
   * that should be invalidated when the event passes all three guards.
   */
  resolveQueryKeys?: (event: TaigaChangeEvent) => QueryKey[];
  /**
   * Optional custom version lookup returning the highest locally cached
   * integer `version` for the entity described by `event`.
   */
  getCachedVersion?: (
    event: TaigaChangeEvent,
    queryClient: QueryClient,
    queryKeys: QueryKey[]
  ) => number | null;
  /**
   * Target emitting native `dragstart` / `dragend` / `drop` / `pointerdown` events.
   * Defaults to `window` when running in a browser environment. Pass `null`
   * to disable global drag listeners.
   */
  dragTarget?: EventTarget | null;
  onEventDropped?: (
    reason: 'self_echo' | 'stale_version' | 'no_keys',
    event: TaigaChangeEvent
  ) => void;
  onInvalidationDeferred?: (keys: QueryKey[], event: TaigaChangeEvent) => void;
  onFlushed?: (keys: QueryKey[]) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function matchesEntityId(candidateId: unknown, targetPk: number | string): boolean {
  if (typeof candidateId !== 'number' && typeof candidateId !== 'string') {
    return false;
  }
  return String(candidateId) === String(targetPk);
}

function extractEntityVersion(data: unknown, targetPk: number | string): number | null {
  if (Array.isArray(data)) {
    let maxVersion: number | null = null;
    for (const item of data) {
      if (isRecord(item) && matchesEntityId(item.id, targetPk) && typeof item.version === 'number') {
        maxVersion = maxVersion === null ? item.version : Math.max(maxVersion, item.version);
      }
    }
    return maxVersion;
  }

  if (!isRecord(data)) {
    return null;
  }

  if (matchesEntityId(data.id, targetPk) && typeof data.version === 'number') {
    return data.version;
  }

  if (isRecord(data.story)) {
    const nestedStoryVersion = extractEntityVersion(data.story, targetPk);
    if (nestedStoryVersion !== null) {
      return nestedStoryVersion;
    }
  }

  if (Array.isArray(data.items)) {
    return extractEntityVersion(data.items, targetPk);
  }

  if (Array.isArray(data.pages)) {
    let maxVersion: number | null = null;
    for (const page of data.pages) {
      const pageVersion = extractEntityVersion(page, targetPk);
      if (pageVersion !== null) {
        maxVersion = maxVersion === null ? pageVersion : Math.max(maxVersion, pageVersion);
      }
    }
    return maxVersion;
  }

  return null;
}

/**
 * Default key mapping convention for Taiga project entity invalidations.
 */
export function defaultResolveQueryKeys(event: TaigaChangeEvent): QueryKey[] {
  if (event.projectId !== null && event.entity !== null) {
    const keys: QueryKey[] = [['projects', event.projectId, event.entity]];
    if (event.pk !== null) {
      keys.push(['projects', event.projectId, event.entity, event.pk]);
    }
    return keys;
  }

  if (event.entity !== null) {
    return event.pk !== null ? [[event.entity], [event.entity, event.pk]] : [[event.entity]];
  }

  return [];
}

/**
 * Default high-water-mark version lookup inspecting only the queries matched
 * by the resolved invalidation keys.
 */
export function defaultGetCachedVersion(
  event: TaigaChangeEvent,
  queryClient: QueryClient,
  queryKeys: QueryKey[]
): number | null {
  if (event.pk === null) {
    return null;
  }

  let maxVersion: number | null = null;

  for (const queryKey of queryKeys) {
    const entries = queryClient.getQueriesData({ queryKey });
    for (const [, data] of entries) {
      const version = extractEntityVersion(data, event.pk);
      if (version !== null) {
        maxVersion = maxVersion === null ? version : Math.max(maxVersion, version);
      }
    }
  }

  return maxVersion;
}

/**
 * Three-guard TanStack Query v5 reconciliation coordinator protecting against
 * optimistic DnD / mutation rubber-banding (ADR-0001 §3 & Roadmap §3 Trap 3):
 *
 * 1. **Self-echo suppression:** Drops frames where `session_id === localSessionId`.
 * 2. **`version` high-water mark:** Ignores stale/duplicate frames where `eventVersion <= cachedVersion`.
 * 3. **Drag & in-flight mutation deferral:** Queues invalidation keys into a
 *    structurally deduplicated buffer while native dragging (`dragstart`/`dragend`/`drop`,
 *    with `pointerdown` broken-drag recovery), manual drag locks, or TanStack Query
 *    mutations are in flight, flushing once all activity settles in a single batched pass.
 */
export class RealtimeCacheReconciler {
  private readonly queryClient: QueryClient;
  private readonly localSessionId: string;
  private readonly resolveQueryKeys: (event: TaigaChangeEvent) => QueryKey[];
  private readonly getCachedVersion: (
    event: TaigaChangeEvent,
    queryClient: QueryClient,
    queryKeys: QueryKey[]
  ) => number | null;
  private readonly dragTarget: EventTarget | null;
  private readonly onEventDropped?: RealtimeCacheReconcilerOptions['onEventDropped'];
  private readonly onInvalidationDeferred?: RealtimeCacheReconcilerOptions['onInvalidationDeferred'];
  private readonly onFlushed?: RealtimeCacheReconcilerOptions['onFlushed'];

  private readonly pendingInvalidationKeys = new Map<string, QueryKey>();
  private isNativeDragging = false;
  private manualDragCount = 0;
  private mutationUnsubscribe: (() => void) | null = null;
  private attached = false;

  private readonly handleDragStart = (): void => {
    this.isNativeDragging = true;
  };

  private readonly handleDragEnd = (): void => {
    this.isNativeDragging = false;
    this.tryFlush();
  };

  /**
   * Broken-drag safety net: native HTML5 DnD does not dispatch `pointerdown`
   * while a drag is active, so receiving one while `isNativeDragging` is true
   * means the previous drag ended after its source element was unmounted
   * (e.g., cross-column Kanban move or virtualized list scroll).
   */
  private readonly handlePointerDown = (): void => {
    if (!this.isNativeDragging) {
      return;
    }
    this.isNativeDragging = false;
    this.tryFlush();
  };

  constructor(options: RealtimeCacheReconcilerOptions) {
    this.queryClient = options.queryClient;
    this.localSessionId = options.localSessionId;
    this.resolveQueryKeys = options.resolveQueryKeys ?? defaultResolveQueryKeys;
    this.getCachedVersion = options.getCachedVersion ?? defaultGetCachedVersion;
    this.dragTarget =
      options.dragTarget !== undefined
        ? options.dragTarget
        : typeof window !== 'undefined'
          ? window
          : null;
    this.onEventDropped = options.onEventDropped;
    this.onInvalidationDeferred = options.onInvalidationDeferred;
    this.onFlushed = options.onFlushed;

    this.attach();
  }

  /**
   * Attaches global drag listeners and the TanStack Query mutation cache observer.
   * Called automatically by the constructor and safe to call idempotently.
   */
  attach(): void {
    if (this.attached) {
      return;
    }
    this.attached = true;

    if (this.dragTarget) {
      this.dragTarget.addEventListener('dragstart', this.handleDragStart);
      this.dragTarget.addEventListener('dragend', this.handleDragEnd);
      this.dragTarget.addEventListener('drop', this.handleDragEnd);
      this.dragTarget.addEventListener('pointerdown', this.handlePointerDown);
    }

    this.mutationUnsubscribe = this.queryClient.getMutationCache().subscribe((mutationEvent) => {
      if (mutationEvent.type === 'updated' || mutationEvent.type === 'removed') {
        this.tryFlush();
      }
    });
  }

  /**
   * Removes all listeners and clears pending buffered invalidations.
   */
  destroy(): void {
    if (this.dragTarget && this.attached) {
      this.dragTarget.removeEventListener('dragstart', this.handleDragStart);
      this.dragTarget.removeEventListener('dragend', this.handleDragEnd);
      this.dragTarget.removeEventListener('drop', this.handleDragEnd);
      this.dragTarget.removeEventListener('pointerdown', this.handlePointerDown);
    }

    this.mutationUnsubscribe?.();
    this.mutationUnsubscribe = null;
    this.attached = false;
    this.isNativeDragging = false;
    this.manualDragCount = 0;
    this.pendingInvalidationKeys.clear();
  }

  /**
   * Explicit drag-lock helper for programmatic/keyboard or non-native DnD adapters.
   */
  beginDrag(): () => void {
    this.manualDragCount += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.endDrag();
    };
  }

  endDrag(): void {
    if (this.manualDragCount > 0) {
      this.manualDragCount -= 1;
    }
    this.tryFlush();
  }

  isDragging(): boolean {
    return this.isNativeDragging || this.manualDragCount > 0;
  }

  isDeferred(): boolean {
    return this.isDragging() || this.queryClient.isMutating() > 0;
  }

  getPendingInvalidationKeys(): QueryKey[] {
    return Array.from(this.pendingInvalidationKeys.values());
  }

  /**
   * Processes a normalized `taiga-events` change frame through all three guards.
   */
  readonly handleEvent = (event: TaigaChangeEvent): ReconcileResult => {
    // Guard 1: Self-echo suppression
    if (event.sessionId !== null && event.sessionId === this.localSessionId) {
      this.onEventDropped?.('self_echo', event);
      return { action: 'dropped', reason: 'self_echo' };
    }

    const queryKeys = this.resolveQueryKeys(event);
    if (queryKeys.length === 0) {
      this.onEventDropped?.('no_keys', event);
      return { action: 'dropped', reason: 'no_keys' };
    }

    // Guard 2: `version` high-water-mark check (allow `delete` frames carrying final pre-delete version)
    const cachedVersion = this.getCachedVersion(event, this.queryClient, queryKeys);
    if (
      event.eventType !== 'delete' &&
      typeof event.version === 'number' &&
      typeof cachedVersion === 'number' &&
      event.version <= cachedVersion
    ) {
      this.onEventDropped?.('stale_version', event);
      return { action: 'dropped', reason: 'stale_version' };
    }

    // Deduplicate structurally using TanStack Query's canonical key hash
    const uniqueKeys = new Map<string, QueryKey>();
    for (const key of queryKeys) {
      uniqueKeys.set(hashKey(key), key);
    }

    // Guard 3: Drag & in-flight mutation deferral buffer
    if (this.isDeferred()) {
      for (const [hashed, key] of uniqueKeys) {
        this.pendingInvalidationKeys.set(hashed, key);
      }
      const deferredList = Array.from(uniqueKeys.values());
      this.onInvalidationDeferred?.(deferredList, event);
      return { action: 'deferred', keys: deferredList };
    }

    const toInvalidate = Array.from(uniqueKeys.values());
    for (const queryKey of toInvalidate) {
      void this.queryClient.invalidateQueries({ queryKey });
    }
    return { action: 'invalidated', keys: toInvalidate };
  };

  /**
   * Flushes all buffered invalidation keys in a single batched pass when no
   * drag or mutation is currently active.
   */
  tryFlush(): boolean {
    if (this.isDeferred() || this.pendingInvalidationKeys.size === 0) {
      return false;
    }

    const keys = Array.from(this.pendingInvalidationKeys.values());
    this.pendingInvalidationKeys.clear();

    for (const queryKey of keys) {
      void this.queryClient.invalidateQueries({ queryKey });
    }
    this.onFlushed?.(keys);
    return true;
  }
}

/**
 * Connects a `TaigaEventsClient` to a `RealtimeCacheReconciler` and returns
 * a disposer that cleanly detaches both the event listener and reconciler.
 */
export function bindRealtimeCacheReconciler(
  client: TaigaEventsClient,
  reconciler: RealtimeCacheReconciler
): () => void {
  const removeEventListener = client.addEventListener(reconciler.handleEvent);
  let disposed = false;

  return () => {
    if (disposed) return;
    disposed = true;
    removeEventListener();
    reconciler.destroy();
  };
}
