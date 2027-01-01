import { z } from 'zod';
import {
  TaigaIdSchema,
  TaigaStatusExtraInfoSchema,
  TaigaTagsSchema,
  TaigaUserExtraInfoSchema,
} from './common';

/**
 * Role-to-point-ID dictionary on a Taiga User Story (e.g. `{ "12": 3, "13": null }`).
 */
export const UserStoryPointsDictSchema = z.record(z.string(), TaigaIdSchema.nullable());

export type UserStoryPointsDict = z.infer<typeof UserStoryPointsDictSchema>;

export const UserStorySchema = z
  .object({
    id: TaigaIdSchema,
    ref: z.number().int(),
    project: TaigaIdSchema.optional(),
    subject: z.string(),
    description: z.string().optional(),
    description_html: z.string().optional(),
    version: z.number().int(),
    status: TaigaIdSchema.optional(),
    status_extra_info: TaigaStatusExtraInfoSchema.optional(),
    swimlane: TaigaIdSchema.nullable().optional(),
    milestone: TaigaIdSchema.nullable().optional(),
    milestone_slug: z.string().nullable().optional(),
    milestone_name: z.string().nullable().optional(),
    kanban_order: z.number().optional(),
    backlog_order: z.number().optional(),
    sprint_order: z.number().optional(),
    is_closed: z.boolean().optional(),
    is_blocked: z.boolean().optional(),
    blocked_note: z.string().optional(),
    assigned_to: TaigaIdSchema.nullable().optional(),
    assigned_to_extra_info: TaigaUserExtraInfoSchema.nullable().optional(),
    assigned_users: z.array(TaigaIdSchema).optional(),
    owner: TaigaIdSchema.nullable().optional(),
    owner_extra_info: TaigaUserExtraInfoSchema.nullable().optional(),
    tags: TaigaTagsSchema.nullable().optional(),
    points: UserStoryPointsDictSchema,
    total_points: z.number().nullable(),
    total_comments: z.number().int().nonnegative().optional(),
    total_attachments: z.number().int().nonnegative().optional(),
    due_date: z.string().nullable().optional(),
    created_date: z.string().optional(),
    modified_date: z.string().optional(),
  })
  .passthrough();

export type UserStory = z.infer<typeof UserStorySchema>;

export const TaskSchema = z
  .object({
    id: TaigaIdSchema,
    ref: z.number().int(),
    project: TaigaIdSchema.optional(),
    user_story: TaigaIdSchema.nullable().optional(),
    milestone: TaigaIdSchema.nullable().optional(),
    subject: z.string(),
    description: z.string().optional(),
    version: z.number().int(),
    status: TaigaIdSchema.optional(),
    status_extra_info: TaigaStatusExtraInfoSchema.optional(),
    us_order: z.number().optional(),
    taskboard_order: z.number().optional(),
    is_closed: z.boolean().optional(),
    is_blocked: z.boolean().optional(),
    blocked_note: z.string().optional(),
    is_iocaine: z.boolean().optional(),
    assigned_to: TaigaIdSchema.nullable().optional(),
    assigned_to_extra_info: TaigaUserExtraInfoSchema.nullable().optional(),
    owner: TaigaIdSchema.nullable().optional(),
    tags: TaigaTagsSchema.nullable().optional(),
    due_date: z.string().nullable().optional(),
    created_date: z.string().optional(),
    modified_date: z.string().optional(),
  })
  .passthrough();

export type Task = z.infer<typeof TaskSchema>;

export const MilestoneSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string(),
    slug: z.string(),
    project: TaigaIdSchema.optional(),
    estimated_start: z.string().nullable().optional(),
    estimated_finish: z.string().nullable().optional(),
    closed: z.boolean().optional(),
    total_points: z.number().nullable().optional(),
    closed_points: z.number().nullable().optional(),
    disponibility: z.number().nullable().optional(),
    order: z.number().int().optional(),
    user_stories: z.array(UserStorySchema).optional(),
    created_date: z.string().optional(),
    modified_date: z.string().optional(),
  })
  .passthrough();

export type Milestone = z.infer<typeof MilestoneSchema>;

export const EpicSchema = z
  .object({
    id: TaigaIdSchema,
    ref: z.number().int(),
    project: TaigaIdSchema.optional(),
    subject: z.string(),
    description: z.string().optional(),
    color: z.string().nullable().optional(),
    version: z.number().int(),
    status: TaigaIdSchema.optional(),
    status_extra_info: TaigaStatusExtraInfoSchema.optional(),
    epics_order: z.number().optional(),
    is_closed: z.boolean().optional(),
    is_blocked: z.boolean().optional(),
    blocked_note: z.string().optional(),
    assigned_to: TaigaIdSchema.nullable().optional(),
    assigned_to_extra_info: TaigaUserExtraInfoSchema.nullable().optional(),
    tags: TaigaTagsSchema.nullable().optional(),
    user_stories_counts: z
      .object({
        total: z.number().int().nonnegative().optional(),
        progress: z.number().nonnegative().optional(),
      })
      .passthrough()
      .optional(),
    created_date: z.string().optional(),
    modified_date: z.string().optional(),
  })
  .passthrough();

export type Epic = z.infer<typeof EpicSchema>;

export const IssueSchema = z
  .object({
    id: TaigaIdSchema,
    ref: z.number().int(),
    project: TaigaIdSchema.optional(),
    subject: z.string(),
    description: z.string().optional(),
    description_html: z.string().optional(),
    version: z.number().int(),
    status: TaigaIdSchema.optional(),
    status_extra_info: TaigaStatusExtraInfoSchema.optional(),
    type: TaigaIdSchema.nullable().optional(),
    priority: TaigaIdSchema.nullable().optional(),
    severity: TaigaIdSchema.nullable().optional(),
    milestone: TaigaIdSchema.nullable().optional(),
    is_closed: z.boolean().optional(),
    is_blocked: z.boolean().optional(),
    blocked_note: z.string().optional(),
    assigned_to: TaigaIdSchema.nullable().optional(),
    assigned_to_extra_info: TaigaUserExtraInfoSchema.nullable().optional(),
    owner: TaigaIdSchema.nullable().optional(),
    owner_extra_info: TaigaUserExtraInfoSchema.nullable().optional(),
    tags: TaigaTagsSchema.nullable().optional(),
    due_date: z.string().nullable().optional(),
    created_date: z.string().optional(),
    modified_date: z.string().optional(),
  })
  .passthrough();

export type Issue = z.infer<typeof IssueSchema>;

export const FilterOptionSchema = z
  .object({
    id: z.union([TaigaIdSchema, z.string(), z.null()]),
    name: z.string().optional(),
    color: z.string().nullable().optional(),
    count: z.number().int().nonnegative().optional(),
    order: z.number().int().optional(),
  })
  .passthrough();

export const FiltersDataSchema = z
  .object({
    statuses: z.array(FilterOptionSchema).optional(),
    assigned_to: z.array(FilterOptionSchema).optional(),
    assigned_users: z.array(FilterOptionSchema).optional(),
    owners: z.array(FilterOptionSchema).optional(),
    tags: z.array(z.union([FilterOptionSchema, z.tuple([z.string(), z.number().optional()])])).optional(),
    roles: z.array(FilterOptionSchema).optional(),
    epics: z.array(FilterOptionSchema).optional(),
    swimlanes: z.array(FilterOptionSchema).optional(),
  })
  .passthrough();

export type FilterOption = z.infer<typeof FilterOptionSchema>;
export type FiltersData = z.infer<typeof FiltersDataSchema>;
