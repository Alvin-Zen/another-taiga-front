import { z } from 'zod';

export const ProjectRoleSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    slug: z.string(),
    order: z.number().optional(),
    computable: z.boolean().default(false),
  })
  .passthrough();

export const ProjectPointSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    value: z.number().nullable(),
    order: z.number().optional(),
  })
  .passthrough();

export const ProjectStatusSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    slug: z.string().optional(),
    order: z.number().optional(),
    color: z.string().optional(),
    is_closed: z.boolean().optional(),
    is_archived: z.boolean().optional(),
    wip_limit: z.number().nullable().optional(),
  })
  .passthrough();

export const ProjectSwimlaneSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    order: z.number().optional(),
  })
  .passthrough();

export const ProjectMilestoneSummarySchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    slug: z.string(),
    closed: z.boolean().optional().default(false),
  })
  .passthrough();

export const ProjectMemberSchema = z
  .object({
    id: z.number().int(),
    username: z.string().optional(),
    full_name: z.string().optional(),
    full_name_display: z.string().optional(),
    photo: z.string().nullable().optional(),
    color: z.string().optional(),
    role: z.number().optional(),
    role_name: z.string().optional(),
  })
  .passthrough();

const nullableStringDefaultEmpty = z
  .string()
  .nullable()
  .optional()
  .transform((value) => value ?? '');

const nullableOptionalArray = <T extends z.ZodTypeAny>(item: T) =>
  z
    .array(item)
    .nullable()
    .optional()
    .transform((value): z.output<T>[] | undefined => value ?? undefined);

const nullableDefaultEmptyArray = <T extends z.ZodTypeAny>(item: T) =>
  z
    .array(item)
    .nullable()
    .optional()
    .transform((value): z.output<T>[] => value ?? []);

export const ProjectSummarySchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    slug: z.string(),
    description: nullableStringDefaultEmpty,
    logo_small_url: z.string().nullable().optional(),
    is_kanban_activated: z.boolean().default(true),
    is_backlog_activated: z.boolean().default(true),
    is_epics_activated: z.boolean().default(false),
    is_issues_activated: z.boolean().default(false),
    is_wiki_activated: z.boolean().default(false),
  })
  .passthrough();

export const ProjectIssueAttributeSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    order: z.number().optional(),
    color: z.string().nullable().optional(),
    is_closed: z.boolean().optional(),
  })
  .passthrough();

export const ProjectDetailSchema = ProjectSummarySchema.extend({
  roles: nullableDefaultEmptyArray(ProjectRoleSchema),
  points: nullableDefaultEmptyArray(ProjectPointSchema),
  us_statuses: nullableDefaultEmptyArray(ProjectStatusSchema),
  epic_statuses: nullableOptionalArray(ProjectStatusSchema),
  task_statuses: nullableOptionalArray(ProjectStatusSchema),
  issue_statuses: nullableOptionalArray(ProjectIssueAttributeSchema),
  issue_types: nullableOptionalArray(ProjectIssueAttributeSchema),
  priorities: nullableOptionalArray(ProjectIssueAttributeSchema),
  severities: nullableOptionalArray(ProjectIssueAttributeSchema),
  swimlanes: nullableOptionalArray(ProjectSwimlaneSchema),
  milestones: nullableOptionalArray(ProjectMilestoneSummarySchema),
  members: nullableDefaultEmptyArray(ProjectMemberSchema),
  default_swimlane: z.number().int().nullable().optional(),
  default_us_status: z.number().int().nullable().optional(),
  default_task_status: z.number().int().nullable().optional(),
  default_epic_status: z.number().int().nullable().optional(),
  default_issue_status: z.number().int().nullable().optional(),
  default_issue_type: z.number().int().nullable().optional(),
  default_priority: z.number().int().nullable().optional(),
  default_severity: z.number().int().nullable().optional(),
  default_points: z.number().int().nullable().optional(),
}).passthrough();

export type ProjectRole = z.infer<typeof ProjectRoleSchema>;
export type ProjectPoint = z.infer<typeof ProjectPointSchema>;
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;
export type ProjectIssueAttribute = z.infer<typeof ProjectIssueAttributeSchema>;
export type ProjectSwimlane = z.infer<typeof ProjectSwimlaneSchema>;
export type ProjectMilestoneSummary = z.infer<typeof ProjectMilestoneSummarySchema>;
export type ProjectMember = z.infer<typeof ProjectMemberSchema>;
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;
export type ProjectDetail = z.infer<typeof ProjectDetailSchema>;

export interface ProjectMetadataCacheEntry {
  project: ProjectDetail;
  pointsById: Record<string, ProjectPoint>;
  statusesById: Record<string, ProjectStatus>;
  membersById: Record<string, ProjectMember>;
  computableRoles: ProjectRole[];
}
