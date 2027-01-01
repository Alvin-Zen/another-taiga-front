import { useQuery } from '@tanstack/react-query';
import ky, { type KyInstance } from 'ky';
import { z } from 'zod';
import { normalizeApiBaseUrl } from '../auth/authApi';
import type { WorkspaceSearch } from './searchSchema';

export const FilterStatusOptionSchema = z.object({
  id: z.number(),
  name: z.string(),
  color: z.string().nullable().optional(),
  count: z.number().int().nonnegative().default(0),
  order: z.number().optional(),
});

export const FilterAssigneeOptionSchema = z.object({
  id: z.number().nullable(),
  full_name: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? 'Unassigned'),
  count: z.number().int().nonnegative().default(0),
  photo: z.string().nullable().optional(),
});

export const FilterEpicOptionSchema = z
  .object({
    id: z.number().nullable(),
    ref: z.number().nullable().optional(),
    name: z.string().nullable().optional(),
    subject: z.string().nullable().optional(),
    color: z.string().nullable().optional(),
    count: z.number().int().nonnegative().default(0),
  })
  .transform(
    (
      epic
    ): {
      id: number | null;
      ref?: number | null;
      name: string;
      color?: string | null;
      count: number;
    } => ({
      id: epic.id,
      ...(epic.ref !== undefined ? { ref: epic.ref } : {}),
      name: epic.name ?? epic.subject ?? (epic.ref ? `#${epic.ref}` : 'No epic'),
      ...(epic.color !== undefined ? { color: epic.color } : {}),
      count: epic.count,
    })
  );

export const FilterSwimlaneOptionSchema = z.object({
  id: z.number().nullable(),
  name: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? 'Default'),
  count: z.number().int().nonnegative().default(0),
  order: z.number().optional(),
});

export const FilterMilestoneOptionSchema = z.object({
  id: z.number().nullable(),
  name: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? 'No sprint'),
  count: z.number().int().nonnegative().default(0),
  closed: z.boolean().optional(),
});

const nullableFilterArray = <T extends z.ZodTypeAny>(item: T) =>
  z
    .array(item)
    .nullable()
    .optional()
    .transform((value): z.output<T>[] => value ?? []);

/**
 * Zod schema for Taiga 6 `GET /api/v1/userstories/filters_data?project=<id>`.
 * Tolerates optional/missing/null fields across Taiga 6 minor versions.
 */
export const UserStoryFiltersDataSchema = z.object({
  statuses: nullableFilterArray(FilterStatusOptionSchema),
  assigned_to: nullableFilterArray(FilterAssigneeOptionSchema),
  epics: nullableFilterArray(FilterEpicOptionSchema),
  swimlanes: nullableFilterArray(FilterSwimlaneOptionSchema),
  milestones: nullableFilterArray(FilterMilestoneOptionSchema),
});

export type FilterStatusOption = z.infer<typeof FilterStatusOptionSchema>;
export type FilterAssigneeOption = z.infer<typeof FilterAssigneeOptionSchema>;
export type FilterEpicOption = z.infer<typeof FilterEpicOptionSchema>;
export type FilterSwimlaneOption = z.infer<typeof FilterSwimlaneOptionSchema>;
export type FilterMilestoneOption = z.infer<typeof FilterMilestoneOptionSchema>;
export type UserStoryFiltersData = z.infer<typeof UserStoryFiltersDataSchema>;

export interface FetchFiltersDataParams {
  apiBaseUrl: string;
  projectId: number;
  authToken?: string | null;
  apiClient?: KyInstance;
}

export async function fetchUserStoryFiltersData({
  apiBaseUrl,
  projectId,
  authToken,
  apiClient,
}: FetchFiltersDataParams): Promise<UserStoryFiltersData> {
  const raw = apiClient
    ? await apiClient
        .get('userstories/filters_data', {
          searchParams: { project: String(projectId) },
        })
        .json<unknown>()
    : await ky
        .get(`${normalizeApiBaseUrl(apiBaseUrl)}/userstories/filters_data`, {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          searchParams: { project: String(projectId) },
          timeout: 15_000,
        })
        .json<unknown>();

  return UserStoryFiltersDataSchema.parse(raw);
}

export interface UseFiltersDataOptions {
  apiBaseUrl: string;
  projectId?: number | null;
  authToken?: string | null;
  enabled?: boolean;
  apiClient?: KyInstance;
}

export function useFiltersData({
  apiBaseUrl,
  projectId,
  authToken,
  enabled = true,
  apiClient,
}: UseFiltersDataOptions) {
  return useQuery({
    queryKey: ['userstories', 'filters_data', apiBaseUrl, projectId],
    queryFn: () => {
      if (typeof projectId !== 'number' || !Number.isFinite(projectId)) {
        throw new Error('projectId is required for filters_data');
      }
      return fetchUserStoryFiltersData({
        apiBaseUrl,
        projectId,
        authToken,
        apiClient,
      });
    },
    enabled: Boolean(enabled && typeof projectId === 'number' && Number.isFinite(projectId)),
    staleTime: 60_000,
  });
}

export interface FilterableStory {
  ref: number;
  subject: string;
  statusId?: number | null;
  assignedToId?: number | null;
  assigneeId?: number | null;
  epicId?: number | null;
  epicIds?: readonly number[];
  swimlaneId?: number | null;
  milestoneId?: number | null;
  milestone?: number | null;
}

function parseFilterId(raw?: string): number | 'null' | null {
  if (!raw) return null;
  if (raw === 'null' || raw === 'none') return 'null';
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Matches a single story against the Zod-validated `WorkspaceSearch` URL params.
 */
export function matchesStoryFilter(story: FilterableStory, search: WorkspaceSearch): boolean {
  if (search.q && search.q.trim().length > 0) {
    const query = search.q.trim().toLowerCase();
    const refText = `#${story.ref}`;
    const matchesQuery =
      story.subject.toLowerCase().includes(query) ||
      String(story.ref).includes(query) ||
      refText.includes(query);
    if (!matchesQuery) return false;
  }

  const statusFilter = parseFilterId(search.status);
  if (typeof statusFilter === 'number' && story.statusId !== statusFilter) {
    return false;
  }

  const assigneeFilter = parseFilterId(search.assignee);
  const storyAssignee = story.assignedToId ?? story.assigneeId ?? null;
  if (assigneeFilter === 'null' && storyAssignee !== null) return false;
  if (typeof assigneeFilter === 'number' && storyAssignee !== assigneeFilter) return false;

  const epicFilter = parseFilterId(search.epic);
  if (epicFilter === 'null') {
    const hasEpic =
      (story.epicId !== null && story.epicId !== undefined) ||
      (story.epicIds !== undefined && story.epicIds.length > 0);
    if (hasEpic) return false;
  } else if (typeof epicFilter === 'number') {
    const matchesSingle = story.epicId === epicFilter;
    const matchesList = story.epicIds?.includes(epicFilter) ?? false;
    if (!matchesSingle && !matchesList) return false;
  }

  const swimlaneFilter = parseFilterId(search.swimlane);
  const storySwimlane = story.swimlaneId ?? null;
  if (swimlaneFilter === 'null' && storySwimlane !== null) return false;
  if (typeof swimlaneFilter === 'number' && storySwimlane !== swimlaneFilter) return false;

  const milestoneFilter = parseFilterId(search.milestone);
  const storyMilestone = story.milestoneId ?? story.milestone ?? null;
  if (milestoneFilter === 'null' && storyMilestone !== null) return false;
  if (typeof milestoneFilter === 'number' && storyMilestone !== milestoneFilter) return false;

  return true;
}

export function filterStoriesBySearch<T extends FilterableStory>(
  stories: readonly T[],
  search: WorkspaceSearch
): T[] {
  return stories.filter((story) => matchesStoryFilter(story, search));
}
