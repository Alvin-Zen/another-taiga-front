import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TaigaEventsClient,
  WS_READY_STATE_OPEN,
  type TaigaEventsRuntimeConfig,
  type TaigaEventsState,
  type WebSocketLike,
} from './TaigaEventsClient';
import { buildProjectRoutingKey, TAIGA_EVENT_ENTITIES } from './protocol';

class MockWebSocket implements WebSocketLike {
  readonly url: string;
  readyState = 0; // CONNECTING
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;

  readonly sentFrames: unknown[] = [];
  readonly closeCalls: Array<{ code?: number; reason?: string }> = [];

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    this.sentFrames.push(JSON.parse(data));
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3; // CLOSED
    this.closeCalls.push({ code, reason });
  }

  simulateOpen(): void {
    this.readyState = WS_READY_STATE_OPEN;
    this.onopen?.({});
  }

  simulateMessage(payload: unknown): void {
    this.onmessage?.({
      data: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
  }

  simulateClose(code = 1006, reason = 'abnormal_close'): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  simulateError(error: unknown = new Error('socket_error')): void {
    this.onerror?.(error);
  }
}

const BASE_CONFIG: TaigaEventsRuntimeConfig = {
  eventsUrl: 'wss://taiga.example.com/events',
  eventsMaxMissedHeartbeats: 3,
  eventsHeartbeatIntervalTime: 1_000,
  eventsReconnectTryInterval: 2_000,
};

describe('TaigaEventsClient', () => {
  let sockets: MockWebSocket[];

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function createClient(
    overrides: Partial<ConstructorParameters<typeof TaigaEventsClient>[0]> = {}
  ) {
    const states: TaigaEventsState[] = [];
    const client = new TaigaEventsClient({
      config: BASE_CONFIG,
      getAuthToken: () => 'jwt-token-1',
      sessionId: 'tab-session-abc',
      webSocketFactory: (url) => {
        const ws = new MockWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      reconnectJitterRng: () => 1,
      onStateChange: (next) => states.push(next),
      ...overrides,
    });
    return { client, states };
  }

  it('quietly disables itself without throwing when eventsUrl is null', () => {
    const { client, states } = createClient({
      config: { ...BASE_CONFIG, eventsUrl: null },
    });

    expect(client.isEnabled).toBe(false);
    expect(() => client.connect()).not.toThrow();
    const dispose = client.subscribeProject(3);
    expect(sockets).toHaveLength(0);
    expect(client.getState()).toBe('IDLE');
    expect(states).toEqual([]);
    expect(() => dispose()).not.toThrow();
    expect(client.getActiveSubscriptionKeys()).toEqual([]);
  });

  it('transitions IDLE -> CONNECTING -> AUTHENTICATING -> OPEN -> RECONNECTING -> CLOSED', () => {
    const { client, states } = createClient();

    client.connect();
    expect(states).toEqual(['CONNECTING']);
    expect(sockets).toHaveLength(1);

    sockets[0].simulateOpen();
    expect(states).toEqual(['CONNECTING', 'AUTHENTICATING', 'OPEN']);
    expect(sockets[0].sentFrames[0]).toEqual({
      cmd: 'auth',
      data: {
        token: 'jwt-token-1',
        sessionId: 'tab-session-abc',
      },
    });

    sockets[0].simulateClose();
    expect(states).toEqual(['CONNECTING', 'AUTHENTICATING', 'OPEN', 'RECONNECTING']);

    client.disconnect();
    expect(states).toEqual([
      'CONNECTING',
      'AUTHENTICATING',
      'OPEN',
      'RECONNECTING',
      'CLOSED',
    ]);
  });

  it('waits for explicit auth ack when requireAuthAck is enabled', () => {
    const { client, states } = createClient({ requireAuthAck: true });
    client.subscribe('changes.project.3.userstories');
    client.connect();
    sockets[0].simulateOpen();

    expect(client.getState()).toBe('AUTHENTICATING');
    expect(sockets[0].sentFrames).toEqual([
      {
        cmd: 'auth',
        data: { token: 'jwt-token-1', sessionId: 'tab-session-abc' },
      },
    ]);

    sockets[0].simulateMessage({ cmd: 'auth', ok: true });
    expect(client.getState()).toBe('OPEN');
    expect(states).toEqual(['CONNECTING', 'AUTHENTICATING', 'OPEN']);
    expect(sockets[0].sentFrames[1]).toEqual({
      cmd: 'subscribe',
      routing_key: 'changes.project.3.userstories',
    });
  });

  it('disconnects cleanly when auth ack returns ok: false', () => {
    const onProtocolError = vi.fn();
    const { client } = createClient({
      requireAuthAck: true,
      onProtocolError,
    });
    client.connect();
    sockets[0].simulateOpen();
    sockets[0].simulateMessage({ cmd: 'auth', ok: false, error: 'invalid_token' });

    expect(onProtocolError).toHaveBeenCalledTimes(1);
    expect(client.getState()).toBe('CLOSED');
    expect(sockets[0].closeCalls[0]).toEqual({ code: 4001, reason: 'auth_rejected' });
  });

  it('resets missed heartbeats on pong and reconnects with resubscription after timeout', () => {
    const { client } = createClient();
    const keyUs = buildProjectRoutingKey(3, 'userstories');
    const keyTasks = buildProjectRoutingKey(3, 'tasks');
    client.subscribe(keyUs);
    client.subscribe(keyTasks);

    client.connect();
    const firstSocket = sockets[0];
    firstSocket.simulateOpen();

    // Tick 1: sends ping #1
    vi.advanceTimersByTime(1_000);
    expect(firstSocket.sentFrames.filter((f) => (f as { cmd: string }).cmd === 'ping')).toHaveLength(1);
    // Receive pong -> resets missed heartbeats
    firstSocket.simulateMessage({ cmd: 'pong' });
    expect(client.getMissedHeartbeats()).toBe(0);

    // Tick 2: sends ping #2 (no pong afterwards)
    vi.advanceTimersByTime(1_000);
    expect(client.getMissedHeartbeats()).toBe(0);

    // Tick 3: missed = 1, sends ping #3
    vi.advanceTimersByTime(1_000);
    expect(client.getMissedHeartbeats()).toBe(1);
    expect(client.getState()).toBe('OPEN');

    // Tick 4: missed = 2, sends ping #4
    vi.advanceTimersByTime(1_000);
    expect(client.getMissedHeartbeats()).toBe(2);
    expect(client.getState()).toBe('OPEN');

    // Tick 5: missed = 3 === eventsMaxMissedHeartbeats -> force-close & RECONNECTING
    vi.advanceTimersByTime(1_000);
    expect(client.getState()).toBe('RECONNECTING');
    expect(firstSocket.closeCalls[0]).toEqual({ code: 4000, reason: 'heartbeat_timeout' });

    // Reconnect delay with rng = 1 at attempt 0 is eventsReconnectTryInterval (2_000 ms)
    vi.advanceTimersByTime(1_999);
    expect(sockets).toHaveLength(1);

    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    const secondSocket = sockets[1];
    secondSocket.simulateOpen();

    expect(client.getState()).toBe('OPEN');
    expect(client.getReconnectAttempt()).toBe(0);
    expect(secondSocket.sentFrames).toEqual([
      {
        cmd: 'auth',
        data: { token: 'jwt-token-1', sessionId: 'tab-session-abc' },
      },
      { cmd: 'subscribe', routing_key: keyUs },
      { cmd: 'subscribe', routing_key: keyTasks },
    ]);
  });

  it('applies bounded exponential backoff across repeated failed reconnects', () => {
    const { client } = createClient({
      config: {
        ...BASE_CONFIG,
        eventsReconnectTryInterval: 10_000,
      },
      maxReconnectDelayMs: 60_000,
      reconnectJitterRng: () => 1,
    });

    client.connect();
    sockets[0].simulateClose(); // attempt 0 -> 10_000 ms

    vi.advanceTimersByTime(10_000);
    expect(sockets).toHaveLength(2);
    sockets[1].simulateClose(); // attempt 1 -> 20_000 ms

    vi.advanceTimersByTime(19_999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
    sockets[2].simulateClose(); // attempt 2 -> 40_000 ms

    vi.advanceTimersByTime(40_000);
    expect(sockets).toHaveLength(4);
    sockets[3].simulateClose(); // attempt 3 -> capped at 60_000 ms

    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(5);
  });

  it('reference-counts subscriptions (0->1 subscribe, 1->0 unsubscribe) with zero leak', () => {
    const { client } = createClient();
    client.connect();
    const ws = sockets[0];
    ws.simulateOpen();
    ws.sentFrames.length = 0;

    const key = buildProjectRoutingKey(7, 'userstories');

    const disposeA = client.subscribe(key);
    expect(client.getRefCount(key)).toBe(1);
    expect(ws.sentFrames).toEqual([{ cmd: 'subscribe', routing_key: key }]);

    const disposeB = client.subscribe(key);
    expect(client.getRefCount(key)).toBe(2);
    expect(ws.sentFrames).toHaveLength(1); // No duplicate subscribe

    disposeA();
    disposeA(); // Idempotent double-dispose must NOT decrement again
    expect(client.getRefCount(key)).toBe(1);
    expect(ws.sentFrames).toHaveLength(1); // Still held by consumer B

    disposeB();
    expect(client.getRefCount(key)).toBe(0);
    expect(client.getActiveSubscriptionKeys()).toEqual([]);
    expect(ws.sentFrames).toEqual([
      { cmd: 'subscribe', routing_key: key },
      { cmd: 'unsubscribe', routing_key: key },
    ]);
  });

  it('subscribes all 4 entities per project and leaves zero leaks when switching projects', () => {
    const { client } = createClient();
    client.connect();
    const ws = sockets[0];
    ws.simulateOpen();
    ws.sentFrames.length = 0;

    const leaveProject1 = client.subscribeProject(1);
    expect(client.getActiveSubscriptionKeys()).toEqual(
      TAIGA_EVENT_ENTITIES.map((entity) => buildProjectRoutingKey(1, entity))
    );

    // Switch to project 2
    leaveProject1();
    const leaveProject2 = client.subscribeProject(2);

    expect(client.getActiveSubscriptionKeys()).toEqual(
      TAIGA_EVENT_ENTITIES.map((entity) => buildProjectRoutingKey(2, entity))
    );

    const unsubFrames = ws.sentFrames.filter(
      (f) => (f as { cmd: string }).cmd === 'unsubscribe'
    ) as Array<{ cmd: string; routing_key: string }>;
    expect(unsubFrames.map((f) => f.routing_key)).toEqual(
      TAIGA_EVENT_ENTITIES.map((entity) => buildProjectRoutingKey(1, entity))
    );

    leaveProject2();
    expect(client.getActiveSubscriptionKeys()).toEqual([]);
  });

  it('handles malformed frames without crashing and forwards normalized events', () => {
    const onProtocolError = vi.fn();
    const onEvent = vi.fn();
    const { client } = createClient({ onProtocolError, onEvent });

    client.connect();
    const ws = sockets[0];
    ws.simulateOpen();

    ws.simulateMessage('{not-json');
    expect(onProtocolError).toHaveBeenCalledTimes(1);
    expect(client.getState()).toBe('OPEN');

    ws.simulateMessage({
      routing_key: 'changes.project.3.milestones',
      data: { pk: 12, version: 4, type: 'change', session_id: 'other-tab' },
    });
    expect(onEvent).toHaveBeenCalledWith({
      routingKey: 'changes.project.3.milestones',
      projectId: 3,
      entity: 'milestones',
      sessionId: 'other-tab',
      pk: 12,
      version: 4,
      eventType: 'change',
      matches: null,
      data: { pk: 12, version: 4, type: 'change', session_id: 'other-tab' },
    });
  });

  it('refreshes auth token over an open socket and does not reconnect after disconnect()', () => {
    let token = 'jwt-v1';
    const { client } = createClient({ getAuthToken: () => token });
    client.connect();
    const ws = sockets[0];
    ws.simulateOpen();

    token = 'jwt-v2';
    client.refreshAuth();
    expect(ws.sentFrames.at(-1)).toEqual({
      cmd: 'auth',
      data: { token: 'jwt-v2', sessionId: 'tab-session-abc' },
    });

    client.disconnect();
    vi.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(1);
    expect(client.getState()).toBe('CLOSED');
  });

  it('ignores events from stale sockets after heartbeat reconnect', () => {
    const onEvent = vi.fn();
    const { client } = createClient({ onEvent });
    client.connect();
    const oldSocket = sockets[0];
    oldSocket.simulateOpen();

    // Force heartbeat timeout reconnect
    vi.advanceTimersByTime(4_000);
    expect(client.getState()).toBe('RECONNECTING');

    // Stale message on replaced socket must be ignored
    oldSocket.simulateMessage({
      routing_key: 'changes.project.3.userstories',
      data: { pk: 1, version: 2, session_id: 'remote' },
    });
    oldSocket.simulateClose();
    expect(onEvent).not.toHaveBeenCalled();
  });

  it('guards against failed auth send and re-entrant state listeners during OPEN transition', () => {
    // Failed auth send must not enter OPEN
    const failClient = createClient().client;
    failClient.connect();
    const failSocket = sockets[0];
    vi.spyOn(failSocket, 'send').mockImplementation(() => {
      throw new Error('socket_broken');
    });
    failSocket.simulateOpen();
    expect(failClient.getState()).toBe('AUTHENTICATING');
    failClient.disconnect();

    // Re-entrant subscribe() inside onStateChange('OPEN') must not send duplicate subscribe
    const key1 = buildProjectRoutingKey(1, 'userstories');
    const key2 = buildProjectRoutingKey(2, 'tasks');
    const disposeKey2Ref: { current: (() => void) | null } = { current: null };
    const clientRef: { current: TaigaEventsClient | null } = { current: null };
    const { client: reentrantClient } = createClient({
      onStateChange: (state) => {
        if (state === 'OPEN') {
          disposeKey2Ref.current = clientRef.current?.subscribe(key2) ?? null;
        }
      },
    });
    clientRef.current = reentrantClient;
    reentrantClient.subscribe(key1);
    reentrantClient.connect();
    const okSocket = sockets[1];
    okSocket.simulateOpen();

    const subKeys = okSocket.sentFrames
      .filter((f): f is { cmd: 'subscribe'; routing_key: string } => {
        return typeof f === 'object' && f !== null && (f as { cmd?: string }).cmd === 'subscribe';
      })
      .map((f) => f.routing_key);
    expect(subKeys).toEqual([key2, key1]);

    disposeKey2Ref.current?.();
    reentrantClient.disconnect();

    // Re-entrant disconnect() inside onStateChange('OPEN') must not leave heartbeat timer running
    const dcClientRef: { current: TaigaEventsClient | null } = { current: null };
    const { client: dcClient } = createClient({
      onStateChange: (state) => {
        if (state === 'OPEN') {
          dcClientRef.current?.disconnect();
        }
      },
    });
    dcClientRef.current = dcClient;
    dcClient.connect();
    const dcSocket = sockets[2];
    dcSocket.simulateOpen();
    expect(dcClient.getState()).toBe('CLOSED');
    const sentBeforeAdvance = dcSocket.sentFrames.length;
    vi.advanceTimersByTime(10_000);
    expect(dcSocket.sentFrames.length).toBe(sentBeforeAdvance);
  });
});
