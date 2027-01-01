import { useQuery } from '@tanstack/react-query';
import type { KyInstance } from 'ky';
import {
  buildProjectMetadataDictionary,
  fetchProjectBySlug,
  fetchProjectsList,
} from './projectsApi';
import type { ProjectMetadataCacheEntry, ProjectSummary } from './types';

export const PROJECT_QUERY_STALE_TIME_MS = 5 * 60_000;

export function getProjectBySlugQueryKey(slug: string) {
  return ['projects', 'by-slug', slug] as const;
}

export function getProjectsListQueryKey(memberId?: number | null) {
  return ['projects', 'list', memberId ?? 'all'] as const;
}

export interface UseProjectsOptions {
  apiBaseUrl: string;
  authToken?: string | null;
  memberId?: number | null;
  enabled?: boolean;
  apiClient?: KyInstance;
}

export function useProjects({
  apiBaseUrl,
  authToken,
  memberId,
  enabled = true,
  apiClient,
}: UseProjectsOptions) {
  return useQuery<ProjectSummary[], Error>({
    queryKey: getProjectsListQueryKey(memberId),
    queryFn: () => fetchProjectsList(apiBaseUrl, authToken, memberId, apiClient),
    staleTime: PROJECT_QUERY_STALE_TIME_MS,
    enabled: enabled && Boolean(apiBaseUrl),
  });
}

export interface UseProjectBySlugOptions {
  apiBaseUrl: string;
  slug: string | undefined;
  authToken?: string | null;
  enabled?: boolean;
  apiClient?: KyInstance;
}

/**
 * Hot-caches project metadata dictionary (`pointsById`, `statusesById`, `membersById`,
 * `computableRoles`) in TanStack Query keyed by project slug.
 */
export function useProjectBySlug({
  apiBaseUrl,
  slug,
  authToken,
  enabled = true,
  apiClient,
}: UseProjectBySlugOptions) {
  return useQuery<ProjectMetadataCacheEntry, Error>({
    queryKey: getProjectBySlugQueryKey(slug ?? ''),
    queryFn: async () => {
      const detail = await fetchProjectBySlug(apiBaseUrl, slug!, authToken, apiClient);
      return buildProjectMetadataDictionary(detail);
    },
    staleTime: PROJECT_QUERY_STALE_TIME_MS,
    enabled: enabled && Boolean(apiBaseUrl) && Boolean(slug),
  });
}
