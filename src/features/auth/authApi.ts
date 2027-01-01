import ky, { HTTPError } from 'ky';
import { z } from 'zod';
import type { RuntimeConfig } from '../../config/runtimeConfig';
import type { AuthUser, StoredAuthSession } from './authStorage';

export const TaigaAuthResponseSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  full_name: z.string().optional(),
  full_name_display: z.string().optional(),
  email: z.string().optional(),
  photo: z.string().nullable().optional(),
  lang: z.string().optional(),
  auth_token: z.string().min(1),
  refresh: z.string().nullable().optional(),
});

export type TaigaAuthResponse = z.infer<typeof TaigaAuthResponseSchema>;

export interface LoginCredentials {
  username: string;
  password: string;
  type: 'normal' | 'ldap';
}

export interface OAuthProviderDescriptor {
  id: 'github' | 'gitlab' | 'oidc';
  labelKey: 'oauthGithub' | 'oauthGitlab' | 'oauthOidc';
  href: string;
}

export function normalizeApiBaseUrl(api: string): string {
  return api.replace(/\/+$/, '');
}

/**
 * Derives the origin/base URL of the legacy Taiga web UI from `conf.json`'s `api` field.
 * Example: `https://project.will-will.win/api/v1/` -> `https://project.will-will.win`.
 */
export function deriveLegacyOrigin(api: string): string {
  const trimmed = api.trim();
  const stripped = trimmed.replace(/\/api\/v1\/?$/i, '').replace(/\/+$/, '');
  if (stripped.length > 0 && /^https?:\/\//i.test(stripped)) {
    return stripped;
  }
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }
  return '';
}

/**
 * Returns enabled OAuth providers based strictly on `/conf.json` flags.
 */
export function getEnabledOAuthProviders(config: RuntimeConfig): OAuthProviderDescriptor[] {
  const legacyOrigin = config.legacyUrl?.trim().replace(/\/+$/, '') || deriveLegacyOrigin(config.api);
  const providers: OAuthProviderDescriptor[] = [];

  if (config.enableGithubAuth || config.contribPlugins.some((p) => p.toLowerCase().includes('github'))) {
    providers.push({
      id: 'github',
      labelKey: 'oauthGithub',
      href: `${legacyOrigin}/login?type=github`,
    });
  }

  if (config.enableGitlabAuth || config.contribPlugins.some((p) => p.toLowerCase().includes('gitlab'))) {
    providers.push({
      id: 'gitlab',
      labelKey: 'oauthGitlab',
      href: `${legacyOrigin}/login?type=gitlab`,
    });
  }

  if (config.enableOidcAuth || config.contribPlugins.some((p) => p.toLowerCase().includes('oidc'))) {
    providers.push({
      id: 'oidc',
      labelKey: 'oauthOidc',
      href: `${legacyOrigin}/login?type=oidc`,
    });
  }

  return providers;
}

export async function loginWithTaiga(
  apiBaseUrl: string,
  credentials: LoginCredentials
): Promise<StoredAuthSession> {
  const url = `${normalizeApiBaseUrl(apiBaseUrl)}/auth`;
  try {
    const raw = await ky
      .post(url, {
        json: {
          type: credentials.type,
          username: credentials.username.trim(),
          password: credentials.password,
        },
        timeout: 15_000,
      })
      .json<unknown>();

    const parsed = TaigaAuthResponseSchema.parse(raw);
    const user: AuthUser = {
      id: parsed.id,
      username: parsed.username,
      fullName: parsed.full_name_display ?? parsed.full_name ?? parsed.username,
      email: parsed.email,
      photo: parsed.photo ?? null,
      lang: parsed.lang,
    };

    return {
      authToken: parsed.auth_token,
      refreshToken: parsed.refresh ?? null,
      user,
    };
  } catch (error) {
    if (error instanceof HTTPError) {
      let detail = `Authentication failed (HTTP ${error.response.status}).`;
      try {
        const payload = (
          error.data !== undefined
            ? error.data
            : !error.response.bodyUsed
              ? await error.response.json()
              : null
        ) as { _error_message?: string } | null;
        if (payload && typeof payload._error_message === 'string' && payload._error_message.trim()) {
          detail = payload._error_message;
        }
      } catch {
        // Ignore JSON parsing failure for non-JSON error responses.
      }
      throw new Error(detail);
    }
    throw error instanceof Error ? error : new Error('Unable to reach Taiga authentication API.');
  }
}
