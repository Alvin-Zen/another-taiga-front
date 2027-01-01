// @vitest-environment node
import { HTTPError } from 'ky';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetAuthRefreshMutexForTests } from './authRefresh';
import { createApiClient, getUserStorage } from './client';

describe('ky API client', () => {
  afterEach(() => {
    resetAuthRefreshMutexForTests();
    vi.restoreAllMocks();
  });

  it('injects Authorization Bearer token and tab-scoped X-Session-Id header', async () => {
    const seenHeaders: Array<{ auth: string | null; sessionId: string | null }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers =
        input instanceof Request ? input.headers : new Headers(init?.headers);
      seenHeaders.push({
        auth: headers.get('authorization'),
        sessionId: headers.get('x-session-id'),
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => 'jwt-abc',
      getRefreshToken: () => 'refresh-abc',
      sessionId: 'tab-session-fixed',
      fetchImpl,
    });

    await client.get('users/me').json();
    await client.get('projects').json();

    expect(seenHeaders).toEqual([
      { auth: 'Bearer jwt-abc', sessionId: 'tab-session-fixed' },
      { auth: 'Bearer jwt-abc', sessionId: 'tab-session-fixed' },
    ]);
  });

  it('silently returns null for GET /api/v1/user-storage/* HTTP 404', async () => {
    const fetchImpl = vi.fn(async () => new Response('Not Found', { status: 404 }));

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => 'jwt-abc',
      getRefreshToken: () => 'refresh-abc',
      fetchImpl,
    });

    const raw = await client.get('user-storage/kanban-filters').json();
    const helper = await getUserStorage(client, 'kanban-filters');

    expect(raw).toBeNull();
    expect(helper).toBeNull();
  });

  it('still throws HTTPError for non-user-storage 404 responses', async () => {
    const fetchImpl = vi.fn(async () => new Response('Not Found', { status: 404 }));

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => 'jwt-abc',
      getRefreshToken: () => 'refresh-abc',
      fetchImpl,
    });

    await expect(client.get('projects/by_slug').json()).rejects.toBeInstanceOf(HTTPError);
  });

  it('handles N concurrent 401 responses with exactly 1 refresh call and replays all requests', async () => {
    let authToken = 'expired-token';
    let refreshToken = 'valid-refresh';
    let refreshCalls = 0;

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);

      if (url.pathname.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        return new Response(
          JSON.stringify({ auth_token: 'fresh-token', refresh: 'fresh-refresh' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (request.headers.get('authorization') !== 'Bearer fresh-token') {
        return new Response(JSON.stringify({ detail: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ path: url.pathname }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const onTokensRefreshed = vi.fn((tokens) => {
      authToken = tokens.auth_token;
      refreshToken = tokens.refresh;
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => authToken,
      getRefreshToken: () => refreshToken,
      fetchImpl,
      onTokensRefreshed,
    });

    const results = await Promise.all([
      client.get('projects').json<{ path: string }>(),
      client.get('userstories').json<{ path: string }>(),
      client.get('tasks').json<{ path: string }>(),
      client.get('epics').json<{ path: string }>(),
    ]);

    expect(refreshCalls).toBe(1);
    expect(onTokensRefreshed).toHaveBeenCalledTimes(1);
    expect(authToken).toBe('fresh-token');
    expect(refreshToken).toBe('fresh-refresh');
    expect(results.map((r) => r.path)).toEqual([
      '/api/v1/projects',
      '/api/v1/userstories',
      '/api/v1/tasks',
      '/api/v1/epics',
    ]);
  });

  it('does not attempt token refresh on /auth endpoint 401 responses', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ _error_message: 'Invalid credentials' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
    );
    const onAuthExpired = vi.fn();

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => null,
      getRefreshToken: () => 'refresh-abc',
      fetchImpl,
      onAuthExpired,
    });

    await expect(
      client.post('auth', { json: { type: 'normal', username: 'a', password: 'b' } }).json()
    ).rejects.toBeInstanceOf(HTTPError);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onAuthExpired).not.toHaveBeenCalled();
  });

  it('safely replays POST and PATCH requests with bodies after 401 refresh', async () => {
    let authToken = 'expired-token';
    let refreshToken = 'valid-refresh';
    let refreshCalls = 0;
    const seenRequests: Array<{ method: string; path: string; body: string; auth: string | null }> = [];

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      const body = await request.text();

      if (url.pathname.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({ auth_token: 'fresh-token', refresh: 'fresh-refresh' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      seenRequests.push({
        method: request.method,
        path: url.pathname,
        body,
        auth: request.headers.get('authorization'),
      });

      if (request.headers.get('authorization') !== 'Bearer fresh-token') {
        return new Response(JSON.stringify({ detail: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ echoed: JSON.parse(body) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => authToken,
      getRefreshToken: () => refreshToken,
      fetchImpl,
      onTokensRefreshed: (tokens) => {
        authToken = tokens.auth_token;
        refreshToken = tokens.refresh;
      },
    });

    const [created, patched] = await Promise.all([
      client.post('userstories', { json: { subject: 'New story', project: 3 } }).json<{ echoed: Record<string, unknown> }>(),
      client.patch('userstories/42', { json: { subject: 'Updated', version: 2 } }).json<{ echoed: Record<string, unknown> }>(),
    ]);

    expect(refreshCalls).toBe(1);
    expect(created.echoed).toEqual({ subject: 'New story', project: 3 });
    expect(patched.echoed).toEqual({ subject: 'Updated', version: 2 });

    const replayed = seenRequests.filter((r) => r.auth === 'Bearer fresh-token');
    expect(replayed).toHaveLength(2);
    expect(replayed.find((r) => r.method === 'POST')?.body).toBe(
      JSON.stringify({ subject: 'New story', project: 3 })
    );
    expect(replayed.find((r) => r.method === 'PATCH')?.body).toBe(
      JSON.stringify({ subject: 'Updated', version: 2 })
    );
  });

  it('converts GET user-storage/* 401 -> refresh -> 404 cleanly into null', async () => {
    let authToken = 'expired-token';
    let refreshToken = 'valid-refresh';
    let refreshCalls = 0;

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);

      if (url.pathname.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({ auth_token: 'fresh-token', refresh: 'fresh-refresh' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (request.headers.get('authorization') !== 'Bearer fresh-token') {
        return new Response(JSON.stringify({ detail: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('Not Found', { status: 404 });
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => authToken,
      getRefreshToken: () => refreshToken,
      fetchImpl,
      onTokensRefreshed: (tokens) => {
        authToken = tokens.auth_token;
        refreshToken = tokens.refresh;
      },
    });

    const result = await getUserStorage(client, 'missing-key');
    expect(result).toBeNull();
    expect(refreshCalls).toBe(1);
  });

  it('skips redundant refresh when a staggered 401 arrives after token was already updated', async () => {
    let authToken = 'expired-token';
    let refreshToken = 'valid-refresh';
    let refreshCalls = 0;

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);

      if (url.pathname.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({ auth_token: 'fresh-token', refresh: 'fresh-refresh' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.pathname.endsWith('/staggered') && request.headers.get('authorization') !== 'Bearer fresh-token') {
        // Simulate another request having already refreshed before this 401 resolves.
        await new Promise((resolve) => setTimeout(resolve, 20));
        return new Response(JSON.stringify({ detail: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (request.headers.get('authorization') !== 'Bearer fresh-token') {
        return new Response(JSON.stringify({ detail: 'Token expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ path: url.pathname }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => authToken,
      getRefreshToken: () => refreshToken,
      fetchImpl,
      onTokensRefreshed: (tokens) => {
        authToken = tokens.auth_token;
        refreshToken = tokens.refresh;
      },
    });

    const [first, staggered] = await Promise.all([
      client.get('first').json<{ path: string }>(),
      client.get('staggered').json<{ path: string }>(),
    ]);

    expect(refreshCalls).toBe(1);
    expect(first.path).toBe('/api/v1/first');
    expect(staggered.path).toBe('/api/v1/staggered');
  });

  it('throws HTTPError(401) after exactly one refresh replay if the server keeps returning 401', async () => {
    let authToken = 'expired-token';
    let refreshToken = 'valid-refresh';
    let refreshCalls = 0;
    let resourceCalls = 0;

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);

      if (url.pathname.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({ auth_token: 'still-bad-token', refresh: 'refresh-2' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      resourceCalls += 1;
      return new Response(JSON.stringify({ detail: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const client = createApiClient({
      config: { api: 'https://taiga.example.com/api/v1/' },
      getAuthToken: () => authToken,
      getRefreshToken: () => refreshToken,
      fetchImpl,
      onTokensRefreshed: (tokens) => {
        authToken = tokens.auth_token;
        refreshToken = tokens.refresh;
      },
    });

    await expect(client.get('projects').json()).rejects.toBeInstanceOf(HTTPError);
    expect(refreshCalls).toBe(1);
    expect(resourceCalls).toBe(2);
  });
});
