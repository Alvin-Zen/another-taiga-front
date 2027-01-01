import ky, { type KyInstance } from 'ky';
import { z } from 'zod';
import { fetchAllGuarded, fetchPaginated } from '../../api';
import { deriveLegacyOrigin, normalizeApiBaseUrl } from '../auth/authApi';
import {
  ProjectDetailSchema,
  ProjectSummarySchema,
  type ProjectDetail,
  type ProjectMetadataCacheEntry,
  type ProjectSummary,
} from './types';

function buildAuthHeaders(authToken?: string | null): Record<string, string> {
  if (!authToken) return {};
  return { Authorization: `Bearer ${authToken}` };
}

export async function fetchProjectsList(
  apiBaseUrl: string,
  authToken?: string | null,
  memberId?: number | null,
  apiClient?: KyInstance
): Promise<ProjectSummary[]> {
  const searchParams: Record<string, string> = {};
  if (memberId && Number.isFinite(memberId)) {
    searchParams.member = String(memberId);
  }
  if (apiClient) {
    const guarded = await fetchAllGuarded<ProjectSummary>({
      fetchPage: (page) =>
        fetchPaginated(
          apiClient.get('projects', {
            searchParams: { ...searchParams, page: String(page) },
          }),
          ProjectSummarySchema as unknown as z.ZodType<ProjectSummary>
        ),
      fetchUnpaginated: async () => {
        const raw = await apiClient
          .get('projects', {
            searchParams,
            headers: { 'x-disable-pagination': 'true' },
          })
          .json<unknown>();
        return z.array(ProjectSummarySchema).parse(raw);
      },
    });
    return guarded.items;
  }

  const raw = await ky
    .get(`${normalizeApiBaseUrl(apiBaseUrl)}/projects`, {
      headers: buildAuthHeaders(authToken),
      searchParams,
      timeout: 15_000,
    })
    .json<unknown>();
  return z.array(ProjectSummarySchema).parse(raw);
}

export async function fetchProjectBySlug(
  apiBaseUrl: string,
  slug: string,
  authToken?: string | null,
  apiClient?: KyInstance
): Promise<ProjectDetail> {
  const raw = apiClient
    ? await apiClient.get('projects/by_slug', { searchParams: { slug } }).json<unknown>()
    : await ky
        .get(`${normalizeApiBaseUrl(apiBaseUrl)}/projects/by_slug`, {
          headers: buildAuthHeaders(authToken),
          searchParams: { slug },
          timeout: 15_000,
        })
        .json<unknown>();
  return ProjectDetailSchema.parse(raw);
}

export function buildProjectMetadataDictionary(project: ProjectDetail): ProjectMetadataCacheEntry {
  const pointsById: ProjectMetadataCacheEntry['pointsById'] = {};
  for (const pt of project.points) {
    pointsById[String(pt.id)] = pt;
  }

  const statusesById: ProjectMetadataCacheEntry['statusesById'] = {};
  for (const status of project.us_statuses) {
    statusesById[String(status.id)] = status;
  }

  const membersById: ProjectMetadataCacheEntry['membersById'] = {};
  for (const member of project.members) {
    membersById[String(member.id)] = member;
  }

  const computableRoles = project.roles.filter((role) => role.computable);

  return {
    project,
    pointsById,
    statusesById,
    membersById,
    computableRoles,
  };
}

/**
 * Builds the exact Legacy Taiga deep-link URL preserving the current pathname & search query.
 * Supports an optional explicit `legacyBaseUrl` when `another-taiga-front` replaces the primary origin.
 */
export function buildLegacyTaigaUrl(
  apiBaseUrl: string,
  currentPath: string,
  legacyBaseUrl?: string | null
): string {
  const origin =
    legacyBaseUrl && legacyBaseUrl.trim().length > 0
      ? legacyBaseUrl.trim().replace(/\/+$/, '')
      : deriveLegacyOrigin(apiBaseUrl);
  const normalizedPath = currentPath.startsWith('/') ? currentPath : `/${currentPath}`;
  return `${origin}${normalizedPath}`;
}
