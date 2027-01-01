import { HTTPError, type KyInstance } from 'ky';
import { z } from 'zod';
import { fetchAllGuarded, fetchPaginated } from '../../api';
import type {
  BacklogEpic,
  BacklogMember,
  BacklogMilestone,
  BacklogPointOption,
  BacklogProject,
  BacklogRole,
  BacklogStatus,
  BacklogStory,
  BulkCreateStoriesPayload,
  BulkOrderItem,
  MilestoneInput,
  StoryPatch as BacklogStoryPatch,
} from '../backlog';
import {
  buildRelatedUserStoriesPath,
  buildCreateEpicPayload,
  buildPatchEpicPayload,
  computeThreeWayOccDiff,
  isTaigaOccHttpError,
  mapDtoToEpic,
  RelatedUserStoryLinkSchema,
  TaigaEpicDtoSchema,
  type Epic,
  type EpicCreateInput,
  type EpicOccConflictError,
  type EpicPatch,
  type EpicsDataAdapter,
  type EpicsProject,
  type RelatedUserStoryLink,
  type TaigaEpicDto,
} from '../epics';
import {
  getMemberInitials,
  type BulkKanbanOrderPayload,
  type KanbanEpic,
  type KanbanMember,
  type KanbanMilestone,
  type KanbanPointOption,
  type KanbanStatus,
  type KanbanSwimlane,
  type KanbanUserStory,
  type StoryQuickPatch,
} from '../kanban';
import type { ProjectMetadataCacheEntry } from '../projects';
import {
  computeThreeWayDiff,
  isOccConflictResponse,
  OccConflictError,
  STORY_FIELD_LABELS,
  type StoryAttachment,
  type StoryComment,
  type StoryCommentResult,
  type StoryDetail,
  type StoryDetailAdapter,
  type StoryMutationResult,
  type StoryPatch as DetailStoryPatch,
  type StoryProjectMetadata,
  type StoryTask,
} from '../story-detail';

const StoryEpicRefSchema = z
  .object({
    id: z.number().int(),
    ref: z.number().int(),
    subject: z.string(),
    color: z.string().nullable().optional(),
  })
  .passthrough();

export const WorkspaceUserStoryDtoSchema = z
  .object({
    id: z.number().int(),
    ref: z.number().int(),
    project: z.number().int().optional(),
    subject: z.string(),
    description: z
      .string()
      .nullable()
      .optional()
      .transform((value) => value ?? ''),
    status: z.number().int(),
    status_extra_info: z
      .object({
        name: z.string().optional(),
        color: z.string().nullable().optional(),
        is_closed: z.boolean().optional(),
      })
      .passthrough()
      .optional(),
    swimlane: z.number().int().nullable().optional().default(null),
    milestone: z.number().int().nullable().optional().default(null),
    kanban_order: z.number().optional().default(0),
    backlog_order: z.number().optional().default(0),
    sprint_order: z.number().optional().default(0),
    assigned_to: z.number().int().nullable().optional().default(null),
    points: z
      .record(z.string(), z.number().int().nullable())
      .nullable()
      .optional()
      .transform((value) => value ?? {}),
    total_points: z.number().nullable().optional().default(null),
    epics: z.array(StoryEpicRefSchema).nullable().optional().default([]),
    tags: z
      .array(z.tuple([z.string(), z.string().nullable()]).or(z.string()))
      .nullable()
      .optional()
      .default([]),
    is_blocked: z.boolean().optional().default(false),
    blocked_note: z
      .string()
      .nullable()
      .optional()
      .transform((value) => value ?? ''),
    is_closed: z.boolean().optional().default(false),
    version: z.number().int().default(1),
  })
  .passthrough();

export type WorkspaceUserStoryDto = z.infer<typeof WorkspaceUserStoryDtoSchema>;

export const WorkspaceMilestoneDtoSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    slug: z.string(),
    estimated_start: z.string().nullable().optional(),
    estimated_finish: z.string().nullable().optional(),
    closed: z.boolean().optional().default(false),
    order: z.number().optional().default(1),
    total_points: z.number().nullable().optional(),
    closed_points: z.number().nullable().optional(),
  })
  .passthrough();

export type WorkspaceMilestoneDto = z.infer<typeof WorkspaceMilestoneDtoSchema>;

const WorkspaceTaskDtoSchema = z
  .object({
    id: z.number().int(),
    ref: z.number().int(),
    subject: z.string(),
    status: z.number().int(),
    status_extra_info: z
      .object({
        name: z.string().optional(),
        is_closed: z.boolean().optional(),
      })
      .passthrough()
      .optional(),
    is_closed: z.boolean().optional(),
    assigned_to: z.number().int().nullable().optional().default(null),
    version: z.number().int().default(1),
  })
  .passthrough();

const WorkspaceAttachmentDtoSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    url: z.string(),
    size: z.number().int().nonnegative().optional().default(0),
  })
  .passthrough();

const WorkspaceHistoryCommentDtoSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform((v) => String(v)),
    comment: z.string().nullable().optional(),
    created_at: z.string(),
    delete_comment_date: z.string().nullable().optional(),
    user: z
      .object({
        pk: z.number().int().optional(),
        id: z.number().int().optional(),
        username: z.string().optional(),
        name: z.string().optional(),
        photo: z.string().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

function normalizeTags(
  tags: WorkspaceUserStoryDto['tags']
): string[] {
  if (!tags) return [];
  return tags.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
}

function computeStoryTotalPointsFromDict(
  dto: WorkspaceUserStoryDto,
  meta: ProjectMetadataCacheEntry
): number | null {
  if (typeof dto.total_points === 'number' && Number.isFinite(dto.total_points)) {
    return dto.total_points;
  }
  let sum = 0;
  let hasNumericPoint = false;
  const computableIds = new Set(meta.computableRoles.map((r) => String(r.id)));
  for (const [roleId, pointId] of Object.entries(dto.points ?? {})) {
    if (computableIds.size > 0 && !computableIds.has(roleId)) continue;
    if (pointId === null || pointId === undefined) continue;
    const opt = meta.pointsById[String(pointId)];
    if (opt && typeof opt.value === 'number' && Number.isFinite(opt.value)) {
      sum += opt.value;
      hasNumericPoint = true;
    }
  }
  return hasNumericPoint ? sum : null;
}

async function readKyErrorBody(error: HTTPError): Promise<unknown> {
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

export async function fetchProjectUserStories(
  client: KyInstance,
  projectId: number,
  options?: { excludeArchived?: boolean }
): Promise<WorkspaceUserStoryDto[]> {
  const baseParams: Record<string, string> = {
    project: String(projectId),
    ...(options?.excludeArchived ? { status__is_archived: 'false' } : {}),
  };

  const result = await fetchAllGuarded<WorkspaceUserStoryDto>({
    fetchPage: (page) =>
      fetchPaginated(
        client.get('userstories', {
          searchParams: { ...baseParams, page: String(page) },
        }),
        WorkspaceUserStoryDtoSchema as unknown as z.ZodType<WorkspaceUserStoryDto>
      ),
    fetchUnpaginated: async () => {
      const raw = await client
        .get('userstories', {
          searchParams: baseParams,
          headers: { 'x-disable-pagination': 'true' },
        })
        .json<unknown>();
      return z.array(WorkspaceUserStoryDtoSchema).parse(raw);
    },
  });

  return result.items;
}

export async function fetchProjectMilestones(
  client: KyInstance,
  projectId: number
): Promise<WorkspaceMilestoneDto[]> {
  try {
    const result = await fetchAllGuarded<WorkspaceMilestoneDto>({
      fetchPage: (page) =>
        fetchPaginated(
          client.get('milestones', {
            searchParams: { project: String(projectId), page: String(page) },
          }),
          WorkspaceMilestoneDtoSchema as unknown as z.ZodType<WorkspaceMilestoneDto>
        ),
      fetchUnpaginated: async () => {
        const raw = await client
          .get('milestones', {
            searchParams: { project: String(projectId) },
            headers: { 'x-disable-pagination': 'true' },
          })
          .json<unknown>();
        return z.array(WorkspaceMilestoneDtoSchema).parse(raw);
      },
    });
    return result.items;
  } catch (error) {
    if (error instanceof HTTPError && (error.response.status === 403 || error.response.status === 404)) {
      return [];
    }
    throw error;
  }
}

export async function fetchProjectEpics(
  client: KyInstance,
  projectId: number
): Promise<Epic[]> {
  try {
    const result = await fetchAllGuarded<TaigaEpicDto>({
      fetchPage: (page) =>
        fetchPaginated(
          client.get('epics', {
            searchParams: { project: String(projectId), page: String(page) },
          }),
          TaigaEpicDtoSchema as unknown as z.ZodType<TaigaEpicDto>
        ),
      fetchUnpaginated: async () => {
        const raw = await client
          .get('epics', {
            searchParams: { project: String(projectId) },
            headers: { 'x-disable-pagination': 'true' },
          })
          .json<unknown>();
        return z.array(TaigaEpicDtoSchema).parse(raw);
      },
    });
    return result.items.map((dto) => mapDtoToEpic(dto));
  } catch (error) {
    if (error instanceof HTTPError && (error.response.status === 403 || error.response.status === 404)) {
      return [];
    }
    throw error;
  }
}

export function mapToKanbanData(
  meta: ProjectMetadataCacheEntry,
  rawStories: readonly WorkspaceUserStoryDto[],
  rawMilestones: readonly WorkspaceMilestoneDto[],
  rawEpics: readonly Epic[]
): {
  statuses: KanbanStatus[];
  swimlanes: KanbanSwimlane[];
  stories: KanbanUserStory[];
  members: KanbanMember[];
  pointOptions: KanbanPointOption[];
  milestones: KanbanMilestone[];
  epics: KanbanEpic[];
} {
  const { project } = meta;
  const activeStatusIds = new Set(rawStories.map((s) => s.status));

  const statuses: KanbanStatus[] = project.us_statuses
    .filter((st) => !st.is_archived || activeStatusIds.has(st.id))
    .map((st, idx) => ({
      id: st.id,
      name: st.name,
      slug: st.slug ?? String(st.id),
      color: st.color ?? '#64748b',
      order: st.order ?? idx + 1,
      isClosed: Boolean(st.is_closed),
      wipLimit: st.wip_limit ?? null,
    }))
    .sort((a, b) => a.order - b.order || a.id - b.id);

  const swimlanes: KanbanSwimlane[] = (project.swimlanes ?? [])
    .map((sw, idx) => ({
      id: sw.id,
      name: sw.name,
      order: sw.order ?? idx + 1,
    }))
    .sort((a, b) => a.order - b.order || a.id - b.id);

  const members: KanbanMember[] = project.members.map((m) => ({
    id: m.id,
    fullName: m.full_name_display ?? m.full_name ?? m.username ?? `#${m.id}`,
    username: m.username ?? `user-${m.id}`,
    avatarUrl: m.photo ?? null,
    color: m.color ?? null,
  }));

  const pointOptions: KanbanPointOption[] = [...project.points]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id)
    .map((pt) => ({
      id: pt.id,
      name: pt.name,
      value: pt.value,
    }));

  const milestoneSource =
    rawMilestones.length > 0
      ? rawMilestones.map((ms) => ({
          id: ms.id,
          name: ms.name,
          slug: ms.slug,
          closed: Boolean(ms.closed),
        }))
      : (project.milestones ?? []).map((ms) => ({
          id: ms.id,
          name: ms.name,
          slug: ms.slug,
          closed: Boolean(ms.closed),
        }));

  const epicsById = new Map<number, KanbanEpic>();
  for (const ep of rawEpics) {
    epicsById.set(ep.id, {
      id: ep.id,
      ref: ep.ref,
      subject: ep.subject,
      color: ep.color,
    });
  }
  for (const st of rawStories) {
    for (const ep of st.epics ?? []) {
      if (!epicsById.has(ep.id)) {
        epicsById.set(ep.id, {
          id: ep.id,
          ref: ep.ref,
          subject: ep.subject,
          color: ep.color ?? '#6366f1',
        });
      }
    }
  }

  const stories: KanbanUserStory[] = rawStories.map((dto) => ({
    id: dto.id,
    ref: dto.ref,
    subject: dto.subject,
    statusId: dto.status,
    swimlaneId: dto.swimlane ?? null,
    kanbanOrder: dto.kanban_order ?? 0,
    assignedToId: dto.assigned_to ?? null,
    totalPoints: computeStoryTotalPointsFromDict(dto, meta),
    milestoneId: dto.milestone ?? null,
    epics: (dto.epics ?? []).map((ep) => ({
      id: ep.id,
      ref: ep.ref,
      subject: ep.subject,
      color: ep.color ?? epicsById.get(ep.id)?.color ?? '#6366f1',
    })),
    isBlocked: Boolean(dto.is_blocked),
    blockedNote: dto.blocked_note ?? null,
    version: dto.version,
  }));

  return {
    statuses,
    swimlanes,
    stories,
    members,
    pointOptions,
    milestones: milestoneSource,
    epics: Array.from(epicsById.values()).sort((a, b) => a.ref - b.ref),
  };
}

export function mapToBacklogData(
  meta: ProjectMetadataCacheEntry,
  rawStories: readonly WorkspaceUserStoryDto[],
  rawMilestones: readonly WorkspaceMilestoneDto[],
  rawEpics: readonly Epic[]
): {
  backlogProject: BacklogProject;
  stories: BacklogStory[];
  milestones: BacklogMilestone[];
} {
  const { project } = meta;

  const roles: BacklogRole[] = project.roles.map((r, idx) => ({
    id: r.id,
    name: r.name,
    computable: r.computable,
    order: r.order ?? idx + 1,
  }));

  const points: BacklogPointOption[] = project.points.map((pt, idx) => ({
    id: pt.id,
    name: pt.name,
    value: pt.value,
    order: pt.order ?? idx + 1,
  }));

  const statuses: BacklogStatus[] = project.us_statuses.map((st, idx) => ({
    id: st.id,
    name: st.name,
    color: st.color ?? '#64748b',
    isClosed: Boolean(st.is_closed),
    order: st.order ?? idx + 1,
  }));

  const epicsMap = new Map<number, BacklogEpic>();
  for (const ep of rawEpics) {
    epicsMap.set(ep.id, {
      id: ep.id,
      ref: ep.ref,
      subject: ep.subject,
      color: ep.color,
    });
  }
  for (const st of rawStories) {
    for (const ep of st.epics ?? []) {
      if (!epicsMap.has(ep.id)) {
        epicsMap.set(ep.id, {
          id: ep.id,
          ref: ep.ref,
          subject: ep.subject,
          color: ep.color ?? '#6366f1',
        });
      }
    }
  }

  const members: BacklogMember[] = project.members.map((m) => {
    const fullName = m.full_name_display ?? m.full_name ?? m.username ?? `#${m.id}`;
    return {
      id: m.id,
      fullName,
      username: m.username ?? `user-${m.id}`,
      photoUrl: m.photo ?? null,
      initials: getMemberInitials(fullName),
    };
  });

  const backlogProject: BacklogProject = {
    id: project.id,
    slug: project.slug,
    name: project.name,
    roles,
    points,
    statuses,
    epics: Array.from(epicsMap.values()).sort((a, b) => a.ref - b.ref),
    members,
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const milestones: BacklogMilestone[] =
    rawMilestones.length > 0
      ? rawMilestones.map((ms, idx) => ({
          id: ms.id,
          name: ms.name,
          slug: ms.slug,
          estimatedStart: ms.estimated_start ?? todayIso,
          estimatedFinish: ms.estimated_finish ?? todayIso,
          closed: Boolean(ms.closed),
          order: ms.order ?? idx + 1,
        }))
      : (project.milestones ?? []).map((ms, idx) => ({
          id: ms.id,
          name: ms.name,
          slug: ms.slug,
          estimatedStart: todayIso,
          estimatedFinish: todayIso,
          closed: Boolean(ms.closed),
          order: idx + 1,
        }));

  const stories: BacklogStory[] = rawStories.map((dto) => {
    const numericPoints: Record<string, number> = {};
    for (const [roleId, pointOptionId] of Object.entries(dto.points ?? {})) {
      if (typeof pointOptionId === 'number') {
        numericPoints[roleId] = pointOptionId;
      }
    }
    return {
      id: dto.id,
      ref: dto.ref,
      subject: dto.subject,
      status: dto.status,
      milestone: dto.milestone ?? null,
      backlogOrder: dto.backlog_order ?? 0,
      sprintOrder: dto.sprint_order ?? 0,
      assignedTo: dto.assigned_to ?? null,
      points: numericPoints,
      epics: (dto.epics ?? []).map((ep) => ep.id),
      isBlocked: Boolean(dto.is_blocked),
      version: dto.version,
    };
  });

  return {
    backlogProject,
    stories,
    milestones,
  };
}

export function mapToEpicsData(
  meta: ProjectMetadataCacheEntry,
  rawEpics: readonly Epic[],
  rawStories: readonly WorkspaceUserStoryDto[]
): {
  epicsProject: EpicsProject;
  epics: Epic[];
} {
  const { project, statusesById } = meta;
  const statusSource =
    (project.epic_statuses ?? []).length > 0 ? (project.epic_statuses ?? []) : project.us_statuses;

  const relatedByEpicId = new Map<number, number[]>();
  for (const st of rawStories) {
    for (const ep of st.epics ?? []) {
      const existing = relatedByEpicId.get(ep.id);
      if (existing) {
        if (!existing.includes(st.id)) existing.push(st.id);
      } else {
        relatedByEpicId.set(ep.id, [st.id]);
      }
    }
  }

  const epics: Epic[] = rawEpics.map((ep) => ({
    ...ep,
    relatedStoryIds:
      ep.relatedStoryIds.length > 0
        ? ep.relatedStoryIds
        : (relatedByEpicId.get(ep.id) ?? []),
  }));

  const availableStories = rawStories.map((dto) => {
    const stInfo = statusesById[String(dto.status)];
    return {
      id: dto.id,
      ref: dto.ref,
      subject: dto.subject,
      status: dto.status,
      statusName: dto.status_extra_info?.name ?? stInfo?.name ?? `#${dto.status}`,
      statusColor: dto.status_extra_info?.color ?? stInfo?.color ?? '#64748b',
      isClosed: Boolean(dto.is_closed ?? dto.status_extra_info?.is_closed ?? stInfo?.is_closed),
      isBlocked: Boolean(dto.is_blocked),
      assignedTo: dto.assigned_to ?? null,
      totalPoints: computeStoryTotalPointsFromDict(dto, meta),
    };
  });

  const epicsProject: EpicsProject = {
    id: project.id,
    slug: project.slug,
    name: project.name,
    epicStatuses: statusSource.map((st, idx) => ({
      id: st.id,
      name: st.name,
      color: st.color ?? '#64748b',
      isClosed: Boolean(st.is_closed),
      order: st.order ?? idx + 1,
    })),
    members: project.members.map((m) => ({
      id: m.id,
      fullName: m.full_name_display ?? m.full_name ?? m.username ?? `#${m.id}`,
      username: m.username ?? `user-${m.id}`,
      photoUrl: m.photo ?? null,
    })),
    availableStories,
  };

  return { epicsProject, epics };
}

export async function bulkUpdateKanbanOrder(
  client: KyInstance,
  payload: BulkKanbanOrderPayload
): Promise<void> {
  if (payload.bulkStories.length === 0) return;
  const body: Record<string, unknown> = {
    project_id: payload.projectId,
    status_id: payload.statusId,
    bulk_userstories: payload.bulkStories,
  };
  if (payload.swimlaneId !== null && payload.swimlaneId !== undefined) {
    body.swimlane_id = payload.swimlaneId;
  }
  if (payload.afterUserstoryId !== undefined) {
    body.after_userstory_id = payload.afterUserstoryId;
  }
  await client.post('userstories/bulk_update_kanban_order', { json: body });
}

export async function bulkUpdateBacklogOrder(
  client: KyInstance,
  projectId: number,
  milestoneId: number | null,
  items: readonly BulkOrderItem[]
): Promise<void> {
  if (items.length === 0) return;
  const sortedIds = [...items]
    .sort((a, b) => a.order - b.order)
    .map((item) => item.us_id);
  const body: Record<string, unknown> = {
    project_id: projectId,
    bulk_userstories: sortedIds,
  };
  if (milestoneId !== null && milestoneId !== undefined) {
    body.milestone_id = milestoneId;
  }
  await client.post('userstories/bulk_update_backlog_order', { json: body });
}

async function syncStoryEpicLinks(
  client: KyInstance,
  storyId: number,
  previousEpicIds: readonly number[],
  desiredEpicIds: readonly number[]
): Promise<void> {
  const prevSet = new Set(previousEpicIds);
  const nextSet = new Set(desiredEpicIds);

  for (const oldEpicId of prevSet) {
    if (!nextSet.has(oldEpicId)) {
      await client
        .delete(`epics/${oldEpicId}/related_userstories/${storyId}`)
        .catch(() => undefined);
    }
  }

  for (const newEpicId of nextSet) {
    if (!prevSet.has(newEpicId)) {
      await client.post(`epics/${newEpicId}/related_userstories`, {
        json: { epic: newEpicId, user_story: storyId },
      });
    }
  }
}

function dtoToMinimalStoryDetail(
  dto: WorkspaceUserStoryDto,
  projectId: number,
  projectSlug: string
): StoryDetail {
  return {
    id: dto.id,
    ref: dto.ref,
    projectId,
    projectSlug,
    subject: dto.subject,
    description: dto.description ?? '',
    statusId: dto.status,
    assignedTo: dto.assigned_to ?? null,
    milestoneId: dto.milestone ?? null,
    swimlaneId: dto.swimlane ?? null,
    points: dto.points ?? {},
    tags: normalizeTags(dto.tags),
    isBlocked: Boolean(dto.is_blocked),
    blockedNote: dto.blocked_note ?? '',
    version: dto.version,
    tasks: [],
    comments: [],
    attachments: [],
  };
}

function buildQuickPointsDict(
  meta: ProjectMetadataCacheEntry,
  basePoints: Record<string, number | null>,
  targetTotalPoints: number | null
): Record<string, number | null> | undefined {
  const firstComputableRole = meta.computableRoles[0] ?? meta.project.roles[0];
  if (!firstComputableRole) return undefined;

  const matchingPoint = meta.project.points.find((pt) => pt.value === targetTotalPoints);
  const nullPoint = meta.project.points.find((pt) => pt.value === null);
  const nextPoints: Record<string, number | null> = { ...basePoints };

  if (targetTotalPoints === null) {
    for (const role of meta.computableRoles) {
      nextPoints[String(role.id)] = nullPoint?.id ?? null;
    }
    return nextPoints;
  }

  if (!matchingPoint) return undefined;

  for (const role of meta.computableRoles) {
    if (role.id === firstComputableRole.id) {
      nextPoints[String(role.id)] = matchingPoint.id;
    } else if (nullPoint) {
      nextPoints[String(role.id)] = nullPoint.id;
    }
  }
  return nextPoints;
}

export async function patchKanbanStoryQuick(
  client: KyInstance,
  meta: ProjectMetadataCacheEntry,
  story: KanbanUserStory,
  rawStory: WorkspaceUserStoryDto | undefined,
  patch: StoryQuickPatch
): Promise<void> {
  const buildBody = (pointsSource: Record<string, number | null>): Record<string, unknown> => {
    const b: Record<string, unknown> = {};
    if (patch.statusId !== undefined) b.status = patch.statusId;
    if (patch.assignedToId !== undefined) b.assigned_to = patch.assignedToId;
    if (patch.milestoneId !== undefined) b.milestone = patch.milestoneId;
    if (patch.totalPoints !== undefined) {
      const nextPts = buildQuickPointsDict(meta, pointsSource, patch.totalPoints);
      if (nextPts) b.points = nextPts;
    }
    return b;
  };

  const initialBody = buildBody(rawStory?.points ?? {});

  if (Object.keys(initialBody).length > 0) {
    try {
      await client.patch(`userstories/${story.id}`, {
        json: { ...initialBody, version: story.version },
      });
    } catch (error) {
      if (!(error instanceof HTTPError)) throw error;
      const errBody = await readKyErrorBody(error);
      if (!isOccConflictResponse(error.response.status, errBody)) {
        throw error;
      }

      const latestDto = WorkspaceUserStoryDtoSchema.parse(
        await client.get(`userstories/${story.id}`).json<unknown>()
      );
      const latestDetail = dtoToMinimalStoryDetail(
        latestDto,
        meta.project.id,
        meta.project.slug
      );

      if (!rawStory) {
        const localFallbackPatch: DetailStoryPatch = {
          ...(patch.statusId !== undefined ? { statusId: patch.statusId } : {}),
          ...(patch.assignedToId !== undefined ? { assignedTo: patch.assignedToId } : {}),
          ...(patch.milestoneId !== undefined ? { milestoneId: patch.milestoneId } : {}),
        };
        throw new OccConflictError({
          resourceLabel: `US-#${story.ref}`,
          baseSnapshot: latestDetail,
          localPatch: localFallbackPatch,
          latestServer: latestDetail,
          overlappingKeys: Object.keys(localFallbackPatch) as Array<keyof DetailStoryPatch>,
        });
      }

      const baseDetail = dtoToMinimalStoryDetail(
        rawStory,
        meta.project.id,
        meta.project.slug
      );
      const localDetailPatch: DetailStoryPatch = {
        ...(patch.statusId !== undefined ? { statusId: patch.statusId } : {}),
        ...(patch.assignedToId !== undefined ? { assignedTo: patch.assignedToId } : {}),
        ...(patch.milestoneId !== undefined ? { milestoneId: patch.milestoneId } : {}),
        ...(initialBody.points !== undefined
          ? { points: initialBody.points as Record<string, number | null> }
          : {}),
      };

      const diff = computeThreeWayDiff(baseDetail, localDetailPatch, latestDetail);
      if (diff.overlappingKeys.length > 0) {
        throw new OccConflictError({
          resourceLabel: `US-#${story.ref}`,
          baseSnapshot: baseDetail,
          localPatch: localDetailPatch,
          latestServer: latestDetail,
          overlappingKeys: diff.overlappingKeys,
        });
      }

      // Disjoint-field 3-way OCC auto-rebase using fresh latestDto.points
      const rebasedBody = buildBody(latestDto.points ?? {});
      await client.patch(`userstories/${story.id}`, {
        json: { ...rebasedBody, version: latestDto.version },
      });
    }
  }

  if (patch.epicId !== undefined) {
    const prevIds = story.epics.map((e) => e.id);
    const nextIds = patch.epicId === null ? [] : [patch.epicId];
    await syncStoryEpicLinks(client, story.id, prevIds, nextIds);
  }
}

export async function patchBacklogStory(
  client: KyInstance,
  meta: ProjectMetadataCacheEntry,
  storyId: number,
  baseRawStory: WorkspaceUserStoryDto | undefined,
  currentEpicIds: readonly number[],
  patch: BacklogStoryPatch,
  expectedVersion: number
): Promise<void> {
  const buildBody = (pointsOverride?: Record<string, number | null>): Record<string, unknown> => {
    const b: Record<string, unknown> = {};
    if (patch.subject !== undefined) b.subject = patch.subject;
    if (patch.status !== undefined) b.status = patch.status;
    if (patch.milestone !== undefined) b.milestone = patch.milestone;
    if (patch.assignedTo !== undefined) b.assigned_to = patch.assignedTo;
    if (pointsOverride !== undefined) {
      b.points = pointsOverride;
    } else if (patch.points !== undefined) {
      b.points = patch.points;
    }
    if (patch.backlogOrder !== undefined) b.backlog_order = patch.backlogOrder;
    if (patch.sprintOrder !== undefined) b.sprint_order = patch.sprintOrder;
    return b;
  };

  const initialBody = buildBody();

  if (Object.keys(initialBody).length > 0) {
    try {
      await client.patch(`userstories/${storyId}`, {
        json: { ...initialBody, version: expectedVersion },
      });
    } catch (error) {
      if (!(error instanceof HTTPError)) throw error;
      const errBody = await readKyErrorBody(error);
      if (!isOccConflictResponse(error.response.status, errBody)) {
        throw error;
      }

      const latestDto = WorkspaceUserStoryDtoSchema.parse(
        await client.get(`userstories/${storyId}`).json<unknown>()
      );
      const latestDetail = dtoToMinimalStoryDetail(
        latestDto,
        meta.project.id,
        meta.project.slug
      );

      if (!baseRawStory) {
        throw new OccConflictError({
          resourceLabel: `US-#${latestDto.ref}`,
          baseSnapshot: latestDetail,
          localPatch: {},
          latestServer: latestDetail,
          overlappingKeys: ['statusId'],
        });
      }

      const baseDetail = dtoToMinimalStoryDetail(
        baseRawStory,
        meta.project.id,
        meta.project.slug
      );
      const localDetailPatch: DetailStoryPatch = {
        ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
        ...(patch.status !== undefined ? { statusId: patch.status } : {}),
        ...(patch.milestone !== undefined ? { milestoneId: patch.milestone } : {}),
        ...(patch.assignedTo !== undefined ? { assignedTo: patch.assignedTo } : {}),
        ...(patch.points !== undefined ? { points: patch.points } : {}),
      };

      const diff = computeThreeWayDiff(baseDetail, localDetailPatch, latestDetail);
      const orderConflict =
        (patch.backlogOrder !== undefined &&
          (latestDto.backlog_order ?? 0) !== (baseRawStory.backlog_order ?? 0)) ||
        (patch.sprintOrder !== undefined &&
          (latestDto.sprint_order ?? 0) !== (baseRawStory.sprint_order ?? 0));

      if (diff.overlappingKeys.length > 0 || orderConflict) {
        throw new OccConflictError({
          resourceLabel: `US-#${latestDto.ref}`,
          baseSnapshot: baseDetail,
          localPatch: localDetailPatch,
          latestServer: latestDetail,
          overlappingKeys:
            diff.overlappingKeys.length > 0 ? diff.overlappingKeys : ['milestoneId'],
        });
      }

      const mergedPoints =
        patch.points !== undefined
          ? { ...(latestDto.points ?? {}), ...patch.points }
          : undefined;
      await client.patch(`userstories/${storyId}`, {
        json: { ...buildBody(mergedPoints), version: latestDto.version },
      });
    }
  }

  if (patch.epics !== undefined) {
    await syncStoryEpicLinks(client, storyId, currentEpicIds, patch.epics);
  }
}

export async function bulkCreateWorkspaceStories(
  client: KyInstance,
  payload: BulkCreateStoriesPayload
): Promise<WorkspaceUserStoryDto[]> {
  const body: Record<string, unknown> = {
    project_id: payload.project_id,
    bulk_stories: payload.bulk_stories,
  };
  if (payload.status_id !== undefined) {
    body.status_id = payload.status_id;
  }
  const createdRaw = await client.post('userstories/bulk_create', { json: body }).json<unknown>();
  const created = z.array(WorkspaceUserStoryDtoSchema).parse(createdRaw);

  if (payload.milestone_id !== null && payload.milestone_id !== undefined && created.length > 0) {
    await client.post('userstories/bulk_update_backlog_order', {
      json: {
        project_id: payload.project_id,
        milestone_id: payload.milestone_id,
        bulk_userstories: created.map((item) => item.id),
      },
    });
    return created.map((item) => ({ ...item, milestone: payload.milestone_id ?? null }));
  }

  return created;
}

export async function createWorkspaceMilestone(
  client: KyInstance,
  projectId: number,
  input: MilestoneInput
): Promise<BacklogMilestone> {
  const raw = await client
    .post('milestones', {
      json: {
        project: projectId,
        name: input.name,
        estimated_start: input.estimatedStart,
        estimated_finish: input.estimatedFinish,
        ...(input.closed !== undefined ? { closed: input.closed } : {}),
      },
    })
    .json<unknown>();
  const parsed = WorkspaceMilestoneDtoSchema.parse(raw);
  return {
    id: parsed.id,
    name: parsed.name,
    slug: parsed.slug,
    estimatedStart: parsed.estimated_start ?? input.estimatedStart,
    estimatedFinish: parsed.estimated_finish ?? input.estimatedFinish,
    closed: Boolean(parsed.closed),
    order: parsed.order ?? 1,
  };
}

export async function updateWorkspaceMilestone(
  client: KyInstance,
  milestoneId: number,
  input: Partial<MilestoneInput>
): Promise<BacklogMilestone> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) body.name = input.name;
  if (input.estimatedStart !== undefined) body.estimated_start = input.estimatedStart;
  if (input.estimatedFinish !== undefined) body.estimated_finish = input.estimatedFinish;
  if (input.closed !== undefined) body.closed = input.closed;

  const raw = await client.patch(`milestones/${milestoneId}`, { json: body }).json<unknown>();
  const parsed = WorkspaceMilestoneDtoSchema.parse(raw);
  const todayIso = new Date().toISOString().slice(0, 10);
  return {
    id: parsed.id,
    name: parsed.name,
    slug: parsed.slug,
    estimatedStart: parsed.estimated_start ?? todayIso,
    estimatedFinish: parsed.estimated_finish ?? todayIso,
    closed: Boolean(parsed.closed),
    order: parsed.order ?? 1,
  };
}

export async function deleteWorkspaceMilestone(
  client: KyInstance,
  milestoneId: number
): Promise<void> {
  await client.delete(`milestones/${milestoneId}`);
}

type WorkspaceTaskDto = z.infer<typeof WorkspaceTaskDtoSchema>;
type WorkspaceAttachmentDto = z.infer<typeof WorkspaceAttachmentDtoSchema>;
type WorkspaceHistoryCommentDto = z.infer<typeof WorkspaceHistoryCommentDtoSchema>;

async function fetchGuardedOptionalCollection<T>(
  client: KyInstance,
  path: string,
  searchParams: Record<string, string>,
  schema: z.ZodTypeAny
): Promise<T[]> {
  try {
    const res = await fetchAllGuarded<T>({
      fetchPage: (page) =>
        fetchPaginated(
          client.get(path, { searchParams: { ...searchParams, page: String(page) } }),
          schema as z.ZodType<T>
        ),
      fetchUnpaginated: async () => {
        const raw = await client
          .get(path, {
            searchParams,
            headers: { 'x-disable-pagination': 'true' },
          })
          .json<unknown>();
        return z.array(schema).parse(raw) as T[];
      },
    });
    return res.items;
  } catch (error) {
    if (error instanceof HTTPError && (error.response.status === 403 || error.response.status === 404)) {
      return [];
    }
    throw error;
  }
}

export async function fetchStoryDetailBundle(
  client: KyInstance,
  meta: ProjectMetadataCacheEntry,
  storyRef: number
): Promise<{ story: StoryDetail; metadata: StoryProjectMetadata }> {
  const { project } = meta;
  const rawStory = WorkspaceUserStoryDtoSchema.parse(
    await client
      .get('userstories/by_ref', {
        searchParams: {
          ref: String(storyRef),
          project: String(project.id),
        },
      })
      .json<unknown>()
  );

  const [tasksData, attachmentsData, historyData] = await Promise.all([
    fetchGuardedOptionalCollection<WorkspaceTaskDto>(
      client,
      'tasks',
      { user_story: String(rawStory.id) },
      WorkspaceTaskDtoSchema
    ),
    fetchGuardedOptionalCollection<WorkspaceAttachmentDto>(
      client,
      'userstories/attachments',
      { object_id: String(rawStory.id), project: String(project.id) },
      WorkspaceAttachmentDtoSchema
    ),
    fetchGuardedOptionalCollection<WorkspaceHistoryCommentDto>(
      client,
      `history/userstory/${rawStory.id}`,
      { type: 'comment' },
      WorkspaceHistoryCommentDtoSchema
    ),
  ]);

  const tasks: StoryTask[] = tasksData.map((tk) => ({
    id: tk.id,
    ref: tk.ref,
    subject: tk.subject,
    statusId: tk.status,
    statusName: tk.status_extra_info?.name ?? 'Open',
    isClosed: Boolean(tk.is_closed ?? tk.status_extra_info?.is_closed),
    assignedTo: tk.assigned_to ?? null,
    version: tk.version,
  }));

  const attachments: StoryAttachment[] = attachmentsData.map((att) => ({
    id: att.id,
    name: att.name,
    url: att.url,
    size: att.size ?? 0,
  }));

  const comments: StoryComment[] = historyData
    .filter(
      (entry) =>
        !entry.delete_comment_date &&
        typeof entry.comment === 'string' &&
        entry.comment.trim().length > 0
    )
    .map((entry) => {
      const userObj = entry.user;
      const authorId = userObj?.pk ?? userObj?.id ?? 0;
      const username = userObj?.username ?? 'user';
      const fullName = userObj?.name ?? username;
      return {
        id: entry.id,
        author: {
          id: authorId,
          username,
          fullName,
          avatarUrl: userObj?.photo ?? null,
        },
        body: entry.comment ?? '',
        createdAt: entry.created_at,
      };
    });

  const story: StoryDetail = {
    id: rawStory.id,
    ref: rawStory.ref,
    projectId: project.id,
    projectSlug: project.slug,
    subject: rawStory.subject,
    description: rawStory.description ?? '',
    statusId: rawStory.status,
    assignedTo: rawStory.assigned_to ?? null,
    milestoneId: rawStory.milestone ?? null,
    swimlaneId: rawStory.swimlane ?? null,
    points: rawStory.points ?? {},
    tags: normalizeTags(rawStory.tags),
    isBlocked: Boolean(rawStory.is_blocked),
    blockedNote: rawStory.blocked_note ?? '',
    version: rawStory.version,
    tasks,
    comments,
    attachments,
  };

  const metadata: StoryProjectMetadata = {
    statuses: project.us_statuses.map((st) => ({
      id: st.id,
      name: st.name,
      color: st.color ?? null,
      isClosed: Boolean(st.is_closed),
    })),
    members: project.members.map((m) => ({
      id: m.id,
      username: m.username ?? `user-${m.id}`,
      fullName: m.full_name_display ?? m.full_name ?? m.username ?? `#${m.id}`,
      avatarUrl: m.photo ?? null,
    })),
    roles: project.roles.map((r) => ({
      id: r.id,
      name: r.name,
      computable: r.computable,
    })),
    points: project.points.map((pt) => ({
      id: pt.id,
      name: pt.name,
      value: pt.value,
    })),
    sprints: (project.milestones ?? []).map((ms) => ({
      id: ms.id,
      name: ms.name,
      closed: Boolean(ms.closed),
    })),
    swimlanes: (project.swimlanes ?? []).map((sw) => ({
      id: sw.id,
      name: sw.name,
    })),
    references: [],
  };

  return { story, metadata };
}

function toTaigaDetailPatchPayload(
  patch: DetailStoryPatch,
  version: number
): Record<string, unknown> {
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

function mapUpdatedStoryDto(raw: WorkspaceUserStoryDto, previous: StoryDetail): StoryDetail {
  return {
    ...previous,
    id: raw.id,
    ref: raw.ref,
    subject: raw.subject,
    description: raw.description ?? previous.description,
    statusId: raw.status,
    assignedTo: raw.assigned_to ?? null,
    milestoneId: raw.milestone ?? null,
    swimlaneId: raw.swimlane ?? null,
    points: raw.points ?? {},
    tags: normalizeTags(raw.tags),
    isBlocked: Boolean(raw.is_blocked),
    blockedNote: raw.blocked_note ?? '',
    version: raw.version,
  };
}

export function createClientStoryDetailAdapter(
  client: KyInstance,
  meta: ProjectMetadataCacheEntry,
  currentAuthor?: { id: number; username: string; fullName: string; avatarUrl?: string | null }
): StoryDetailAdapter {
  const taskStatuses = meta.project.task_statuses ?? [];
  const defaultOpenTaskStatusId =
    meta.project.default_task_status ??
    taskStatuses.find((st) => !st.is_closed)?.id ??
    taskStatuses[0]?.id;
  const defaultClosedTaskStatusId =
    taskStatuses.find((st) => st.is_closed)?.id ?? taskStatuses[taskStatuses.length - 1]?.id;

  const fetchLatest = async (previous: StoryDetail): Promise<StoryDetail> => {
    const raw = WorkspaceUserStoryDtoSchema.parse(
      await client.get(`userstories/${previous.id}`).json<unknown>()
    );
    return mapUpdatedStoryDto(raw, previous);
  };

  return {
    async patchStory(
      story: StoryDetail,
      baseSnapshot: StoryDetail,
      localPatch: DetailStoryPatch
    ): Promise<StoryMutationResult> {
      try {
        const raw = WorkspaceUserStoryDtoSchema.parse(
          await client
            .patch(`userstories/${story.id}`, {
              json: toTaigaDetailPatchPayload(localPatch, story.version),
            })
            .json<unknown>()
        );
        return {
          story: mapUpdatedStoryDto(raw, story),
          rebasedFields: [],
        };
      } catch (error) {
        if (!(error instanceof HTTPError)) throw error;
        const errorBody = await readKyErrorBody(error);
        if (!isOccConflictResponse(error.response.status, errorBody)) {
          throw error;
        }

        const latestServer = await fetchLatest(baseSnapshot);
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

        const retryRaw = WorkspaceUserStoryDtoSchema.parse(
          await client
            .patch(`userstories/${story.id}`, {
              json: toTaigaDetailPatchPayload(localPatch, latestServer.version),
            })
            .json<unknown>()
        );
        return {
          story: mapUpdatedStoryDto(retryRaw, latestServer),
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

      const raw = await client.post('userstories/attachments', { body: formData }).json<unknown>();
      const parsed = WorkspaceAttachmentDtoSchema.parse(raw);
      return {
        id: parsed.id,
        name: parsed.name,
        url: parsed.url,
        size: parsed.size ?? 0,
      };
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
            ...(defaultOpenTaskStatusId !== undefined ? { status: defaultOpenTaskStatusId } : {}),
          },
        })
        .json<unknown>();
      const parsed = WorkspaceTaskDtoSchema.parse(raw);
      return {
        id: parsed.id,
        ref: parsed.ref,
        subject: parsed.subject,
        statusId: parsed.status,
        statusName: parsed.status_extra_info?.name ?? 'Open',
        isClosed: Boolean(parsed.is_closed ?? parsed.status_extra_info?.is_closed),
        assignedTo: parsed.assigned_to ?? null,
        version: parsed.version,
      };
    },

    async toggleTask(task: StoryTask, isClosed: boolean): Promise<StoryTask> {
      const targetStatus = isClosed ? defaultClosedTaskStatusId : defaultOpenTaskStatusId;
      if (targetStatus === undefined) {
        throw new Error('Project has no configured task statuses.');
      }
      const raw = await client
        .patch(`tasks/${task.id}`, {
          json: {
            status: targetStatus,
            version: task.version,
          },
        })
        .json<unknown>();
      const parsed = WorkspaceTaskDtoSchema.parse(raw);
      return {
        id: parsed.id,
        ref: parsed.ref,
        subject: parsed.subject,
        statusId: parsed.status,
        statusName: parsed.status_extra_info?.name ?? task.statusName,
        isClosed: Boolean(parsed.is_closed ?? parsed.status_extra_info?.is_closed ?? isClosed),
        assignedTo: parsed.assigned_to ?? null,
        version: parsed.version,
      };
    },

    async addComment(story: StoryDetail, body: string): Promise<StoryCommentResult> {
      const buildResult = (version: number): StoryCommentResult => ({
        comment: {
          id: `comment-${version}-${Date.now()}`,
          author: {
            id: currentAuthor?.id ?? 0,
            username: currentAuthor?.username ?? 'you',
            fullName: currentAuthor?.fullName ?? 'You',
            avatarUrl: currentAuthor?.avatarUrl ?? null,
          },
          body,
          createdAt: new Date().toISOString(),
        },
        version,
      });

      try {
        const raw = WorkspaceUserStoryDtoSchema.parse(
          await client
            .patch(`userstories/${story.id}`, {
              json: { comment: body, version: story.version },
            })
            .json<unknown>()
        );
        return buildResult(raw.version);
      } catch (error) {
        if (!(error instanceof HTTPError)) throw error;
        const errBody = await readKyErrorBody(error);
        if (!isOccConflictResponse(error.response.status, errBody)) {
          throw error;
        }
        const latest = await fetchLatest(story);
        const retryRaw = WorkspaceUserStoryDtoSchema.parse(
          await client
            .patch(`userstories/${story.id}`, {
              json: { comment: body, version: latest.version },
            })
            .json<unknown>()
        );
        return buildResult(retryRaw.version);
      }
    },
  };
}

export function createClientEpicsAdapter(
  client: KyInstance,
  onChanged?: () => void
): EpicsDataAdapter {
  return {
    async createEpic(input: EpicCreateInput): Promise<Epic> {
      const raw = await client
        .post('epics', { json: buildCreateEpicPayload(input) })
        .json<unknown>();
      const created = mapDtoToEpic(TaigaEpicDtoSchema.parse(raw));
      onChanged?.();
      return created;
    },

    async fetchLatestEpic(epicId: number): Promise<Epic> {
      const relPath = buildRelatedUserStoriesPath(epicId).replace(/^\/api\/v1\//, '');
      const [rawEpic, linksData] = await Promise.all([
        client.get(`epics/${epicId}`).json<unknown>(),
        fetchGuardedOptionalCollection<RelatedUserStoryLink>(
          client,
          relPath,
          {},
          RelatedUserStoryLinkSchema
        ),
      ]);
      const storyIds = linksData.map((l) => l.user_story);
      return mapDtoToEpic(TaigaEpicDtoSchema.parse(rawEpic), storyIds);
    },

    async patchEpic(
      epicId: number,
      patch: EpicPatch,
      expectedVersion: number,
      baseSnapshot: Epic
    ): Promise<Epic> {
      try {
        const raw = await client
          .patch(`epics/${epicId}`, { json: buildPatchEpicPayload(patch, expectedVersion) })
          .json<unknown>();
        const updated = mapDtoToEpic(TaigaEpicDtoSchema.parse(raw), baseSnapshot.relatedStoryIds);
        onChanged?.();
        return updated;
      } catch (error) {
        if (error instanceof HTTPError) {
          const errBody = await readKyErrorBody(error);
          if (isTaigaOccHttpError(error.response.status, errBody)) {
            const latestDto = TaigaEpicDtoSchema.parse(
              await client.get(`epics/${epicId}`).json<unknown>()
            );
            const latestServer = mapDtoToEpic(latestDto, baseSnapshot.relatedStoryIds);
            const diff = computeThreeWayOccDiff(baseSnapshot, patch, latestServer);
            const conflictError: EpicOccConflictError = {
              kind: 'OCC_CONFLICT',
              epicId,
              localVersion: expectedVersion,
              serverVersion: latestServer.version,
              baseSnapshot,
              localPatch: patch,
              latestServer,
              overlappingKeys: diff.overlappingKeys,
            };
            throw conflictError;
          }
        }
        throw error;
      }
    },

    async linkUserStory(epicId: number, userStoryId: number): Promise<void> {
      await client.post(`epics/${epicId}/related_userstories`, {
        json: { epic: epicId, user_story: userStoryId },
      });
      onChanged?.();
    },

    async unlinkUserStory(epicId: number, userStoryId: number): Promise<void> {
      await client.delete(`epics/${epicId}/related_userstories/${userStoryId}`);
      onChanged?.();
    },
  };
}
