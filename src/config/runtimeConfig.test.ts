import { describe, expect, it, vi } from 'vitest';
import {
  isRtlLanguage,
  loadRuntimeConfig,
  RuntimeConfigError,
  RuntimeConfigSchema,
} from './runtimeConfig';

function makeJsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: init.status ?? 200,
    headers,
  });
}

describe('RuntimeConfigSchema & loadRuntimeConfig', () => {
  it('fetches /conf.json with cache: no-store and applies Zod defaults', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({ api: '/api/v1/' })
    );

    const config = await loadRuntimeConfig(fetchMock);

    expect(fetchMock).toHaveBeenCalledWith('/conf.json', { cache: 'no-store' });
    expect(config).toEqual({
      api: '/api/v1/',
      eventsUrl: null,
      eventsMaxMissedHeartbeats: 5,
      eventsHeartbeatIntervalTime: 60_000,
      eventsReconnectTryInterval: 10_000,
      defaultLanguage: 'en',
      publicRegisterEnabled: false,
      loginFormType: 'normal',
      contribPlugins: [],
      maxUploadFileSize: null,
      baseHref: '/',
      defaultLoginEnabled: true,
      rtlLanguages: ['ar', 'fa', 'he'],
      debug: false,
      debugInfo: false,
    });
  });

  it('parses a full live Taiga 6 /conf.json payload cleanly', async () => {
    const liveFixture = {
      api: 'https://taiga.example.com/api/v1/',
      eventsUrl: 'wss://taiga.example.com/events',
      baseHref: '/',
      eventsMaxMissedHeartbeats: 5,
      eventsHeartbeatIntervalTime: 60000,
      eventsReconnectTryInterval: 10000,
      debug: false,
      debugInfo: false,
      defaultLanguage: 'en',
      themes: ['taiga'],
      defaultTheme: 'taiga',
      defaultLoginEnabled: true,
      publicRegisterEnabled: false,
      feedbackEnabled: true,
      supportUrl: 'https://community.taiga.io/',
      privacyPolicyUrl: null,
      termsOfServiceUrl: null,
      maxUploadFileSize: 10485760,
      contribPlugins: ['custom-plugin'],
      gitHubClientId: '',
      gitLabClientId: '',
      gitLabUrl: '',
      tagManager: { accountId: null },
      tribeHost: null,
      rtlLanguages: ['ar', 'fa', 'he'],
      loginFormType: 'ldap',
      enableGithubAuth: true,
      enableGitlabAuth: false,
      enableOidcAuth: true,
    };

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(makeJsonResponse(liveFixture));
    const config = await loadRuntimeConfig(fetchMock);

    expect(config.api).toBe('https://taiga.example.com/api/v1/');
    expect(config.eventsUrl).toBe('wss://taiga.example.com/events');
    expect(config.loginFormType).toBe('ldap');
    expect(config.maxUploadFileSize).toBe(10485760);
    expect(config.enableGithubAuth).toBe(true);
    expect(config.enableOidcAuth).toBe(true);
  });

  it('throws RuntimeConfigError(HTTP_ERROR) when /conf.json returns 404', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('404 Not Found', {
        status: 404,
        headers: { 'content-type': 'text/html' },
      })
    );

    await expect(loadRuntimeConfig(fetchMock)).rejects.toMatchObject({
      name: 'RuntimeConfigError',
      code: 'HTTP_ERROR',
      httpStatus: 404,
    });
  });

  it('throws RuntimeConfigError(INVALID_CONTENT_TYPE) when Nginx falls back to text/html', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })
    );

    let caught: unknown;
    try {
      await loadRuntimeConfig(fetchMock);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(RuntimeConfigError);
    expect((caught as RuntimeConfigError).code).toBe('INVALID_CONTENT_TYPE');
    expect((caught as RuntimeConfigError).contentType).toContain('text/html');
    expect((caught as RuntimeConfigError).message).toContain('try_files =404');
  });

  it('throws RuntimeConfigError(INVALID_JSON) on malformed JSON', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse('{ "api": "/api/v1/", ')
    );

    await expect(loadRuntimeConfig(fetchMock)).rejects.toMatchObject({
      code: 'INVALID_JSON',
    });
  });

  it('throws RuntimeConfigError(SCHEMA_VALIDATION_ERROR) with exact failing keys', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({
        api: '',
        eventsMaxMissedHeartbeats: 0,
        loginFormType: 'kerberos',
      })
    );

    let caught: unknown;
    try {
      await loadRuntimeConfig(fetchMock);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(RuntimeConfigError);
    const err = caught as RuntimeConfigError;
    expect(err.code).toBe('SCHEMA_VALIDATION_ERROR');
    expect(err.issues.map((i) => i.path)).toEqual(
      expect.arrayContaining(['api', 'eventsMaxMissedHeartbeats', 'loginFormType'])
    );
    expect(err.message).toContain('api');
    expect(err.message).toContain('eventsMaxMissedHeartbeats');
  });

  it('throws RuntimeConfigError(NETWORK_ERROR) when fetch rejects', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(loadRuntimeConfig(fetchMock)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });

  it('detects RTL languages from runtime config', () => {
    const cfg = RuntimeConfigSchema.parse({ api: '/api/v1/', defaultLanguage: 'ar' });
    expect(isRtlLanguage(cfg)).toBe(true);
    expect(isRtlLanguage(cfg, 'FA')).toBe(true);
    expect(isRtlLanguage(cfg, 'en')).toBe(false);
  });
});
