import ky, { type KyInstance, type Options } from 'ky';
import { z } from 'zod';
import type { RuntimeConfig } from '../config/runtimeConfig';
import {
  refreshTokensSingleFlight,
  type AuthRefreshExpiredError,
} from './authRefresh';
import type { AuthTokens } from './schemas/auth';

export interface ApiClientOptions {
  config: Pick<RuntimeConfig, 'api'>;
  getAuthToken: () => string | null | undefined;
  getRefreshToken: () => string | null | undefined;
  sessionId?: string;
  fetchImpl?: typeof fetch;
  onTokensRefreshed?: (tokens: AuthTokens) => void | Promise<void>;
  onAuthExpired?: (error: AuthRefreshExpiredError) => void | Promise<void>;
  timeout?: number;
  kyOptions?: Options;
}

const USER_STORAGE_PATH_RE = /\/user-storage(\/|$)/i;
const AUTH_ENDPOINT_PATH_RE = /\/auth(\/refresh)?\/?$/i;

function normalizeApiPrefix(api: string): string {
  return api.trim().replace(/\/+$/, '');
}

function getPathname(urlString: string): string {
  try {
    return new URL(urlString, 'http://localhost').pathname;
  } catch {
    return urlString;
  }
}

function isUserStorageGetRequest(request: Request): boolean {
  if (request.method.toUpperCase() !== 'GET') return false;
  return USER_STORAGE_PATH_RE.test(getPathname(request.url));
}

function isAuthEndpoint(urlString: string): boolean {
  return AUTH_ENDPOINT_PATH_RE.test(getPathname(urlString));
}

/**
 * Generates a tab-scoped UUID for `X-Session-Id` echo suppression with `taiga-events`.
 */
export function createTabSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Creates a configured `ky` HTTP client bound to `RuntimeConfig.api`.
 *
 * Built-in behaviors:
 * 1. Auto-injects `Authorization: Bearer <token>` and tab-scoped `X-Session-Id`.
 * 2. Silently turns `GET /api/v1/user-storage/*` HTTP `404` responses into JSON `null`.
 * 3. Intercepts HTTP `401` (excluding `/auth` and `/auth/refresh`) with a single-flight
 *    JWT refresh mutex and replays each request once with the new bearer token.
 */
export function createApiClient(options: ApiClientOptions): KyInstance {
  const apiBaseUrl = normalizeApiPrefix(options.config.api);
  const sessionId = options.sessionId ?? createTabSessionId();
  const fetchImpl = options.fetchImpl;
  const retriedRequests = new WeakSet<Request>();

  return ky.create({
    prefix: apiBaseUrl,
    timeout: options.timeout ?? 15_000,
    retry: 0,
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
    ...options.kyOptions,
    hooks: {
      ...options.kyOptions?.hooks,
      beforeRequest: [
        ({ request }) => {
          const token = options.getAuthToken();
          if (token && token.trim().length > 0) {
            request.headers.set('Authorization', `Bearer ${token}`);
          }
          request.headers.set('X-Session-Id', sessionId);
        },
        ...(options.kyOptions?.hooks?.beforeRequest ?? []),
      ],
      afterResponse: [
        async ({ request, response }) => {
          // 1. Silent null for missing per-user storage keys.
          if (response.status === 404 && isUserStorageGetRequest(request)) {
            return new Response('null', {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          // 2. Single-flight 401 token refresh and replay (never on /auth or /auth/refresh).
          if (
            response.status === 401 &&
            !isAuthEndpoint(request.url) &&
            !retriedRequests.has(request)
          ) {
            const tokens = await refreshTokensSingleFlight({
              refreshToken: options.getRefreshToken(),
              apiBaseUrl,
              fetchImpl,
              onTokensRefreshed: options.onTokensRefreshed,
              onAuthExpired: options.onAuthExpired,
            });

            const replayHeaders = new Headers(request.headers);
            replayHeaders.set('Authorization', `Bearer ${tokens.auth_token}`);
            replayHeaders.set('X-Session-Id', sessionId);

            const replayRequest = new Request(request.clone(), {
              headers: replayHeaders,
            });
            retriedRequests.add(replayRequest);

            const runner = fetchImpl ?? globalThis.fetch.bind(globalThis);
            return runner(replayRequest);
          }

          return response;
        },
        ...(options.kyOptions?.hooks?.afterResponse ?? []),
      ],
    },
  });
}

/**
 * Convenience helper for `GET /api/v1/user-storage/<key>` that returns `null`
 * cleanly when the key does not exist (HTTP `404`).
 */
export async function getUserStorage<T = unknown>(
  client: KyInstance,
  key: string,
  schema?: z.ZodType<T>
): Promise<T | null> {
  const encodedKey = encodeURIComponent(key);
  const raw = await client.get(`user-storage/${encodedKey}`).json<unknown>();
  if (raw === null) return null;
  return schema ? schema.parse(raw) : (raw as T);
}
