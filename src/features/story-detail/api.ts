import ky, { HTTPError } from 'ky';
import { z } from 'zod';
import {
  OccConflictError,
  STORY_FIELD_LABELS,
  computeThreeWayDiff,
  isOccConflictResponse,
} from './occ';
import type {
  StoryAttachment,
  StoryCommentResult,
  StoryDetail,
  StoryDetailAdapter,
  StoryMutationResult,
  StoryPatch,
  StoryTask,
} from './types';

const TaigaAttachmentResponseSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  url: z.string(),
  size: z.number().int().nonnegative().default(0),
});

const TaigaTaskResponseSchema = z.object({
  id: z.number().int(),
  ref: z.number().int(),
  subject: z.string(),
  status: z.number().int(),
  status_extra_info: z
    .object({
      name: z.string(),
      is_closed: z.boolean().optional(),
    })
    .optional(),
  assigned_to: z.number().int().nullable().default(null),
  version: z.number().int(),
});

const TaigaStoryResponseSchema = z.object({
  id: z.number().int(),
  ref: z.number().int(),
  project: z.number().int(),
  project_extra_info: z.object({ slug: z.string() }).optional(),
  subject: z.string(),
  description: z.string().default(''),
  status: z.number().int(),
  assigned_to: z.number().int().nullable().default(null),
  milestone: z.number().int().nullable().default(null),
  swimlane: z.number().int().nullable().default(null),
  points: z.record(z.string(), z.number().int().nullable()).default({}),
  tags: z.array(z.tuple([z.string(), z.string().nullable()])).or(z.array(z.string())).default([]),
  is_blocked: z.boolean().default(false),
  blocked_note: z.string().default(''),
  version: z.number().int(),
});

function normalizeTags(raw: z.infer<typeof TaigaStoryResponseSchema>['tags']): string[] {
  return raw.map((tag) => (Array.isArray(tag) ? tag[0] : tag));
}

function mapStoryResponse(
  raw: z.infer<typeof TaigaStoryResponseSchema>,
  previous: StoryDetail
): StoryDetail {
  return {
    ...previous,
    id: raw.id,
    ref: raw.ref,
    projectId: raw.project,
    projectSlug: raw.project_extra_info?.slug ?? previous.projectSlug,
    subject: raw.subject,
    description: raw.description,
    statusId: raw.status,
    assignedTo: raw.assigned_to,
    milestoneId: raw.milestone,
    swimlaneId: raw.swimlane,
    points: raw.points,
    tags: normalizeTags(raw.tags),
    isBlocked: raw.is_blocked,
    blockedNote: raw.blocked_note,
    version: raw.version,
  };
}

function toTaigaPatchPayload(patch: StoryPatch, version: number): Record<string, unknown> {
  const payload: Record<string, unknown> = { version };
  if (patch.subject !== undefined) payload.subject = patch.subject;
  if (patch.description !== undefined) payload.description = patch.description;
  if (patch.statusId !== undefined) payload.status = patch.statusId;
  if (patch.assignedTo !== undefined) payload.assigned_to = patch.assignedTo;
  if (patch.milestoneId !== undefined) payload.milestone = patch.milestoneId;
  if (patch.swimlaneId !== undefined) payload.swimlane = patch.swimlaneId;
  if (patch.points !== undefined) payload.points = patch.points;
  if (patch.tags !== undefined) payload.tags = patch.tags;
  if (patch.isBlocked !== undefined) payload.is_blocked = patch.isBlocked;
  if (patch.blockedNote !== undefined) payload.blocked_note = patch.blockedNote;
  return payload;
}

async function readHttpErrorBody(error: HTTPError): Promise<unknown> {
  // ky v2 consumes the response body before throwing HTTPError and exposes parsed JSON on `error.data`.
  if (error.data !== undefined) {
    return error.data;
  }
  if (!error.response.bodyUsed) {
    try {
      return await error.response.clone().json();
    } catch {
      return null;
    }
  }
  return null;
}

export interface CreateTaigaStoryAdapterOptions {
  apiBaseUrl: string;
  getAuthToken: () => string | null;
  defaultClosedTaskStatusId?: number;
  defaultOpenTaskStatusId?: number;
}

/**
 * Clean-room Taiga 6 REST adapter using `ky` + `zod` with ADR-0001 §2.3
 * HTTP 400 `body.version` 3-way OCC auto-rebase and conflict error escalation.
 */
export function createTaigaStoryDetailAdapter(
  options: CreateTaigaStoryAdapterOptions
): StoryDetailAdapter {
  const prefix = options.apiBaseUrl.replace(/\/$/, '');

  const client = ky.create({
    prefix,
    hooks: {
      beforeRequest: [
        ({ request }) => {
          const token = options.getAuthToken();
          if (token) {
            request.headers.set('Authorization', `Bearer ${token}`);
          }
        },
      ],
    },
  });

  const fetchLatestStory = async (previous: StoryDetail): Promise<StoryDetail> => {
    const raw = await client.get(`userstories/${previous.id}`).json();
    const parsed = TaigaStoryResponseSchema.parse(raw);
    return mapStoryResponse(parsed, previous);
  };

  return {
    async patchStory(
      story: StoryDetail,
      baseSnapshot: StoryDetail,
      localPatch: StoryPatch
    ): Promise<StoryMutationResult> {
      try {
        const raw = await client
          .patch(`userstories/${story.id}`, {
            json: toTaigaPatchPayload(localPatch, story.version),
          })
          .json();
        const parsed = TaigaStoryResponseSchema.parse(raw);
        return {
          story: mapStoryResponse(parsed, story),
          rebasedFields: [],
        };
      } catch (error) {
        if (!(error instanceof HTTPError)) throw error;
        const errorBody = await readHttpErrorBody(error);
        if (!isOccConflictResponse(error.response.status, errorBody)) {
          throw error;
        }

        const latestServer = await fetchLatestStory(baseSnapshot);
        const diff = computeThreeWayDiff(baseSnapshot, localPatch, latestServer);

        if (diff.overlappingKeys.length > 0) {
          throw new OccConflictError({
            resourceLabel: `US-#${story.ref}`,
            baseSnapshot,
            localPatch,
            latestServer,
            overlappingKeys: diff.overlappingKeys,
          });
        }

        // Disjoint-field auto-rebase: retry once with latest server version
        const retryRaw = await client
          .patch(`userstories/${story.id}`, {
            json: toTaigaPatchPayload(localPatch, latestServer.version),
          })
          .json();
        const retryParsed = TaigaStoryResponseSchema.parse(retryRaw);
        return {
          story: mapStoryResponse(retryParsed, latestServer),
          rebasedFields: diff.serverChangedKeys.map((key) => STORY_FIELD_LABELS[key]),
        };
      }
    },

    async uploadAttachment(
      projectId: number,
      storyId: number,
      file: File
    ): Promise<StoryAttachment> {
      const formData = new FormData();
      formData.append('project', String(projectId));
      formData.append('object_id', String(storyId));
      formData.append('attached_file', file, file.name);

      const raw = await client
        .post('userstories/attachments', {
          body: formData,
        })
        .json();
      return TaigaAttachmentResponseSchema.parse(raw);
    },

    async createTask(
      projectId: number,
      storyId: number,
      subject: string
    ): Promise<StoryTask> {
      const raw = await client
        .post('tasks', {
          json: {
            project: projectId,
            user_story: storyId,
            subject,
          },
        })
        .json();
      const parsed = TaigaTaskResponseSchema.parse(raw);
      return {
        id: parsed.id,
        ref: parsed.ref,
        subject: parsed.subject,
        statusId: parsed.status,
        statusName: parsed.status_extra_info?.name ?? 'Open',
        isClosed: parsed.status_extra_info?.is_closed ?? false,
        assignedTo: parsed.assigned_to,
        version: parsed.version,
      };
    },

    async toggleTask(task: StoryTask, isClosed: boolean): Promise<StoryTask> {
      const status = isClosed
        ? options.defaultClosedTaskStatusId
        : options.defaultOpenTaskStatusId;
      if (status === undefined) {
        throw new Error(
          isClosed
            ? 'Missing defaultClosedTaskStatusId required to close tasks.'
            : 'Missing defaultOpenTaskStatusId required to reopen tasks.'
        );
      }
      const raw = await client
        .patch(`tasks/${task.id}`, {
          json: {
            status,
            version: task.version,
          },
        })
        .json();
      const parsed = TaigaTaskResponseSchema.parse(raw);
      return {
        id: parsed.id,
        ref: parsed.ref,
        subject: parsed.subject,
        statusId: parsed.status,
        statusName: parsed.status_extra_info?.name ?? task.statusName,
        isClosed: parsed.status_extra_info?.is_closed ?? isClosed,
        assignedTo: parsed.assigned_to,
        version: parsed.version,
      };
    },

    async addComment(story: StoryDetail, body: string): Promise<StoryCommentResult> {
      const buildCommentResult = (version: number): StoryCommentResult => ({
        comment: {
          id: `comment-${version}-${Date.now()}`,
          author: {
            id: 0,
            username: 'you',
            fullName: 'You',
            avatarUrl: null,
          },
          body,
          createdAt: new Date().toISOString(),
        },
        version,
      });

      try {
        const raw = await client
          .patch(`userstories/${story.id}`, {
            json: {
              comment: body,
              version: story.version,
            },
          })
          .json();
        const parsed = TaigaStoryResponseSchema.parse(raw);
        return buildCommentResult(parsed.version);
      } catch (error) {
        if (!(error instanceof HTTPError)) throw error;
        const errorBody = await readHttpErrorBody(error);
        if (!isOccConflictResponse(error.response.status, errorBody)) {
          throw error;
        }

        const latestServer = await fetchLatestStory(story);
        const retryRaw = await client
          .patch(`userstories/${story.id}`, {
            json: {
              comment: body,
              version: latestServer.version,
            },
          })
          .json();
        const retryParsed = TaigaStoryResponseSchema.parse(retryRaw);
        return buildCommentResult(retryParsed.version);
      }
    },
  };
}
