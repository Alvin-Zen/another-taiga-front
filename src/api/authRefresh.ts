import { AuthTokensSchema, type AuthTokens } from './schemas/auth';

export class AuthRefreshExpiredError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'AuthRefreshExpiredError';
    this.status = status;
  }
}

export interface RefreshTokensOptions {
  refreshToken: string | null | undefined;
  apiBaseUrl: string;
  fetchImpl?: typeof fetch;
  onTokensRefreshed?: (tokens: AuthTokens) => void | Promise<void>;
  onAuthExpired?: (error: AuthRefreshExpiredError) => void | Promise<void>;
}

/**
 * Module-level single-flight Promise mutex shared across all concurrent `401`
 * responses so N parallel expired requests trigger exactly 1 `POST /auth/refresh`.
 */
let refreshInFlight: Promise<AuthTokens> | null = null;

function normalizeBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/+$/, '');
}

/**
 * Refreshes JWT tokens using a module-level single-flight mutex.
 *
 * - If a refresh is already in flight, concurrent callers await the same Promise.
 * - On success, `onTokensRefreshed` fires once with the validated `AuthTokens`.
 * - On failure or missing refresh token, `onAuthExpired` fires once and callers
 *   reject with `AuthRefreshExpiredError`.
 */
export async function refreshTokensSingleFlight(
  options: RefreshTokensOptions
): Promise<AuthTokens> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  const { refreshToken, apiBaseUrl, onTokensRefreshed, onAuthExpired } = options;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);

  if (!refreshToken || !refreshToken.trim()) {
    refreshInFlight = (async () => {
      const missingError = new AuthRefreshExpiredError('Missing refresh token.');
      await onAuthExpired?.(missingError);
      throw missingError;
    })().finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  const url = `${normalizeBaseUrl(apiBaseUrl)}/auth/refresh`;

  refreshInFlight = (async () => {
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (!response.ok) {
        throw new AuthRefreshExpiredError(
          `Token refresh failed (HTTP ${response.status}).`,
          response.status
        );
      }

      const raw: unknown = await response.json();
      const parsed = AuthTokensSchema.safeParse(raw);
      if (!parsed.success) {
        throw new AuthRefreshExpiredError(
          'Token refresh response failed schema validation.',
          response.status,
          parsed.error
        );
      }

      await onTokensRefreshed?.(parsed.data);
      return parsed.data;
    } catch (error) {
      const expiredError =
        error instanceof AuthRefreshExpiredError
          ? error
          : new AuthRefreshExpiredError(
              error instanceof Error ? error.message : 'Token refresh request failed.',
              undefined,
              error
            );
      await onAuthExpired?.(expiredError);
      throw expiredError;
    }
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

/**
 * Exposes whether a refresh request is currently in flight (useful for diagnostics/tests).
 */
export function isRefreshInFlight(): boolean {
  return refreshInFlight !== null;
}

/**
 * Resets the module-level mutex strictly for unit test isolation.
 */
export function resetAuthRefreshMutexForTests(): void {
  refreshInFlight = null;
}
