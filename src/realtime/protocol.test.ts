import { describe, expect, it } from 'vitest';
import { computeReconnectDelayMs } from './backoff';
import {
  buildProjectRoutingKey,
  parseIncomingFrame,
  parseProjectRoutingKey,
  TAIGA_EVENT_ENTITIES,
} from './protocol';

describe('protocol helpers', () => {
  it('builds and parses routing keys for all supported entities', () => {
    expect(TAIGA_EVENT_ENTITIES).toContain('issues');
    for (const entity of TAIGA_EVENT_ENTITIES) {
      const key = buildProjectRoutingKey(42, entity);
      expect(key).toBe(`changes.project.42.${entity}`);
      expect(parseProjectRoutingKey(key)).toEqual({ projectId: 42, entity });
    }
  });

  it('rejects non-positive or non-integer projectIds', () => {
    expect(() => buildProjectRoutingKey(0, 'userstories')).toThrow(RangeError);
    expect(() => buildProjectRoutingKey(-5, 'tasks')).toThrow(RangeError);
    expect(() => buildProjectRoutingKey(1.5, 'epics')).toThrow(RangeError);
  });

  it('returns null for unrecognized routing keys', () => {
    expect(parseProjectRoutingKey('changes.project.0.userstories')).toBeNull();
    expect(parseProjectRoutingKey('changes.project.3.unknown')).toBeNull();
    expect(parseProjectRoutingKey('notifications.user.7')).toBeNull();
  });

  it('parses pong, auth ack, and normalized entity change frames', () => {
    expect(parseIncomingFrame(JSON.stringify({ cmd: 'pong' }))).toEqual({ kind: 'pong' });
    expect(parseIncomingFrame(JSON.stringify({ cmd: 'pong', data: null }))).toEqual({
      kind: 'pong',
    });
    expect(parseIncomingFrame(JSON.stringify({ cmd: 'auth', ok: true }))).toEqual({
      kind: 'auth_ack',
      ok: true,
      reason: undefined,
    });
    expect(
      parseIncomingFrame(JSON.stringify({ cmd: 'auth', ok: false, error: 'expired' }))
    ).toEqual({
      kind: 'auth_ack',
      ok: false,
      reason: 'expired',
    });
    expect(parseIncomingFrame(JSON.stringify({ cmd: 'auth_ok' }))).toEqual({
      kind: 'auth_ack',
      ok: true,
      reason: undefined,
    });

    const eventFrame = parseIncomingFrame(
      JSON.stringify({
        routing_key: 'changes.project.3.userstories',
        data: {
          matches: 'userstories.userstory',
          pk: 101,
          version: 7,
          type: 'change',
          session_id: 'remote-tab-1',
        },
      })
    );
    expect(eventFrame).toEqual({
      kind: 'event',
      event: {
        routingKey: 'changes.project.3.userstories',
        projectId: 3,
        entity: 'userstories',
        sessionId: 'remote-tab-1',
        pk: 101,
        version: 7,
        eventType: 'change',
        matches: 'userstories.userstory',
        data: {
          matches: 'userstories.userstory',
          pk: 101,
          version: 7,
          type: 'change',
          session_id: 'remote-tab-1',
        },
      },
    });
  });

  it('falls back to top-level session_id and data.id when nested fields are absent', () => {
    const frame = parseIncomingFrame(
      JSON.stringify({
        routing_key: 'changes.project.9.tasks',
        session_id: 'outer-session',
        type: 'create',
        data: { id: 55, version: 2 },
      })
    );
    expect(frame.kind).toBe('event');
    if (frame.kind === 'event') {
      expect(frame.event.sessionId).toBe('outer-session');
      expect(frame.event.pk).toBe(55);
      expect(frame.event.version).toBe(2);
      expect(frame.event.eventType).toBe('create');
    }
  });

  it('returns ignored for valid non-event JSON objects and throws on malformed payloads', () => {
    expect(parseIncomingFrame(JSON.stringify({ hello: 'world' }))).toEqual({ kind: 'ignored' });
    expect(() => parseIncomingFrame('{invalid-json')).toThrow();
    expect(() => parseIncomingFrame(12345)).toThrow();
  });
});

describe('computeReconnectDelayMs', () => {
  it('applies bounded exponential backoff with jitter matching ADR-0001 §3', () => {
    // base = 10_000, max = 60_000, minJitterFactor = 0.5
    expect(computeReconnectDelayMs(0, 10_000, { rng: () => 0 })).toBe(5_000);
    expect(computeReconnectDelayMs(0, 10_000, { rng: () => 1 })).toBe(10_000);
    expect(computeReconnectDelayMs(1, 10_000, { rng: () => 1 })).toBe(20_000);
    expect(computeReconnectDelayMs(2, 10_000, { rng: () => 1 })).toBe(40_000);
    expect(computeReconnectDelayMs(3, 10_000, { rng: () => 1 })).toBe(60_000);
    expect(computeReconnectDelayMs(10, 10_000, { rng: () => 0 })).toBe(30_000);
    expect(computeReconnectDelayMs(10, 10_000, { rng: () => 1 })).toBe(60_000);
  });

  it('clamps negative attempts and out-of-range rng values safely', () => {
    expect(computeReconnectDelayMs(-2, 5_000, { rng: () => -1 })).toBe(2_500);
    expect(computeReconnectDelayMs(0, 5_000, { rng: () => 2 })).toBe(5_000);
  });
});
