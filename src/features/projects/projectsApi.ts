import ky, { type KyInstance } from 'ky';
import { z } from 'zod';
import { fetchAllGuarded, fetchPaginated } from '../../api';
import { normalizeApiBaseUrl } from '../auth/authApi';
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
 * Normalizes an explicitly configured legacy Taiga base URL.
 * Returns `null` when empty, invalid, or pointing back to the current SPA origin without
 * a distinct base path prefix (preventing self-referencing reload loops).
 */
export function resolveLegacyBaseUrl(legacyBaseUrl?: string | null): string | null {
  if (!legacyBaseUrl) return null;
  const trimmed = legacyBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      const parsed = new URL(trimmed, window.location.origin);
      const isSameOrigin = parsed.origin === window.location.origin;
      const normalizedBasePath = parsed.pathname.replace(/\/+$/, '');
      if (isSameOrigin && normalizedBasePath.length === 0) {
        return null;
      }
      return `${parsed.origin}${normalizedBasePath}`;
    } catch {
      return null;
    }
  }

  return trimmed;
}

/**
 * Builds the exact Legacy Taiga deep-link URL preserving the current pathname & search query.
 * Returns `null` when no distinct `legacyBaseUrl` is configured so callers never fall back to
 * the current SPA URL and create a self-referencing loop.
 */
export function buildLegacyTaigaUrl(
  _apiBaseUrl: string,
  currentPath: string,
  legacyBaseUrl?: string | null
): string | null {
  const baseUrl = resolveLegacyBaseUrl(legacyBaseUrl);
  if (!baseUrl) return null;
  const normalizedPath = currentPath.startsWith('/') ? currentPath : `/${currentPath}`;
  return `${baseUrl}${normalizedPath}`;
}
