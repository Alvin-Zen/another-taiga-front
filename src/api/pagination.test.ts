import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  DIAGNOSTIC_MAX_LENGTH,
  fetchAllGuarded,
  fetchPaginated,
  parsePaginationHeaders,
  truncateDiagnostic,
} from './pagination';

const ItemSchema = z.object({ id: z.number() });

describe('pagination header parser & guarded full fetcher', () => {
  it('parses all x-paginated* headers accurately', () => {
    const headers = new Headers({
      'x-paginated': 'true',
      'x-paginated-by': '30',
      'x-pagination-count': '125',
      'x-pagination-current': '2',
      'x-pagination-next': 'https://taiga.example.com/api/v1/userstories?page=3',
      'x-pagination-prev': 'https://taiga.example.com/api/v1/userstories?page=1',
    });

    const meta = parsePaginationHeaders(headers);
    expect(meta).toEqual({
      paginated: true,
      paginatedBy: 30,
      count: 125,
      current: 2,
      next: 'https://taiga.example.com/api/v1/userstories?page=3',
      prev: 'https://taiga.example.com/api/v1/userstories?page=1',
    });

    expect(
      parsePaginationHeaders(new Headers({ 'x-paginated': 'True' })).paginated
    ).toBe(true);
  });

  it('emits a 256-char truncated diagnostic warning when cross-origin pagination headers are missing', () => {
    const onWarning = vi.fn();
    const veryLongUrl = `https://other-origin.example.com/api/v1/userstories?${'filter=abc&'.repeat(35)}`;

    const meta = parsePaginationHeaders(new Headers(), {
      responseUrl: veryLongUrl,
      currentOrigin: 'https://app.example.com',
      onWarning,
    });

    expect(meta.paginated).toBe(false);
    expect(onWarning).toHaveBeenCalledTimes(1);
    const warning = onWarning.mock.calls[0][0] as string;
    expect(warning.length).toBeLessThanOrEqual(DIAGNOSTIC_MAX_LENGTH);
    expect(warning.endsWith('...')).toBe(true);
    expect(warning).toContain('x-paginated');
  });

  it('does not emit a cross-origin CORS warning for same-origin responses', () => {
    const onWarning = vi.fn();
    parsePaginationHeaders(new Headers(), {
      responseUrl: 'https://app.example.com/api/v1/userstories',
      currentOrigin: 'https://app.example.com',
      onWarning,
    });
    expect(onWarning).not.toHaveBeenCalled();
  });

  it('truncates long diagnostic strings cleanly', () => {
    const text = 'x'.repeat(400);
    const truncated = truncateDiagnostic(text);
    expect(truncated.length).toBe(256);
    expect(truncated.endsWith('...')).toBe(true);
    expect(truncateDiagnostic('short')).toBe('short');
  });

  it('fetchPaginated validates items with Zod and returns pagination meta', async () => {
    const response = new Response(JSON.stringify([{ id: 1 }, { id: 2 }]), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'x-paginated': 'true',
        'x-paginated-by': '2',
        'x-pagination-count': '10',
        'x-pagination-current': '1',
      },
    });

    const result = await fetchPaginated(Promise.resolve(response), ItemSchema);
    expect(result.items).toEqual([{ id: 1 }, { id: 2 }]);
    expect(result.meta.count).toBe(10);
  });

  it('fetchAllGuarded forbids x-disable-pagination when count > 1500 and caps concurrency at 3', async () => {
    const totalCount = 1600;
    const pageSize = 200;
    const totalPages = Math.ceil(totalCount / pageSize); // 8 pages
    let activeCalls = 0;
    let maxConcurrentCalls = 0;

    const fetchUnpaginated = vi.fn(async () => []);
    const fetchPage = vi.fn(async (page: number) => {
      activeCalls += 1;
      maxConcurrentCalls = Math.max(maxConcurrentCalls, activeCalls);
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeCalls -= 1;

      const start = (page - 1) * pageSize;
      const count = Math.min(pageSize, totalCount - start);
      const items = Array.from({ length: count }, (_, idx) => ({ id: start + idx + 1 }));
      return {
        items,
        meta: {
          paginated: true,
          paginatedBy: pageSize,
          count: totalCount,
          current: page,
          next: page < totalPages ? `?page=${page + 1}` : null,
          prev: page > 1 ? `?page=${page - 1}` : null,
        },
      };
    });

    const result = await fetchAllGuarded({
      fetchPage,
      fetchUnpaginated,
    });

    expect(fetchUnpaginated).not.toHaveBeenCalled();
    expect(result.strategy).toBe('paginated-fallback');
    expect(result.items).toHaveLength(totalCount);
    expect(result.pagesFetched).toBe(totalPages);
    expect(maxConcurrentCalls).toBeLessThanOrEqual(3);
    expect(maxConcurrentCalls).toBeGreaterThan(1);
  });

  it('fetchAllGuarded skips unpaginated call when knownCount > 1500', async () => {
    const fetchUnpaginated = vi.fn(async () => []);
    const fetchPage = vi.fn(async (page: number) => ({
      items: Array.from({ length: 1000 }, (_, i) => ({ id: (page - 1) * 1000 + i + 1 })),
      meta: {
        paginated: true,
        paginatedBy: 1000,
        count: 2000,
        current: page,
        next: page === 1 ? '?page=2' : null,
        prev: page === 2 ? '?page=1' : null,
      },
    }));

    const result = await fetchAllGuarded({
      fetchPage,
      fetchUnpaginated,
      knownCount: 2000,
    });

    expect(fetchUnpaginated).not.toHaveBeenCalled();
    expect(result.strategy).toBe('paginated-fallback');
    expect(result.items).toHaveLength(2000);
  });

  it('fetchAllGuarded uses unpaginated fetch when count <= 1500', async () => {
    const fetchPage = vi.fn(async () => ({
      items: [{ id: 1 }],
      meta: {
        paginated: true,
        paginatedBy: 1,
        count: 50,
        current: 1,
        next: '?page=2',
        prev: null,
      },
    }));
    const fetchUnpaginated = vi.fn(async () =>
      Array.from({ length: 50 }, (_, idx) => ({ id: idx + 1 }))
    );

    const result = await fetchAllGuarded({
      fetchPage,
      fetchUnpaginated,
    });

    expect(fetchUnpaginated).toHaveBeenCalledTimes(1);
    expect(result.strategy).toBe('unpaginated');
    expect(result.items).toHaveLength(50);
  });

  it('fetchAllGuarded follows next sequentially when meta.count is null', async () => {
    const fetchUnpaginated = vi.fn(async () => []);
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ id: 1 }],
        meta: { paginated: true, paginatedBy: 1, count: null, current: 1, next: '?page=2', prev: null },
      })
      .mockResolvedValueOnce({
        items: [{ id: 2 }],
        meta: { paginated: true, paginatedBy: 1, count: null, current: 2, next: null, prev: '?page=1' },
      });

    const result = await fetchAllGuarded({ fetchPage, fetchUnpaginated });
    expect(fetchUnpaginated).not.toHaveBeenCalled();
    expect(result.items).toEqual([{ id: 1 }, { id: 2 }]);
    expect(result.pagesFetched).toBe(2);
    expect(result.strategy).toBe('paginated-fallback');
  });
});
