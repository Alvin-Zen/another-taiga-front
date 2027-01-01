import { z } from 'zod';
import { computeThreeWayOccDiff } from './progress';
import type { Epic, EpicCreateInput, EpicOccConflictError, EpicPatch } from './types';

/**
 * Clean-room Zod schemas for public Taiga 6 Epics REST contracts:
 * - `/api/v1/epics`
 * - `/api/v1/epics/<id>`
 * - `/api/v1/epics/<id>/related_userstories`
 */
export const TaigaEpicDtoSchema = z.object({
  id: z.number().int(),
  ref: z.number().int(),
  subject: z.string(),
  description: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? ''),
  color: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? '#5b7cfa'),
  status: z.number().int(),
  assigned_to: z.number().int().nullable().default(null),
  project: z.number().int(),
  version: z.number().int().default(1),
  is_blocked: z.boolean().optional().default(false),
});

export type TaigaEpicDto = z.infer<typeof TaigaEpicDtoSchema>;

export const RelatedUserStoryLinkSchema = z.object({
  id: z.number().int().optional(),
  epic: z.number().int(),
  user_story: z.number().int(),
  order: z.number().int().optional(),
});

export type RelatedUserStoryLink = z.infer<typeof RelatedUserStoryLinkSchema>;

export function mapDtoToEpic(dto: TaigaEpicDto, relatedStoryIds: number[] = []): Epic {
  return {
    id: dto.id,
    ref: dto.ref,
    subject: dto.subject,
    description: dto.description,
    color: dto.color,
    status: dto.status,
    assignedTo: dto.assigned_to,
    project: dto.project,
    version: dto.version,
    isBlocked: dto.is_blocked,
    relatedStoryIds,
  };
}

export function buildCreateEpicPayload(input: EpicCreateInput): Record<string, unknown> {
  return {
    project: input.project,
    subject: input.subject,
    description: input.description,
    color: input.color,
    status: input.status,
    assigned_to: input.assignedTo,
  };
}

export function buildPatchEpicPayload(
  patch: EpicPatch,
  version: number
): Record<string, unknown> {
  const payload: Record<string, unknown> = { version };
  if (patch.subject !== undefined) payload.subject = patch.subject;
  if (patch.description !== undefined) payload.description = patch.description;
  if (patch.color !== undefined) payload.color = patch.color;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.assignedTo !== undefined) payload.assigned_to = patch.assignedTo;
  return payload;
}

export function buildRelatedUserStoriesPath(epicId: number, userStoryId?: number): string {
  const base = `/api/v1/epics/${encodeURIComponent(String(epicId))}/related_userstories`;
  if (userStoryId === undefined) return base;
  return `${base}/${encodeURIComponent(String(userStoryId))}`;
}

export function isTaigaOccHttpError(status: number, body: unknown): boolean {
  if (status === 409 || status === 412) return true;
  if (status === 400 && typeof body === 'object' && body !== null) {
    return Object.prototype.hasOwnProperty.call(body, 'version');
  }
  return false;
}

export interface EpicsHttpClientOptions {
  baseApiUrl: string;
  getAuthToken?: () => string | null;
  fetchImpl?: typeof fetch;
}

/**
 * Lightweight Fetch-based adapter for Taiga 6 Epics endpoints.
 * Keeps `src/features/epics` decoupled from app-level router/client wiring.
 */
export function createEpicsHttpClient(options: EpicsHttpClientOptions) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const root = options.baseApiUrl.replace(/\/$/, '').replace(/\/api\/v1$/, '');

  const buildHeaders = (): HeadersInit => {
    const token = options.getAuthToken?.();
    return token
      ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
      : { 'Content-Type': 'application/json' };
  };

  return {
    async listRelatedUserStories(epicId: number): Promise<RelatedUserStoryLink[]> {
      const res = await fetchImpl(`${root}${buildRelatedUserStoriesPath(epicId)}`, {
        method: 'GET',
        headers: buildHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Failed to load related stories (HTTP ${res.status})`);
      }
      return z.array(RelatedUserStoryLinkSchema).parse(await res.json());
    },

    async linkUserStory(epicId: number, userStoryId: number): Promise<RelatedUserStoryLink> {
      const res = await fetchImpl(`${root}${buildRelatedUserStoriesPath(epicId)}`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify({ epic: epicId, user_story: userStoryId }),
      });
      if (!res.ok) {
        throw new Error(`Failed to link story #${userStoryId} (HTTP ${res.status})`);
      }
      return RelatedUserStoryLinkSchema.parse(await res.json());
    },

    async unlinkUserStory(epicId: number, userStoryId: number): Promise<void> {
      const res = await fetchImpl(`${root}${buildRelatedUserStoriesPath(epicId, userStoryId)}`, {
        method: 'DELETE',
        headers: buildHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Failed to unlink story #${userStoryId} (HTTP ${res.status})`);
      }
    },

    async createEpic(input: EpicCreateInput): Promise<Epic> {
      const res = await fetchImpl(`${root}/api/v1/epics`, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify(buildCreateEpicPayload(input)),
      });
      if (!res.ok) {
        throw new Error(`Failed to create epic (HTTP ${res.status})`);
      }
      return mapDtoToEpic(TaigaEpicDtoSchema.parse(await res.json()));
    },

    async patchEpic(
      epicId: number,
      patch: EpicPatch,
      expectedVersion: number,
      baseSnapshot?: Epic
    ): Promise<Epic> {
      const res = await fetchImpl(`${root}/api/v1/epics/${epicId}`, {
        method: 'PATCH',
        headers: buildHeaders(),
        body: JSON.stringify(buildPatchEpicPayload(patch, expectedVersion)),
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        if (isTaigaOccHttpError(res.status, body)) {
          const latestRes = await fetchImpl(`${root}/api/v1/epics/${epicId}`, {
            method: 'GET',
            headers: buildHeaders(),
          });
          if (!latestRes.ok) {
            throw new Error(
              `Failed to reload epic #${epicId} after version conflict (HTTP ${latestRes.status})`
            );
          }
          const latestDto = TaigaEpicDtoSchema.parse(await latestRes.json());
          const latestServer = mapDtoToEpic(latestDto, baseSnapshot?.relatedStoryIds ?? []);
          const resolvedBase: Epic = baseSnapshot ?? {
            ...latestServer,
            version: expectedVersion,
          };
          const diff = computeThreeWayOccDiff(resolvedBase, patch, latestServer);
          const conflictError: EpicOccConflictError = {
            kind: 'OCC_CONFLICT',
            epicId,
            localVersion: expectedVersion,
            serverVersion: latestServer.version,
            baseSnapshot: resolvedBase,
            localPatch: patch,
            latestServer,
            overlappingKeys: diff.overlappingKeys,
          };
          throw conflictError;
        }
        throw new Error(`Failed to update epic #${epicId} (HTTP ${res.status})`);
      }
      return mapDtoToEpic(
        TaigaEpicDtoSchema.parse(await res.json()),
        baseSnapshot?.relatedStoryIds ?? []
      );
    },
  };
}
