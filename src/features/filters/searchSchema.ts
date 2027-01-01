import { z } from 'zod';

/**
 * Fault-tolerant URL search param schema for `@tanstack/react-router` (ADR-0001 §4.3).
 * Every parameter uses `.catch()` so stale or malformed deep links gracefully degrade
 * instead of crashing the route.
 */
export const WorkspaceSearchSchema = z.object({
  peek: z
    .string()
    .regex(/^(?:us|epic|issue)-\d+$/)
    .optional()
    .catch(undefined),
  q: z.string().max(200).optional().catch(undefined),
  status: z.string().max(64).optional().catch(undefined),
  assignee: z.string().max(64).optional().catch(undefined),
  epic: z.string().max(64).optional().catch(undefined),
  swimlane: z.string().max(64).optional().catch(undefined),
  milestone: z.string().max(64).optional().catch(undefined),
  mode: z.enum(['list', 'split']).optional().catch(undefined),
});

export type WorkspaceSearch = z.infer<typeof WorkspaceSearchSchema>;

export const LoginSearchSchema = z.object({
  next: z.string().max(500).optional().catch(undefined),
});

export type LoginSearch = z.infer<typeof LoginSearchSchema>;

/**
 * Validates and parses a raw search record into `WorkspaceSearch`.
 */
export function parseWorkspaceSearch(search: Record<string, unknown>): WorkspaceSearch {
  const result = WorkspaceSearchSchema.safeParse(search);
  return result.success ? result.data : {};
}

/**
 * Validates and parses `/login` search params.
 */
export function parseLoginSearch(search: Record<string, unknown>): LoginSearch {
  const result = LoginSearchSchema.safeParse(search);
  return result.success ? result.data : {};
}

/**
 * Sanitizes `?next=` redirect targets to safe same-origin relative paths.
 * Blocks protocol-relative URLs (`//evil.com`), schemes (`https:`), and backslashes.
 */
export function sanitizeNextPath(raw?: string | null, fallback = '/'): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//')) return fallback;
  if (trimmed.includes('://') || trimmed.includes('\\')) return fallback;
  if (trimmed.startsWith('/login')) return fallback;
  return trimmed;
}

export interface PeekTarget {
  kind: 'us' | 'epic' | 'issue';
  ref: number;
}

/**
 * Parses a `?peek=us-42`, `?peek=epic-1`, or `?peek=issue-7` parameter into a structured target.
 */
export function parsePeekTarget(peek?: string | null): PeekTarget | null {
  if (!peek) return null;
  const match = /^(us|epic|issue)-(\d+)$/.exec(peek.trim());
  if (!match) return null;
  const value = Number.parseInt(match[2], 10);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { kind: match[1] as 'us' | 'epic' | 'issue', ref: value };
}

/**
 * Extracts a positive integer story ref from a `?peek=us-42` parameter.
 */
export function parsePeekStoryRef(peek?: string | null): number | null {
  const target = parsePeekTarget(peek);
  return target?.kind === 'us' ? target.ref : null;
}

/**
 * Extracts a positive integer epic ref from a `?peek=epic-1` parameter.
 */
export function parsePeekEpicRef(peek?: string | null): number | null {
  const target = parsePeekTarget(peek);
  return target?.kind === 'epic' ? target.ref : null;
}

/**
 * Extracts a positive integer issue ref from a `?peek=issue-7` parameter.
 */
export function parsePeekIssueRef(peek?: string | null): number | null {
  const target = parsePeekTarget(peek);
  return target?.kind === 'issue' ? target.ref : null;
}

/**
 * Counts active filter params excluding UI navigation keys (`peek`, `mode`).
 */
export function countActiveFilters(search: WorkspaceSearch): number {
  let count = 0;
  if (search.q && search.q.trim().length > 0) count += 1;
  if (search.status) count += 1;
  if (search.assignee) count += 1;
  if (search.epic) count += 1;
  if (search.swimlane) count += 1;
  if (search.milestone) count += 1;
  return count;
}
