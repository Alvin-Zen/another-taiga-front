import { z } from 'zod';

export const DEFAULT_MAX_UNPAGINATED_THRESHOLD = 1500;
export const DEFAULT_PAGINATION_CONCURRENCY = 3;
export const DIAGNOSTIC_MAX_LENGTH = 256;

export interface PaginationMeta {
  paginated: boolean;
  paginatedBy: number | null;
  count: number | null;
  current: number | null;
  next: string | null;
  prev: string | null;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

export type DiagnosticWarningHandler = (message: string) => void;

function parseIntHeader(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Truncates diagnostic warning messages to at most 256 characters so missing
 * headers or long URLs never flood logs or crash collectors.
 */
export function truncateDiagnostic(
  message: string,
  maxLength: number = DIAGNOSTIC_MAX_LENGTH
): string {
  if (maxLength <= 0) return '';
  if (message.length <= maxLength) return message;
  if (maxLength <= 3) return message.slice(0, maxLength);
  return `${message.slice(0, maxLength - 3)}...`;
}

export function isCrossOriginUrl(url: string, currentOrigin?: string): boolean {
  const origin =
    currentOrigin ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  if (!origin || !url) return false;
  try {
    return new URL(url, origin).origin !== origin;
  } catch {
    return false;
  }
}

function areAllPaginationHeadersMissing(meta: PaginationMeta): boolean {
  return (
    !meta.paginated &&
    meta.paginatedBy === null &&
    meta.count === null &&
    meta.current === null &&
    meta.next === null &&
    meta.prev === null
  );
}

/**
 * Parses Taiga 6 `x-paginated*` response headers into a typed metadata object.
 * When `responseUrl` is cross-origin and all pagination headers appear missing,
 * emits a diagnostic warning truncated to 256 characters.
 */
export function parsePaginationHeaders(
  headers: Headers,
  options?: {
    responseUrl?: string;
    currentOrigin?: string;
    onWarning?: DiagnosticWarningHandler;
  }
): PaginationMeta {
  const rawPaginated = headers.get('x-paginated');
  const meta: PaginationMeta = {
    paginated: rawPaginated?.toLowerCase() === 'true',
    paginatedBy: parseIntHeader(headers.get('x-paginated-by')),
    count: parseIntHeader(headers.get('x-pagination-count')),
    current: parseIntHeader(headers.get('x-pagination-current')),
    next: headers.get('x-pagination-next'),
    prev: headers.get('x-pagination-prev'),
  };

  const responseUrl = options?.responseUrl;
  if (
    responseUrl &&
    areAllPaginationHeadersMissing(meta) &&
    isCrossOriginUrl(responseUrl, options?.currentOrigin)
  ) {
    const warn = options?.onWarning ?? ((msg: string) => console.warn(msg));
    warn(
      truncateDiagnostic(
        `[pagination] Missing x-paginated* headers on cross-origin response (${responseUrl}). Ensure Access-Control-Expose-Headers includes x-paginated, x-paginated-by, x-pagination-count, x-pagination-current, x-pagination-next, x-pagination-prev.`
      )
    );
  }

  return meta;
}

/**
 * Parses a Taiga 6 list `Response` with a Zod item schema and returns both the
 * validated items and parsed `x-paginated*` metadata.
 */
export async function fetchPaginated<T>(
  responsePromise: Promise<Response>,
  itemSchema: z.ZodType<T>,
  options?: {
    currentOrigin?: string;
    onWarning?: DiagnosticWarningHandler;
  }
): Promise<PaginatedResult<T>> {
  const res = await responsePromise;
  const raw: unknown = await res.json();
  const items = z.array(itemSchema).parse(raw);
  const meta = parsePaginationHeaders(res.headers, {
    responseUrl: res.url,
    currentOrigin: options?.currentOrigin,
    onWarning: options?.onWarning,
  });
  return { items, meta };
}

export interface FetchAllGuardedOptions<T> {
  /** Fetches a 1-based page without `x-disable-pagination`. */
  fetchPage: (page: number) => Promise<PaginatedResult<T>>;
  /** Fetches all items using `x-disable-pagination: "true"`. Never called when count > threshold. */
  fetchUnpaginated: () => Promise<T[]>;
  /** Maximum item count allowed for `x-disable-pagination: "true"`. Defaults to `1500`. */
  maxUnpaginatedThreshold?: number;
  /** Maximum concurrent page fetches during paginated fallback. Defaults to `3`. */
  concurrency?: number;
  /** Optional cached total count (`x-pagination-count`) to skip the initial probe. */
  knownCount?: number;
}

export interface FetchAllGuardedResult<T> {
  items: T[];
  strategy: 'unpaginated' | 'paginated-fallback' | 'single-page';
  totalCount: number | null;
  pagesFetched: number;
}

async function runWithConcurrency<TInput, TOutput>(
  inputs: TInput[],
  concurrency: number,
  worker: (input: TInput, index: number) => Promise<TOutput>
): Promise<TOutput[]> {
  if (inputs.length === 0) return [];
  const cap = Math.max(1, concurrency);
  const results = new Array<TOutput>(inputs.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < inputs.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(inputs[current], current);
    }
  }

  const workerCount = Math.min(cap, inputs.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

async function fetchRemainingPagesBounded<T>(
  firstPage: PaginatedResult<T>,
  fetchPage: (page: number) => Promise<PaginatedResult<T>>,
  concurrency: number
): Promise<FetchAllGuardedResult<T>> {
  const { items: firstItems, meta } = firstPage;
  const pageSize =
    meta.paginatedBy !== null && meta.paginatedBy > 0 ? meta.paginatedBy : firstItems.length;

  // Known total count: fan out pages 2..totalPages with bounded concurrency.
  if (meta.count !== null && pageSize > 0) {
    const totalPages = Math.ceil(meta.count / pageSize);
    if (totalPages <= 1) {
      return {
        items: firstItems,
        strategy: 'single-page',
        totalCount: meta.count,
        pagesFetched: 1,
      };
    }

    const pageNumbers = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const remaining = await runWithConcurrency(pageNumbers, concurrency, (page) => fetchPage(page));

    const merged = [...firstItems];
    for (const pageResult of remaining) {
      merged.push(...pageResult.items);
    }

    return {
      items: merged,
      strategy: 'paginated-fallback',
      totalCount: meta.count,
      pagesFetched: totalPages,
    };
  }

  // Unknown count: follow `next` sequentially until exhausted.
  const merged = [...firstItems];
  let hasNext = Boolean(meta.next);
  let currentPage = meta.current ?? 1;
  let pagesFetched = 1;

  while (hasNext) {
    currentPage += 1;
    const pageResult = await fetchPage(currentPage);
    pagesFetched += 1;
    if (pageResult.items.length === 0) {
      break;
    }
    merged.push(...pageResult.items);
    hasNext = Boolean(pageResult.meta.next);
  }

  return {
    items: merged,
    strategy: pagesFetched > 1 ? 'paginated-fallback' : 'single-page',
    totalCount: meta.count,
    pagesFetched,
  };
}

/**
 * Guarded full-collection fetcher enforcing `maxUnpaginatedThreshold` (default `1500`).
 *
 * - If `count > maxUnpaginatedThreshold`, `fetchUnpaginated` (`x-disable-pagination: "true"`)
 *   is strictly forbidden and the fetcher degrades automatically to bounded paginated
 *   requests (default concurrency cap `3`).
 * - If `count <= maxUnpaginatedThreshold`, fetches via `fetchUnpaginated` when needed.
 */
export async function fetchAllGuarded<T>(
  options: FetchAllGuardedOptions<T>
): Promise<FetchAllGuardedResult<T>> {
  const threshold = options.maxUnpaginatedThreshold ?? DEFAULT_MAX_UNPAGINATED_THRESHOLD;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_PAGINATION_CONCURRENCY);

  if (options.knownCount !== undefined) {
    if (options.knownCount > threshold) {
      const firstPage = await options.fetchPage(1);
      return fetchRemainingPagesBounded(firstPage, options.fetchPage, concurrency);
    }
    const items = await options.fetchUnpaginated();
    return {
      items,
      strategy: 'unpaginated',
      totalCount: items.length,
      pagesFetched: 1,
    };
  }

  const firstPage = await options.fetchPage(1);
  const { items: firstItems, meta } = firstPage;

  if (!meta.paginated) {
    return {
      items: firstItems,
      strategy: 'single-page',
      totalCount: meta.count ?? firstItems.length,
      pagesFetched: 1,
    };
  }

  if (meta.count !== null && firstItems.length >= meta.count) {
    return {
      items: firstItems,
      strategy: 'single-page',
      totalCount: meta.count,
      pagesFetched: 1,
    };
  }

  if (meta.count !== null && meta.count > threshold) {
    return fetchRemainingPagesBounded(firstPage, options.fetchPage, concurrency);
  }

  if (meta.count !== null && meta.count <= threshold) {
    const items = await options.fetchUnpaginated();
    return {
      items,
      strategy: 'unpaginated',
      totalCount: meta.count,
      pagesFetched: 2,
    };
  }

  // `meta.count === null`: avoid risking an unbounded `x-disable-pagination` call.
  return fetchRemainingPagesBounded(firstPage, options.fetchPage, concurrency);
}
