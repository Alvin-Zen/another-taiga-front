import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bindRealtimeCacheReconciler,
  RealtimeCacheReconciler,
} from './cacheReconciler';
import type { TaigaChangeEvent } from './protocol';
import { TaigaEventsClient, WS_READY_STATE_OPEN, type WebSocketLike } from './TaigaEventsClient';

function makeEvent(overrides: Partial<TaigaChangeEvent> = {}): TaigaChangeEvent {
  return {
    routingKey: 'changes.project.3.userstories',
    projectId: 3,
    entity: 'userstories',
    sessionId: 'remote-tab-99',
    pk: 42,
    version: 5,
    eventType: 'change',
    matches: 'userstories.userstory',
    data: {},
    ...overrides,
  };
}

class SimpleMockSocket implements WebSocketLike {
  readyState = 0;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  send(): void {}
  close(): void {
    this.readyState = 3;
  }
  open(): void {
    this.readyState = WS_READY_STATE_OPEN;
    this.onopen?.({});
  }
  emit(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('RealtimeCacheReconciler', () => {
  const localSessionId = 'local-tab-123';
  const reconcilers: RealtimeCacheReconciler[] = [];

  afterEach(() => {
    while (reconcilers.length > 0) {
      reconcilers.pop()?.destroy();
    }
    vi.restoreAllMocks();
  });

  function setup(
    options: Partial<ConstructorParameters<typeof RealtimeCacheReconciler>[0]> = {}
  ) {
    const queryClient = options.queryClient ?? new QueryClient();
    const dragTarget = options.dragTarget ?? new EventTarget();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const reconciler = new RealtimeCacheReconciler({
      queryClient,
      localSessionId,
      dragTarget,
      ...options,
    });
    reconcilers.push(reconciler);
    return { queryClient, dragTarget, invalidateSpy, reconciler };
  }

  it('drops self-echo events matching localSessionId without invalidating', () => {
    const onEventDropped = vi.fn();
    const { invalidateSpy, reconciler } = setup({ onEventDropped });

    const echo = makeEvent({ sessionId: localSessionId });
    const result = reconciler.handleEvent(echo);

    expect(result).toEqual({ action: 'dropped', reason: 'self_echo' });
    expect(onEventDropped).toHaveBeenCalledWith('self_echo', echo);
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('drops stale and duplicate frames where eventVersion <= cachedVersion', () => {
    const onEventDropped = vi.fn();
    const { queryClient, invalidateSpy, reconciler } = setup({ onEventDropped });

    // Seed list cache at version 5 and detail cache at version 6
    queryClient.setQueryData(
      ['projects', 3, 'userstories'],
      [{ id: 42, version: 5 }, { id: 43, version: 1 }]
    );
    queryClient.setQueryData(['projects', 3, 'userstories', 42], { id: 42, version: 6 });

    expect(reconciler.handleEvent(makeEvent({ version: 5 }))).toEqual({
      action: 'dropped',
      reason: 'stale_version',
    });
    expect(reconciler.handleEvent(makeEvent({ version: 6 }))).toEqual({
      action: 'dropped',
      reason: 'stale_version',
    });
    expect(invalidateSpy).not.toHaveBeenCalled();

    // Newer version (7 > 6) passes through and invalidates both list & detail keys
    const accepted = reconciler.handleEvent(makeEvent({ version: 7 }));
    expect(accepted.action).toBe('invalidated');
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(invalidateSpy).toHaveBeenNthCalledWith(1, {
      queryKey: ['projects', 3, 'userstories'],
    });
    expect(invalidateSpy).toHaveBeenNthCalledWith(2, {
      queryKey: ['projects', 3, 'userstories', 42],
    });
  });

  it('allows delete events carrying the final pre-delete version past the high-water mark', () => {
    const { queryClient, invalidateSpy, reconciler } = setup();

    queryClient.setQueryData(['projects', 3, 'userstories', 42], { id: 42, version: 5 });

    const res = reconciler.handleEvent(makeEvent({ eventType: 'delete', version: 5 }));
    expect(res.action).toBe('invalidated');
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
  });

  it('reads cached high-water mark from paginated envelopes and infinite pages', () => {
    const { queryClient, invalidateSpy, reconciler } = setup();

    queryClient.setQueryData(['projects', 3, 'userstories'], {
      items: [{ id: 42, version: 4 }],
      meta: { paginated: true },
    });
    expect(reconciler.handleEvent(makeEvent({ version: 4 }))).toEqual({
      action: 'dropped',
      reason: 'stale_version',
    });

    queryClient.setQueryData(['projects', 3, 'userstories'], {
      pages: [{ items: [{ id: 42, version: 9 }] }],
      pageParams: [1],
    });
    expect(reconciler.handleEvent(makeEvent({ version: 8 }))).toEqual({
      action: 'dropped',
      reason: 'stale_version',
    });
    expect(invalidateSpy).not.toHaveBeenCalled();

    expect(reconciler.handleEvent(makeEvent({ version: 10 })).action).toBe('invalidated');
    expect(invalidateSpy).toHaveBeenCalled();
  });

  it('defers and deduplicates invalidations during native dragstart..dragend', () => {
    const onFlushed = vi.fn();
    const { dragTarget, invalidateSpy, reconciler } = setup({ onFlushed });

    dragTarget.dispatchEvent(new Event('dragstart'));
    expect(reconciler.isDragging()).toBe(true);

    // Three remote events touching overlapping keys while dragging
    expect(reconciler.handleEvent(makeEvent({ pk: 42, version: 5 })).action).toBe('deferred');
    expect(reconciler.handleEvent(makeEvent({ pk: 42, version: 6 })).action).toBe('deferred');
    expect(reconciler.handleEvent(makeEvent({ pk: 43, version: 2 })).action).toBe('deferred');

    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(reconciler.getPendingInvalidationKeys()).toEqual([
      ['projects', 3, 'userstories'],
      ['projects', 3, 'userstories', 42],
      ['projects', 3, 'userstories', 43],
    ]);

    // Drop settles -> single batched flush of deduplicated keys
    dragTarget.dispatchEvent(new Event('dragend'));
    expect(reconciler.isDragging()).toBe(false);
    expect(reconciler.getPendingInvalidationKeys()).toEqual([]);
    expect(invalidateSpy).toHaveBeenCalledTimes(3);
    expect(onFlushed).toHaveBeenCalledTimes(1);
    expect(onFlushed).toHaveBeenCalledWith([
      ['projects', 3, 'userstories'],
      ['projects', 3, 'userstories', 42],
      ['projects', 3, 'userstories', 43],
    ]);
  });

  it('defers remote invalidations while a mutation is in flight and flushes after settlement', async () => {
    const onFlushed = vi.fn();
    const { queryClient, invalidateSpy, reconciler } = setup({ onFlushed });

    let resolveMutation!: () => void;
    const deferred = new Promise<void>((resolve) => {
      resolveMutation = resolve;
    });
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => deferred,
    });

    const mutationPromise = mutation.execute(undefined);
    expect(queryClient.isMutating()).toBe(1);

    const res = reconciler.handleEvent(makeEvent({ pk: 77, version: 3 }));
    expect(res.action).toBe('deferred');
    expect(invalidateSpy).not.toHaveBeenCalled();

    resolveMutation();
    await mutationPromise;

    expect(queryClient.isMutating()).toBe(0);
    expect(onFlushed).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(reconciler.getPendingInvalidationKeys()).toEqual([]);
  });

  it('holds buffered keys until both dragend and in-flight mutation settle', async () => {
    const onFlushed = vi.fn();
    const { queryClient, dragTarget, invalidateSpy, reconciler } = setup({ onFlushed });

    dragTarget.dispatchEvent(new Event('dragstart'));

    let rejectMutation!: (reason: Error) => void;
    const deferred = new Promise<void>((_resolve, reject) => {
      rejectMutation = reject;
    });
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => deferred,
    });

    const mutationPromise = mutation.execute(undefined).catch(() => {});

    reconciler.handleEvent(makeEvent({ pk: 10, version: 2 }));
    expect(invalidateSpy).not.toHaveBeenCalled();

    // Drag finishes while PATCH is still pending -> MUST remain buffered
    dragTarget.dispatchEvent(new Event('dragend'));
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(onFlushed).not.toHaveBeenCalled();

    // PATCH settles (error rollback path) -> NOW flush once
    rejectMutation(new Error('network_failure'));
    await mutationPromise;

    expect(onFlushed).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
  });

  it('ends native drag and flushes on drop even when dragend never bubbles', () => {
    const onFlushed = vi.fn();
    const { dragTarget, invalidateSpy, reconciler } = setup({ onFlushed });

    dragTarget.dispatchEvent(new Event('dragstart'));
    expect(reconciler.isDragging()).toBe(true);

    expect(reconciler.handleEvent(makeEvent({ pk: 42, version: 5 })).action).toBe('deferred');
    expect(invalidateSpy).not.toHaveBeenCalled();

    // Source node unmounted on cross-column move -> only bubbling `drop` arrives
    dragTarget.dispatchEvent(new Event('drop'));
    expect(reconciler.isDragging()).toBe(false);
    expect(reconciler.getPendingInvalidationKeys()).toEqual([]);
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(onFlushed).toHaveBeenCalledTimes(1);
  });

  it('keeps buffered keys deferred on drop while an optimistic mutation is still in flight', async () => {
    const onFlushed = vi.fn();
    const { queryClient, dragTarget, invalidateSpy, reconciler } = setup({ onFlushed });

    dragTarget.dispatchEvent(new Event('dragstart'));

    let resolveMutation!: () => void;
    const deferred = new Promise<void>((resolve) => {
      resolveMutation = resolve;
    });
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => deferred,
    });

    const mutationPromise = mutation.execute(undefined);
    reconciler.handleEvent(makeEvent({ pk: 21, version: 4 }));

    // Drop clears native drag flag, but in-flight mutation still holds flush
    dragTarget.dispatchEvent(new Event('drop'));
    expect(reconciler.isDragging()).toBe(false);
    expect(reconciler.isDeferred()).toBe(true);
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(onFlushed).not.toHaveBeenCalled();

    resolveMutation();
    await mutationPromise;

    expect(reconciler.isDeferred()).toBe(false);
    expect(onFlushed).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
  });

  it('recovers from a broken drag on pointerdown and flushes buffered invalidations', () => {
    const onFlushed = vi.fn();
    const { dragTarget, invalidateSpy, reconciler } = setup({ onFlushed });

    // pointerdown while not dragging is a no-op
    dragTarget.dispatchEvent(new Event('pointerdown'));
    expect(onFlushed).not.toHaveBeenCalled();

    dragTarget.dispatchEvent(new Event('dragstart'));
    expect(reconciler.isDragging()).toBe(true);

    expect(reconciler.handleEvent(makeEvent({ pk: 88, version: 3 })).action).toBe('deferred');
    expect(invalidateSpy).not.toHaveBeenCalled();

    // Neither dragend nor drop fired (e.g., virtualized source row unmounted)
    dragTarget.dispatchEvent(new Event('pointerdown'));
    expect(reconciler.isDragging()).toBe(false);
    expect(reconciler.getPendingInvalidationKeys()).toEqual([]);
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(onFlushed).toHaveBeenCalledTimes(1);
  });

  it('removes drop and pointerdown listeners on destroy()', () => {
    const { dragTarget, reconciler } = setup();
    const removeSpy = vi.spyOn(dragTarget, 'removeEventListener');

    reconciler.destroy();

    const removedTypes = removeSpy.mock.calls.map(([eventType]) => eventType);
    expect(removedTypes).toEqual(
      expect.arrayContaining(['dragstart', 'dragend', 'drop', 'pointerdown'])
    );
  });

  it('supports idempotent programmatic beginDrag() locks and binds cleanly to TaigaEventsClient', () => {
    const { queryClient, invalidateSpy, reconciler } = setup({ dragTarget: null });
    const socket = new SimpleMockSocket();

    const client = new TaigaEventsClient({
      config: {
        eventsUrl: 'wss://taiga.example.com/events',
        eventsMaxMissedHeartbeats: 3,
        eventsHeartbeatIntervalTime: 60_000,
        eventsReconnectTryInterval: 10_000,
      },
      getAuthToken: () => 'jwt',
      sessionId: localSessionId,
      webSocketFactory: () => socket,
    });

    const unbind = bindRealtimeCacheReconciler(client, reconciler);
    client.connect();
    socket.open();

    const releaseDrag = reconciler.beginDrag();

    // Self-echo dropped
    socket.emit({
      routing_key: 'changes.project.3.userstories',
      data: { pk: 1, version: 2, session_id: localSessionId },
    });
    // Remote event buffered
    socket.emit({
      routing_key: 'changes.project.3.userstories',
      data: { pk: 2, version: 3, session_id: 'remote-other' },
    });

    expect(invalidateSpy).not.toHaveBeenCalled();

    releaseDrag();
    releaseDrag(); // idempotent
    expect(invalidateSpy).toHaveBeenCalledTimes(2);

    unbind();
    // Post-unbind events must not trigger invalidations
    socket.emit({
      routing_key: 'changes.project.3.userstories',
      data: { pk: 3, version: 4, session_id: 'remote-other' },
    });
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(queryClient.isMutating()).toBe(0);
  });
});
