import type { RuntimeConfig } from '../config/runtimeConfig';
import { computeReconnectDelayMs, DEFAULT_MAX_RECONNECT_DELAY_MS } from './backoff';
import {
  buildProjectRoutingKey,
  parseIncomingFrame,
  TAIGA_EVENT_ENTITIES,
  type TaigaChangeEvent,
  type TaigaEventEntity,
  type TaigaOutgoingFrame,
} from './protocol';
import { getOrCreateSessionId } from './sessionId';

/**
 * Finite state machine lifecycle states for `TaigaEventsClient`.
 */
export type TaigaEventsState =
  | 'IDLE'
  | 'CONNECTING'
  | 'AUTHENTICATING'
  | 'OPEN'
  | 'RECONNECTING'
  | 'CLOSED';

/**
 * Minimal standard WebSocket contract enabling deterministic Mock WebSocket testing.
 */
export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export const WS_READY_STATE_OPEN = 1;
const HEARTBEAT_TIMEOUT_CLOSE_CODE = 4000;

export type TaigaEventsRuntimeConfig = Pick<
  RuntimeConfig,
  | 'eventsUrl'
  | 'eventsMaxMissedHeartbeats'
  | 'eventsHeartbeatIntervalTime'
  | 'eventsReconnectTryInterval'
>;

export interface TaigaEventsClientOptions {
  config: TaigaEventsRuntimeConfig;
  getAuthToken: () => string | null | undefined;
  sessionId?: string;
  webSocketFactory?: (url: string) => WebSocketLike;
  maxReconnectDelayMs?: number;
  minJitterFactor?: number;
  reconnectJitterRng?: () => number;
  /**
   * When `false` (default), transitions `AUTHENTICATING -> OPEN` immediately
   * after sending `{ cmd: "auth" }` to match standard `taiga-events` brokers
   * that do not emit an explicit auth acknowledgment frame.
   * When `true`, waits for an incoming `{ cmd: "auth" | "auth_ok" }` frame.
   */
  requireAuthAck?: boolean;
  onEvent?: (event: TaigaChangeEvent) => void;
  onStateChange?: (state: TaigaEventsState, prevState: TaigaEventsState) => void;
  onProtocolError?: (error: unknown) => void;
}

export type TaigaEventListener = (event: TaigaChangeEvent) => void;
export type TaigaStateListener = (state: TaigaEventsState, prevState: TaigaEventsState) => void;

/**
 * Framework-agnostic `taiga-events` WebSocket finite state machine.
 *
 * Responsibilities (ADR-0001 §3):
 * - Quietly disables itself when `config.eventsUrl` is `null` or empty.
 * - Sends `{ cmd: "auth", data: { token, sessionId } }` using the tab-scoped `sessionId`.
 * - Drives `ping`/`pong` heartbeat and disconnect thresholds strictly from `conf.json`.
 * - Reconnects with bounded exponential backoff + jitter and restores active subscriptions.
 * - Reference-counts subscriptions (`Map<routing_key, refCount>`), sending `subscribe`
 *   only on `0 -> 1` and `unsubscribe` only on `1 -> 0`.
 */
export class TaigaEventsClient {
  private readonly config: TaigaEventsRuntimeConfig;
  private readonly getAuthToken: () => string | null | undefined;
  private readonly webSocketFactory: (url: string) => WebSocketLike;
  private readonly maxReconnectDelayMs: number;
  private readonly minJitterFactor?: number;
  private readonly reconnectJitterRng?: () => number;
  private readonly requireAuthAck: boolean;
  private readonly onProtocolError?: (error: unknown) => void;

  readonly sessionId: string;

  private state: TaigaEventsState = 'IDLE';
  private socket: WebSocketLike | null = null;
  private socketGeneration = 0;

  private readonly subscriptions = new Map<string, number>();
  private readonly eventListeners = new Set<TaigaEventListener>();
  private readonly stateListeners = new Set<TaigaStateListener>();

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private awaitingPong = false;
  private missedHeartbeats = 0;
  private reconnectAttempt = 0;

  constructor(options: TaigaEventsClientOptions) {
    this.config = options.config;
    this.getAuthToken = options.getAuthToken;
    this.sessionId = options.sessionId ?? getOrCreateSessionId();
    this.webSocketFactory =
      options.webSocketFactory ?? ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS;
    this.minJitterFactor = options.minJitterFactor;
    this.reconnectJitterRng = options.reconnectJitterRng;
    this.requireAuthAck = options.requireAuthAck ?? false;
    this.onProtocolError = options.onProtocolError;

    if (options.onEvent) {
      this.eventListeners.add(options.onEvent);
    }
    if (options.onStateChange) {
      this.stateListeners.add(options.onStateChange);
    }
  }

  get isEnabled(): boolean {
    return typeof this.config.eventsUrl === 'string' && this.config.eventsUrl.trim().length > 0;
  }

  getState(): TaigaEventsState {
    return this.state;
  }

  getMissedHeartbeats(): number {
    return this.missedHeartbeats;
  }

  getReconnectAttempt(): number {
    return this.reconnectAttempt;
  }

  getRefCount(routingKey: string): number {
    return this.subscriptions.get(routingKey) ?? 0;
  }

  getActiveSubscriptionKeys(): string[] {
    return Array.from(this.subscriptions.keys());
  }

  addEventListener(listener: TaigaEventListener): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  addStateListener(listener: TaigaStateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  /**
   * Opens the WebSocket connection. Quietly no-ops when `eventsUrl` is `null`
   * or when no auth token is currently available.
   */
  connect(): void {
    if (!this.isEnabled) {
      return;
    }

    if (
      this.state === 'CONNECTING' ||
      this.state === 'AUTHENTICATING' ||
      this.state === 'OPEN'
    ) {
      return;
    }

    const token = this.getAuthToken();
    if (!token) {
      return;
    }

    this.clearReconnectTimer();
    this.openSocket();
  }

  /**
   * Intentionally closes the connection and cancels all timers without reconnecting.
   */
  disconnect(code = 1000, reason = 'client_disconnect'): void {
    this.clearHeartbeatTimer();
    this.clearReconnectTimer();
    this.awaitingPong = false;
    this.missedHeartbeats = 0;
    this.reconnectAttempt = 0;

    const prevSocket = this.socket;
    this.socket = null;
    this.socketGeneration += 1;

    this.transitionTo('CLOSED');

    if (prevSocket) {
      try {
        prevSocket.onopen = null;
        prevSocket.onmessage = null;
        prevSocket.onerror = null;
        prevSocket.onclose = null;
        prevSocket.close(code, reason);
      } catch {
        // Ignore teardown errors from already-closed sockets
      }
    }
  }

  /**
   * Sends a refreshed JWT over an already open or authenticating connection.
   */
  refreshAuth(): void {
    if (this.state !== 'OPEN' && this.state !== 'AUTHENTICATING') {
      return;
    }
    const token = this.getAuthToken();
    if (!token) {
      return;
    }
    this.sendFrame({
      cmd: 'auth',
      data: {
        token,
        sessionId: this.sessionId,
      },
    });
  }

  /**
   * Reference-counted subscription. Emits `{ cmd: "subscribe", routing_key }`
   * only on the `0 -> 1` transition. Returns an idempotent disposer that
   * decrements the reference count once.
   */
  subscribe(routingKey: string): () => void {
    const prevCount = this.subscriptions.get(routingKey) ?? 0;
    const nextCount = prevCount + 1;
    this.subscriptions.set(routingKey, nextCount);

    if (prevCount === 0 && this.state === 'OPEN') {
      this.sendFrame({
        cmd: 'subscribe',
        routing_key: routingKey,
      });
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.unsubscribe(routingKey);
    };
  }

  /**
   * Decrements the reference count for `routingKey`. Emits
   * `{ cmd: "unsubscribe", routing_key }` only on the `1 -> 0` transition.
   */
  unsubscribe(routingKey: string): void {
    const prevCount = this.subscriptions.get(routingKey);
    if (prevCount === undefined || prevCount <= 0) {
      return;
    }

    if (prevCount === 1) {
      this.subscriptions.delete(routingKey);
      if (this.state === 'OPEN') {
        this.sendFrame({
          cmd: 'unsubscribe',
          routing_key: routingKey,
        });
      }
      return;
    }

    this.subscriptions.set(routingKey, prevCount - 1);
  }

  /**
   * Subscribes to all standard entity channels for a project
   * (`userstories`, `tasks`, `epics`, `milestones` by default) and returns a
   * single idempotent disposer that cleanly releases every channel.
   */
  subscribeProject(
    projectId: number,
    entities: readonly TaigaEventEntity[] = TAIGA_EVENT_ENTITIES
  ): () => void {
    const disposers = entities.map((entity) =>
      this.subscribe(buildProjectRoutingKey(projectId, entity))
    );

    let released = false;
    return () => {
      if (released) return;
      released = true;
      for (const dispose of disposers) {
        dispose();
      }
    };
  }

  /**
   * Forces a clean unsubscribe of every active routing key, leaving zero leaks.
   */
  clearSubscriptions(): void {
    const keys = Array.from(this.subscriptions.keys());
    this.subscriptions.clear();
    if (this.state === 'OPEN') {
      for (const key of keys) {
        this.sendFrame({
          cmd: 'unsubscribe',
          routing_key: key,
        });
      }
    }
  }

  private openSocket(): void {
    const url = this.config.eventsUrl;
    if (!url || !url.trim()) {
      return;
    }

    const token = this.getAuthToken();
    if (!token) {
      this.transitionTo('IDLE');
      return;
    }

    this.clearHeartbeatTimer();
    this.awaitingPong = false;
    this.missedHeartbeats = 0;

    const generation = ++this.socketGeneration;
    this.transitionTo('CONNECTING');

    let ws: WebSocketLike;
    try {
      ws = this.webSocketFactory(url);
    } catch (error) {
      this.onProtocolError?.(error);
      this.scheduleReconnect();
      return;
    }

    this.socket = ws;

    ws.onopen = () => {
      if (generation !== this.socketGeneration) return;
      this.handleOpen();
    };

    ws.onmessage = (event) => {
      if (generation !== this.socketGeneration) return;
      this.handleMessage(event.data);
    };

    ws.onerror = (error) => {
      if (generation !== this.socketGeneration) return;
      this.onProtocolError?.(error);
    };

    ws.onclose = () => {
      if (generation !== this.socketGeneration) return;
      this.handleUnexpectedClose();
    };
  }

  private handleOpen(): void {
    const token = this.getAuthToken();
    if (!token) {
      this.disconnect(1000, 'missing_auth_token');
      return;
    }

    this.transitionTo('AUTHENTICATING');
    const sent = this.sendFrame({
      cmd: 'auth',
      data: {
        token,
        sessionId: this.sessionId,
      },
    });

    if (sent && !this.requireAuthAck) {
      this.completeAuthentication();
    }
  }

  private completeAuthentication(): void {
    if (this.state !== 'AUTHENTICATING') {
      return;
    }

    this.reconnectAttempt = 0;
    this.missedHeartbeats = 0;
    this.awaitingPong = false;

    const subscriptionSnapshot = Array.from(this.subscriptions.entries());
    this.transitionTo('OPEN');

    // Guard against re-entrant disconnect() triggered inside onStateChange listeners
    if (this.getState() !== 'OPEN') {
      return;
    }

    // Re-subscribe all routing keys active prior to entering OPEN
    for (const [routingKey, refCount] of subscriptionSnapshot) {
      if (refCount > 0 && (this.subscriptions.get(routingKey) ?? 0) > 0) {
        this.sendFrame({
          cmd: 'subscribe',
          routing_key: routingKey,
        });
      }
    }

    this.startHeartbeatTimer();
  }

  private handleMessage(rawData: unknown): void {
    let parsed;
    try {
      parsed = parseIncomingFrame(rawData);
    } catch (error) {
      this.onProtocolError?.(error);
      return;
    }

    switch (parsed.kind) {
      case 'pong':
        this.awaitingPong = false;
        this.missedHeartbeats = 0;
        return;

      case 'auth_ack':
        if (this.state === 'AUTHENTICATING') {
          if (parsed.ok) {
            this.completeAuthentication();
          } else {
            this.onProtocolError?.(new Error(parsed.reason ?? 'WebSocket auth rejected'));
            this.disconnect(4001, 'auth_rejected');
          }
        }
        return;

      case 'event':
        for (const listener of this.eventListeners) {
          listener(parsed.event);
        }
        return;

      case 'ignored':
        return;
    }
  }

  private startHeartbeatTimer(): void {
    this.clearHeartbeatTimer();
    const intervalMs = this.config.eventsHeartbeatIntervalTime;
    if (intervalMs <= 0) {
      return;
    }

    this.heartbeatTimer = setInterval(() => {
      this.handleHeartbeatTick();
    }, intervalMs);
  }

  private handleHeartbeatTick(): void {
    if (this.state !== 'OPEN') {
      this.clearHeartbeatTimer();
      return;
    }

    if (this.awaitingPong) {
      this.missedHeartbeats += 1;
      if (this.missedHeartbeats >= this.config.eventsMaxMissedHeartbeats) {
        this.forceReconnectForHeartbeatTimeout();
        return;
      }
    }

    this.awaitingPong = true;
    this.sendFrame({ cmd: 'ping' });
  }

  private forceReconnectForHeartbeatTimeout(): void {
    this.clearHeartbeatTimer();
    this.awaitingPong = false;

    const deadSocket = this.socket;
    this.socket = null;
    this.socketGeneration += 1;

    if (deadSocket) {
      try {
        deadSocket.onopen = null;
        deadSocket.onmessage = null;
        deadSocket.onerror = null;
        deadSocket.onclose = null;
        deadSocket.close(HEARTBEAT_TIMEOUT_CLOSE_CODE, 'heartbeat_timeout');
      } catch {
        // Socket may already be closing/closed
      }
    }

    this.scheduleReconnect();
  }

  private handleUnexpectedClose(): void {
    this.clearHeartbeatTimer();
    this.awaitingPong = false;
    this.socket = null;
    this.socketGeneration += 1;

    if (this.state === 'CLOSED' || this.state === 'IDLE') {
      return;
    }

    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.state === 'CLOSED' || !this.isEnabled) {
      return;
    }

    this.clearReconnectTimer();
    this.transitionTo('RECONNECTING');

    const delayMs = computeReconnectDelayMs(
      this.reconnectAttempt,
      this.config.eventsReconnectTryInterval,
      {
        maxDelayMs: this.maxReconnectDelayMs,
        minJitterFactor: this.minJitterFactor,
        rng: this.reconnectJitterRng,
      }
    );
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.state === 'RECONNECTING') {
        this.openSocket();
      }
    }, delayMs);
  }

  private sendFrame(frame: TaigaOutgoingFrame): boolean {
    if (!this.socket || this.socket.readyState !== WS_READY_STATE_OPEN) {
      return false;
    }

    try {
      this.socket.send(JSON.stringify(frame));
      return true;
    } catch (error) {
      this.onProtocolError?.(error);
      return false;
    }
  }

  private transitionTo(nextState: TaigaEventsState): void {
    if (this.state === nextState) {
      return;
    }
    const prevState = this.state;
    this.state = nextState;
    for (const listener of this.stateListeners) {
      listener(nextState, prevState);
    }
  }

  private clearHeartbeatTimer(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
