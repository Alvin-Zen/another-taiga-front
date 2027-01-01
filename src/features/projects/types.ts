import { z } from 'zod';

export const ProjectRoleSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  slug: z.string(),
  order: z.number().optional(),
  computable: z.boolean().default(false),
});

export const ProjectPointSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  value: z.number().nullable(),
  order: z.number().optional(),
});

export const ProjectStatusSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  slug: z.string().optional(),
  order: z.number().optional(),
  color: z.string().optional(),
  is_closed: z.boolean().optional(),
  wip_limit: z.number().nullable().optional(),
});

export const ProjectMemberSchema = z.object({
  id: z.number().int(),
  username: z.string().optional(),
  full_name: z.string().optional(),
  full_name_display: z.string().optional(),
  photo: z.string().nullable().optional(),
  color: z.string().optional(),
  role: z.number().optional(),
  role_name: z.string().optional(),
});

export const ProjectSummarySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  slug: z.string(),
  description: z.string().default(''),
  logo_small_url: z.string().nullable().optional(),
  is_kanban_activated: z.boolean().default(true),
  is_backlog_activated: z.boolean().default(true),
  is_epics_activated: z.boolean().default(false),
  is_issues_activated: z.boolean().default(false),
  is_wiki_activated: z.boolean().default(false),
});

export const ProjectDetailSchema = ProjectSummarySchema.extend({
  roles: z.array(ProjectRoleSchema).default([]),
  points: z.array(ProjectPointSchema).default([]),
  us_statuses: z.array(ProjectStatusSchema).default([]),
  members: z.array(ProjectMemberSchema).default([]),
});

export type ProjectRole = z.infer<typeof ProjectRoleSchema>;
export type ProjectPoint = z.infer<typeof ProjectPointSchema>;
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;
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
