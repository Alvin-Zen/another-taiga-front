import { z } from 'zod';

/**
 * Core Taiga 6 entity routing segments supported by `taiga-events`.
 */
export const TAIGA_EVENT_ENTITIES = [
  'userstories',
  'tasks',
  'epics',
  'milestones',
  'issues',
] as const;

export type TaigaEventEntity = (typeof TAIGA_EVENT_ENTITIES)[number];

export interface ParsedProjectRoutingKey {
  projectId: number;
  entity: TaigaEventEntity;
}

const PROJECT_ROUTING_KEY_RE =
  /^changes\.project\.([1-9]\d*)\.(userstories|tasks|epics|milestones|issues)$/;

/**
 * Builds a `taiga-events` routing key of the form `changes.project.<id>.<entity>`.
 */
export function buildProjectRoutingKey(
  projectId: number,
  entity: TaigaEventEntity
): string {
  if (!Number.isInteger(projectId) || projectId <= 0) {
    throw new RangeError(`Invalid projectId "${projectId}": expected a positive integer`);
  }
  return `changes.project.${projectId}.${entity}`;
}

/**
 * Parses a project-scoped `taiga-events` routing key, returning `null` if it
 * does not match `changes.project.<positiveInt>.<supportedEntity>`.
 */
export function parseProjectRoutingKey(routingKey: string): ParsedProjectRoutingKey | null {
  const match = PROJECT_ROUTING_KEY_RE.exec(routingKey);
  if (!match) return null;

  const projectId = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(projectId)) return null;

  return {
    projectId,
    entity: match[2] as TaigaEventEntity,
  };
}

/**
 * Outgoing client command frames sent over the `taiga-events` WebSocket.
 */
export type TaigaOutgoingFrame =
  | {
      cmd: 'auth';
      data: {
        token: string;
        sessionId: string;
      };
    }
  | {
      cmd: 'ping';
    }
  | {
      cmd: 'subscribe';
      routing_key: string;
    }
  | {
      cmd: 'unsubscribe';
      routing_key: string;
    };

/**
 * Normalized entity change event emitted by `taiga-events`.
 */
export interface TaigaChangeEvent {
  routingKey: string;
  projectId: number | null;
  entity: string | null;
  sessionId: string | null;
  pk: number | string | null;
  version: number | null;
  eventType: string | null;
  matches: string | null;
  data: Record<string, unknown>;
}

/**
 * Discriminated union produced when parsing an incoming WebSocket JSON frame.
 */
export type ParsedIncomingFrame =
  | { kind: 'pong' }
  | { kind: 'auth_ack'; ok: boolean; reason?: string }
  | { kind: 'event'; event: TaigaChangeEvent }
  | { kind: 'ignored' };

const EventDataSchema = z
  .object({
    session_id: z.string().nullable().optional(),
    pk: z.union([z.number(), z.string()]).nullable().optional(),
    id: z.union([z.number(), z.string()]).nullable().optional(),
    version: z.number().finite().nullable().optional(),
    type: z.string().nullable().optional(),
    matches: z.string().nullable().optional(),
  })
  .passthrough();

const RawFrameSchema = z
  .object({
    cmd: z.string().optional(),
    ok: z.boolean().optional(),
    error: z.string().optional(),
    routing_key: z.string().min(1).optional(),
    session_id: z.string().nullable().optional(),
    type: z.string().nullable().optional(),
    data: EventDataSchema.nullable().optional(),
  })
  .passthrough();

/**
 * Safely parses and validates a raw WebSocket message payload into a typed
 * `ParsedIncomingFrame`. Throws only on malformed JSON or non-object schemas.
 */
export function parseIncomingFrame(rawMessage: unknown): ParsedIncomingFrame {
  if (typeof rawMessage !== 'string') {
    throw new Error('Expected WebSocket message payload to be a JSON string');
  }

  const json: unknown = JSON.parse(rawMessage);
  const frame = RawFrameSchema.parse(json);

  if (frame.cmd === 'pong') {
    return { kind: 'pong' };
  }

  if (frame.cmd === 'auth' || frame.cmd === 'auth_ok') {
    const ok = frame.cmd === 'auth_ok' ? frame.ok !== false : frame.ok !== false && !frame.error;
    return {
      kind: 'auth_ack',
      ok,
      reason: frame.error,
    };
  }

  if (typeof frame.routing_key === 'string') {
    const parsedKey = parseProjectRoutingKey(frame.routing_key);
    const dataRecord: Record<string, unknown> = frame.data ?? {};
    const sessionId =
      typeof frame.data?.session_id === 'string'
        ? frame.data.session_id
        : typeof frame.session_id === 'string'
          ? frame.session_id
          : null;
    const pk = frame.data?.pk ?? frame.data?.id ?? null;
    const version =
      typeof frame.data?.version === 'number' && Number.isFinite(frame.data.version)
        ? frame.data.version
        : null;
    const eventType =
      typeof frame.data?.type === 'string'
        ? frame.data.type
        : typeof frame.type === 'string'
          ? frame.type
          : null;
    const matches = typeof frame.data?.matches === 'string' ? frame.data.matches : null;

    return {
      kind: 'event',
      event: {
        routingKey: frame.routing_key,
        projectId: parsedKey?.projectId ?? null,
        entity: parsedKey?.entity ?? matches,
        sessionId,
        pk,
        version,
        eventType,
        matches,
        data: dataRecord,
      },
    };
  }

  return { kind: 'ignored' };
}
