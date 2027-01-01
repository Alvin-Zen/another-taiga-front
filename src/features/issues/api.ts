import { HTTPError, type KyInstance } from 'ky';
import { z } from 'zod';
import { fetchAllGuarded, fetchPaginated, IssueSchema, type Issue } from '../../api';
import type { ProjectMetadataCacheEntry } from '../projects';
import {
  IssueOccConflictError,
  type IssueAttributeOption,
  type IssueComment,
  type IssueCreateInput,
  type IssueItem,
  type IssuePatch,
  type IssuesProject,
} from './types';

const HistoryEntrySchema = z
  .object({
    id: z.union([z.string(), z.number()]),
    comment: z.string().nullable().optional(),
    delete_comment_date: z.string().nullable().optional(),
    created_at: z.string().optional(),
    user: z
      .object({
        name: z.string().optional(),
        username: z.string().optional(),
        photo: z.string().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

function mapAttrMap(items: readonly IssueAttributeOption[]): Map<number, IssueAttributeOption> {
  const map = new Map<number, IssueAttributeOption>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return map;
}

function normalizeTagNames(tags: Issue['tags']): string[] {
  if (!tags || !Array.isArray(tags)) return [];
  const names: string[] = [];
  for (const tag of tags) {
    if (typeof tag === 'string') {
      names.push(tag);
    } else if (Array.isArray(tag) && typeof tag[0] === 'string') {
      names.push(tag[0]);
    }
  }
  return names;
}

export function buildIssuesProject(
  projectMeta: ProjectMetadataCacheEntry,
  milestones: { id: number; name: string; closed?: boolean }[] = []
): IssuesProject {
  const project = projectMeta.project;
  const mapAttrs = (
    raw?: { id: number; name: string; order?: number; color?: string | null; is_closed?: boolean }[]
  ): IssueAttributeOption[] =>
    (raw ?? [])
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((item) => ({
        id: item.id,
        name: item.name,
        color: item.color ?? null,
        order: item.order,
        isClosed: item.is_closed,
      }));

  const statuses = mapAttrs(project.issue_statuses);
  const types = mapAttrs(project.issue_types);
  const priorities = mapAttrs(project.priorities);
  const severities = mapAttrs(project.severities);

  return {
    id: project.id,
    slug: project.slug,
    name: project.name,
    isIssuesActivated: Boolean(project.is_issues_activated),
    statuses,
    types,
    priorities,
    severities,
    members: project.members.map((member) => ({
      id: member.id,
      fullName: member.full_name_display || member.full_name || member.username || `#${member.id}`,
      photo: member.photo ?? null,
    })),
    milestones: milestones.map((m) => ({
      id: m.id,
      name: m.name,
      closed: Boolean(m.closed),
    })),
    defaultStatusId: project.default_issue_status ?? statuses[0]?.id ?? null,
    defaultTypeId: project.default_issue_type ?? types[0]?.id ?? null,
    defaultPriorityId: project.default_priority ?? priorities[0]?.id ?? null,
    defaultSeverityId: project.default_severity ?? severities[0]?.id ?? null,
  };
}

export function mapIssueDtoToItem(dto: Issue, project: IssuesProject): IssueItem {
  const statusMap = mapAttrMap(project.statuses);
  const typeMap = mapAttrMap(project.types);
  const priorityMap = mapAttrMap(project.priorities);
  const severityMap = mapAttrMap(project.severities);

  const statusAttr = dto.status !== undefined ? statusMap.get(dto.status) : undefined;
  const typeAttr = dto.type != null ? typeMap.get(dto.type) : undefined;
  const priorityAttr = dto.priority != null ? priorityMap.get(dto.priority) : undefined;
  const severityAttr = dto.severity != null ? severityMap.get(dto.severity) : undefined;

  const assignedMember =
    dto.assigned_to != null ? project.members.find((m) => m.id === dto.assigned_to) : undefined;

  const assignedName =
    dto.assigned_to_extra_info?.full_name_display ??
    dto.assigned_to_extra_info?.full_name ??
    assignedMember?.fullName ??
    null;
  const ownerName =
    dto.owner_extra_info?.full_name_display ?? dto.owner_extra_info?.full_name ?? null;

  return {
    id: dto.id,
    ref: dto.ref,
    project: dto.project ?? project.id,
    subject: dto.subject,
    description: dto.description ?? '',
    version: dto.version,
    statusId: dto.status ?? null,
    statusName: dto.status_extra_info?.name ?? statusAttr?.name ?? 'Open',
    statusColor: dto.status_extra_info?.color ?? statusAttr?.color ?? '#70728f',
    isClosed: dto.is_closed ?? dto.status_extra_info?.is_closed ?? Boolean(statusAttr?.isClosed),
    typeId: dto.type ?? null,
    typeName: typeAttr?.name ?? null,
    typeColor: typeAttr?.color ?? null,
    priorityId: dto.priority ?? null,
    priorityName: priorityAttr?.name ?? null,
    priorityColor: priorityAttr?.color ?? null,
    severityId: dto.severity ?? null,
    severityName: severityAttr?.name ?? null,
    severityColor: severityAttr?.color ?? null,
    milestoneId: dto.milestone ?? null,
    assignedToId: dto.assigned_to ?? null,
    assignedToName: typeof assignedName === 'string' ? assignedName : null,
    assignedToPhoto:
      typeof dto.assigned_to_extra_info?.photo === 'string'
        ? dto.assigned_to_extra_info.photo
        : (assignedMember?.photo ?? null),
    ownerName: typeof ownerName === 'string' ? ownerName : null,
    isBlocked: Boolean(dto.is_blocked),
    blockedNote: dto.blocked_note ?? '',
    tags: normalizeTagNames(dto.tags),
    createdDate: dto.created_date,
    modifiedDate: dto.modified_date,
  };
}

export async function fetchProjectIssues(
  apiClient: KyInstance,
  projectId: number
): Promise<Issue[]> {
  const result = await fetchAllGuarded<Issue>({
    fetchPage: (page) =>
      fetchPaginated(
        apiClient.get('issues', {
          searchParams: { project: String(projectId), page: String(page) },
        }),
        IssueSchema
      ),
    fetchUnpaginated: async () => {
      const raw = await apiClient
        .get('issues', {
          searchParams: { project: String(projectId) },
          headers: { 'x-disable-pagination': 'true' },
        })
        .json<unknown>();
      return z.array(IssueSchema).parse(raw);
    },
  });
  return result.items;
}

export async function fetchIssueByRef(
  apiClient: KyInstance,
  projectId: number,
  ref: number
): Promise<Issue> {
  const raw = await apiClient
    .get('issues/by_ref', {
      searchParams: { project: String(projectId), ref: String(ref) },
    })
    .json<unknown>();
  return IssueSchema.parse(raw);
}

export async function fetchIssueById(apiClient: KyInstance, issueId: number): Promise<Issue> {
  const raw = await apiClient.get(`issues/${issueId}`).json<unknown>();
  return IssueSchema.parse(raw);
}

export async function fetchIssueComments(
  apiClient: KyInstance,
  issueId: number
): Promise<IssueComment[]> {
  const raw = await apiClient
    .get(`history/issue/${issueId}`, {
      searchParams: { type: 'comment' },
    })
    .json<unknown>();
  const entries = z.array(HistoryEntrySchema).parse(raw);
  return entries
    .filter((entry) => !entry.delete_comment_date && typeof entry.comment === 'string' && entry.comment.trim().length > 0)
    .map((entry) => ({
      id: String(entry.id),
      authorName: entry.user?.name || entry.user?.username || 'Member',
      authorPhoto: entry.user?.photo ?? null,
      comment: entry.comment ?? '',
      createdAt: entry.created_at ?? '',
    }));
}

export async function createIssue(
  apiClient: KyInstance,
  input: IssueCreateInput
): Promise<Issue> {
  const payload: Record<string, unknown> = {
    project: input.project,
    subject: input.subject.trim(),
  };
  if (input.description !== undefined) payload.description = input.description;
  if (input.status !== undefined && input.status !== null) payload.status = input.status;
  if (input.type !== undefined && input.type !== null) payload.type = input.type;
  if (input.priority !== undefined && input.priority !== null) payload.priority = input.priority;
  if (input.severity !== undefined && input.severity !== null) payload.severity = input.severity;
  if (input.assignedTo !== undefined) payload.assigned_to = input.assignedTo;
  if (input.milestone !== undefined) payload.milestone = input.milestone;

  const raw = await apiClient.post('issues', { json: payload }).json<unknown>();
  return IssueSchema.parse(raw);
}

function buildIssuePatchBody(patch: IssuePatch): Record<string, unknown> {
  const body: Record<string, unknown> = { version: patch.version };
  if (patch.subject !== undefined) body.subject = patch.subject;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.type !== undefined) body.type = patch.type;
  if (patch.priority !== undefined) body.priority = patch.priority;
  if (patch.severity !== undefined) body.severity = patch.severity;
  if (patch.assignedTo !== undefined) body.assigned_to = patch.assignedTo;
  if (patch.milestone !== undefined) body.milestone = patch.milestone;
  if (patch.isBlocked !== undefined) body.is_blocked = patch.isBlocked;
  if (patch.blockedNote !== undefined) body.blocked_note = patch.blockedNote;
  return body;
}

export async function patchIssue(
  apiClient: KyInstance,
  issueId: number,
  patch: IssuePatch,
  project: IssuesProject
): Promise<IssueItem> {
  try {
    const raw = await apiClient
      .patch(`issues/${issueId}`, { json: buildIssuePatchBody(patch) })
      .json<unknown>();
    return mapIssueDtoToItem(IssueSchema.parse(raw), project);
  } catch (error) {
    if (error instanceof HTTPError && error.response.status === 400) {
      const text = await error.response.clone().text();
      if (/version/i.test(text)) {
        const latest = await fetchIssueById(apiClient, issueId);
        throw new IssueOccConflictError(
          patch.version,
          mapIssueDtoToItem(latest, project),
          patch
        );
      }
    }
    throw error;
  }
}

export async function postIssueComment(
  apiClient: KyInstance,
  issueId: number,
  version: number,
  comment: string
): Promise<Issue> {
  const raw = await apiClient
    .patch(`issues/${issueId}`, {
      json: { version, comment },
    })
    .json<unknown>();
  return IssueSchema.parse(raw);
}

export async function deleteIssue(apiClient: KyInstance, issueId: number): Promise<void> {
  await apiClient.delete(`issues/${issueId}`);
}
