import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AuthRefreshExpiredError,
  isRefreshInFlight,
  refreshTokensSingleFlight,
  resetAuthRefreshMutexForTests,
} from './authRefresh';

describe('authRefresh single-flight mutex', () => {
  afterEach(() => {
    resetAuthRefreshMutexForTests();
    vi.restoreAllMocks();
  });

  it('deduplicates N concurrent refresh calls into exactly 1 POST /auth/refresh request', async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    const onTokensRefreshed = vi.fn();
    const onAuthExpired = vi.fn();

    const p1 = refreshTokensSingleFlight({
      refreshToken: 'refresh-old',
      apiBaseUrl: 'https://taiga.example.com/api/v1/',
      fetchImpl,
      onTokensRefreshed,
      onAuthExpired,
    });
    const p2 = refreshTokensSingleFlight({
      refreshToken: 'refresh-old',
      apiBaseUrl: 'https://taiga.example.com/api/v1/',
      fetchImpl,
      onTokensRefreshed,
      onAuthExpired,
    });
    const p3 = refreshTokensSingleFlight({
      refreshToken: 'refresh-old',
      apiBaseUrl: 'https://taiga.example.com/api/v1/',
      fetchImpl,
      onTokensRefreshed,
      onAuthExpired,
    });

    expect(isRefreshInFlight()).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://taiga.example.com/api/v1/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ refresh: 'refresh-old' }),
      })
    );

    resolveFetch(
      new Response(JSON.stringify({ auth_token: 'access-new', refresh: 'refresh-new' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const results = await Promise.all([p1, p2, p3]);
    expect(results).toEqual([
      { auth_token: 'access-new', refresh: 'refresh-new' },
      { auth_token: 'access-new', refresh: 'refresh-new' },
      { auth_token: 'access-new', refresh: 'refresh-new' },
    ]);
    expect(onTokensRefreshed).toHaveBeenCalledTimes(1);
    expect(onAuthExpired).not.toHaveBeenCalled();
    expect(isRefreshInFlight()).toBe(false);
  });

  it('invokes onAuthExpired once and rejects all concurrent callers when refresh token is expired', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ _error_message: 'Token is invalid or expired' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
    );
    const onAuthExpired = vi.fn();

    const settled = await Promise.allSettled([
      refreshTokensSingleFlight({
        refreshToken: 'expired-refresh',
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      }),
      refreshTokensSingleFlight({
        refreshToken: 'expired-refresh',
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      }),
    ]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onAuthExpired).toHaveBeenCalledTimes(1);
    for (const result of settled) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(AuthRefreshExpiredError);
        expect(result.reason.status).toBe(401);
      }
    }
    expect(isRefreshInFlight()).toBe(false);
  });

  it('immediately triggers onAuthExpired without calling fetch when refresh token is missing', async () => {
    const fetchImpl = vi.fn();
    const onAuthExpired = vi.fn();

    await expect(
      refreshTokensSingleFlight({
        refreshToken: null,
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      })
    ).rejects.toBeInstanceOf(AuthRefreshExpiredError);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onAuthExpired).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent missing refresh token calls so onAuthExpired fires once', async () => {
    const fetchImpl = vi.fn();
    const onAuthExpired = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    const settled = await Promise.allSettled([
      refreshTokensSingleFlight({
        refreshToken: null,
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      }),
      refreshTokensSingleFlight({
        refreshToken: '',
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      }),
      refreshTokensSingleFlight({
        refreshToken: undefined,
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      }),
    ]);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onAuthExpired).toHaveBeenCalledTimes(1);
    for (const result of settled) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(AuthRefreshExpiredError);
      }
    }
    expect(isRefreshInFlight()).toBe(false);
  });

  it('rejects and triggers onAuthExpired on malformed refresh response payload', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ unexpected: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    );
    const onAuthExpired = vi.fn();

    await expect(
      refreshTokensSingleFlight({
        refreshToken: 'valid-refresh',
        apiBaseUrl: 'https://taiga.example.com/api/v1',
        fetchImpl,
        onAuthExpired,
      })
    ).rejects.toBeInstanceOf(AuthRefreshExpiredError);

    expect(onAuthExpired).toHaveBeenCalledTimes(1);
  });

  it('releases mutex after completion so a later refresh initiates a new request', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ auth_token: 't1', refresh: 'r1' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ auth_token: 't2', refresh: 'r2' }), { status: 200 })
      );

    const first = await refreshTokensSingleFlight({
      refreshToken: 'r0',
      apiBaseUrl: '/api/v1',
      fetchImpl,
    });
    const second = await refreshTokensSingleFlight({
      refreshToken: 'r1',
      apiBaseUrl: '/api/v1',
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(first.auth_token).toBe('t1');
    expect(second.auth_token).toBe('t2');
  });
});
