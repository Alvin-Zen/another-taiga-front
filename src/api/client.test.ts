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
});
