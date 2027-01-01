import { z } from 'zod';
import { TaigaIdSchema } from './common';

export const ProjectRoleSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    slug: z.string(),
    order: z.number().int().optional(),
    computable: z.boolean(),
    permissions: z.array(z.string()).optional(),
    project_id: TaigaIdSchema.optional(),
  })
  .passthrough();

export type ProjectRole = z.infer<typeof ProjectRoleSchema>;

export const PointOptionSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    order: z.number().int().optional(),
    value: z.number().nullable(),
    project_id: TaigaIdSchema.optional(),
  })
  .passthrough();

export type PointOption = z.infer<typeof PointOptionSchema>;

/**
 * Accepts either Taiga 6's array form of `points` (`PointOption[]`) or a keyed
 * dictionary mapping point IDs to point option objects / numeric values.
 */
export const ProjectPointsSchema = z.union([
  z.array(PointOptionSchema),
  z.record(z.string(), z.union([PointOptionSchema, z.number(), z.null()])),
]);

export type ProjectPoints = z.infer<typeof ProjectPointsSchema>;

export const UsStatusSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    slug: z.string(),
    order: z.number().int().optional(),
    is_closed: z.boolean(),
    is_archived: z.boolean().optional(),
    color: z.string(),
    wip_limit: z.number().int().nullable().optional(),
    project_id: TaigaIdSchema.optional(),
  })
  .passthrough();

export type UsStatus = z.infer<typeof UsStatusSchema>;

export const SwimlaneSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    order: z.number().int().optional(),
    project_id: TaigaIdSchema.optional(),
  })
  .passthrough();

export type Swimlane = z.infer<typeof SwimlaneSchema>;

export const ProjectMemberSchema = z
  .object({
    id: TaigaIdSchema,
    username: z.string(),
    full_name: z.string().optional(),
    full_name_display: z.string().optional(),
    photo: z.string().nullable().optional(),
    color: z.string().optional(),
    role: TaigaIdSchema.optional(),
    role_name: z.string().optional(),
    is_active: z.boolean().optional(),
  })
  .passthrough();

export type ProjectMember = z.infer<typeof ProjectMemberSchema>;

export const TagsColorsSchema = z.record(z.string(), z.string().nullable());

export type TagsColors = z.infer<typeof TagsColorsSchema>;

export const IssueAttributeSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    order: z.number().int().optional(),
    color: z.string().nullable().optional(),
    is_closed: z.boolean().optional(),
    project_id: TaigaIdSchema.optional(),
  })
  .passthrough();

export type IssueAttribute = z.infer<typeof IssueAttributeSchema>;

/**
 * Core DTO returned by `GET /api/v1/projects/by_slug?slug=<slug>`.
 */
export const ProjectBySlugSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    slug: z.string(),
    description: z.string().optional(),
    version: z.number().int().optional(),
    is_private: z.boolean().optional(),
    is_backlog_activated: z.boolean().optional(),
    is_kanban_activated: z.boolean().optional(),
    is_epics_activated: z.boolean().optional(),
    is_issues_activated: z.boolean().optional(),
    default_swimlane: TaigaIdSchema.nullable().optional(),
    default_points: TaigaIdSchema.nullable().optional(),
    default_us_status: TaigaIdSchema.nullable().optional(),
    default_task_status: TaigaIdSchema.nullable().optional(),
    default_issue_status: TaigaIdSchema.nullable().optional(),
    default_issue_type: TaigaIdSchema.nullable().optional(),
    default_priority: TaigaIdSchema.nullable().optional(),
    default_severity: TaigaIdSchema.nullable().optional(),
    roles: z.array(ProjectRoleSchema),
    points: ProjectPointsSchema,
    us_statuses: z.array(UsStatusSchema),
    issue_statuses: z.array(IssueAttributeSchema).nullable().optional(),
    issue_types: z.array(IssueAttributeSchema).nullable().optional(),
    priorities: z.array(IssueAttributeSchema).nullable().optional(),
    severities: z.array(IssueAttributeSchema).nullable().optional(),
    swimlanes: z.array(SwimlaneSchema).nullable(),
    members: z.array(ProjectMemberSchema),
    tags_colors: TagsColorsSchema,
  })
  .passthrough();

export type ProjectBySlug = z.infer<typeof ProjectBySlugSchema>;

/**
 * Normalizes `ProjectBySlug.points` into a flat `pointId -> numeric value | null` lookup map.
 */
export function buildPointsValueMap(points: ProjectPoints): Record<string, number | null> {
  const map: Record<string, number | null> = {};
  if (Array.isArray(points)) {
    for (const option of points) {
      map[String(option.id)] = option.value;
    }
    return map;
  }
  for (const [key, entry] of Object.entries(points)) {
    if (entry === null || typeof entry === 'number') {
      map[key] = entry;
    } else {
      map[key] = entry.value;
    }
  }
  return map;
}
