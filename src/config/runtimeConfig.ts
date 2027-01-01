import { z } from 'zod';

/**
 * Public Taiga 6 `/conf.json` runtime configuration contract.
 * Parsed strictly at browser boot before mounting the application shell.
 */
export const RuntimeConfigSchema = z.object({
  api: z.string().min(1),
  eventsUrl: z.string().min(1).nullable().default(null),
  legacyUrl: z.string().min(1).nullable().optional(),
  eventsMaxMissedHeartbeats: z.number().int().positive().default(5),
  eventsHeartbeatIntervalTime: z.number().int().positive().default(60_000),
  eventsReconnectTryInterval: z.number().int().positive().default(10_000),
  defaultLanguage: z.string().min(2).default('en'),
  publicRegisterEnabled: z.boolean().default(false),
  loginFormType: z.enum(['normal', 'ldap']).default('normal'),
  contribPlugins: z.array(z.string()).default([]),
  maxUploadFileSize: z.number().int().positive().nullable().default(null),
  enableGithubAuth: z.boolean().optional(),
  enableGitlabAuth: z.boolean().optional(),
  enableOidcAuth: z.boolean().optional(),
  baseHref: z.string().min(1).default('/'),
  defaultLoginEnabled: z.boolean().default(true),
  rtlLanguages: z.array(z.string()).default(['ar', 'fa', 'he']),
  debug: z.boolean().default(false),
  debugInfo: z.boolean().default(false),
  gitHubClientId: z.string().optional(),
  gitLabClientId: z.string().optional(),
  gitLabUrl: z.string().optional(),
  supportUrl: z.string().nullable().optional(),
  privacyPolicyUrl: z.string().nullable().optional(),
  termsOfServiceUrl: z.string().nullable().optional(),
});

export type RuntimeConfig = z.infer<typeof RuntimeConfigSchema>;

export type RuntimeConfigErrorCode =
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_CONTENT_TYPE'
  | 'INVALID_JSON'
  | 'SCHEMA_VALIDATION_ERROR';

export interface RuntimeConfigIssue {
  path: string;
  message: string;
}

export interface RuntimeConfigErrorDetails {
  httpStatus?: number;
  contentType?: string;
  issues?: RuntimeConfigIssue[];
  cause?: unknown;
}

/**
 * Structured error thrown when `/conf.json` cannot be fetched, parsed, or validated.
 */
export class RuntimeConfigError extends Error {
  readonly code: RuntimeConfigErrorCode;
  readonly httpStatus?: number;
  readonly contentType?: string;
  readonly issues: RuntimeConfigIssue[];

  constructor(
    code: RuntimeConfigErrorCode,
    message: string,
    details: RuntimeConfigErrorDetails = {}
  ) {
    super(message, { cause: details.cause });
    this.name = 'RuntimeConfigError';
    this.code = code;
    this.httpStatus = details.httpStatus;
    this.contentType = details.contentType;
    this.issues = details.issues ?? [];
  }
}

function formatZodIssues(error: z.ZodError): RuntimeConfigIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : '(root)',
    message: issue.message,
  }));
}

/**
 * Fetches `/conf.json` with `cache: 'no-store'`, verifies JSON content-type,
 * and validates against `RuntimeConfigSchema`.
 */
export async function loadRuntimeConfig(
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<RuntimeConfig> {
  let response: Response;
  try {
    response = await fetchImpl('/conf.json', { cache: 'no-store' });
  } catch (error) {
    throw new RuntimeConfigError(
      'NETWORK_ERROR',
      `Failed to fetch /conf.json: ${error instanceof Error ? error.message : 'Network error'}`,
      { cause: error }
    );
  }

  if (!response.ok) {
    throw new RuntimeConfigError(
      'HTTP_ERROR',
      `Failed to load /conf.json (HTTP ${response.status})`,
      { httpStatus: response.status }
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new RuntimeConfigError(
      'INVALID_CONTENT_TYPE',
      `Invalid /conf.json content-type "${contentType}" (check Nginx try_files =404 rule)`,
      { contentType, httpStatus: response.status }
    );
  }

  let raw: unknown;
  try {
    const bodyText = await response.text();
    raw = JSON.parse(bodyText);
  } catch (error) {
    throw new RuntimeConfigError(
      'INVALID_JSON',
      `Malformed JSON in /conf.json: ${error instanceof Error ? error.message : 'Parse error'}`,
      { cause: error, contentType, httpStatus: response.status }
    );
  }

  const parsed = RuntimeConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = formatZodIssues(parsed.error);
    const keySummary = issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    throw new RuntimeConfigError(
      'SCHEMA_VALIDATION_ERROR',
      `Invalid /conf.json schema (${keySummary})`,
      { issues, contentType, httpStatus: response.status }
    );
  }

  return parsed.data;
}

/**
 * Determines whether the active language uses right-to-left layout direction.
 */
export function isRtlLanguage(config: RuntimeConfig, language = config.defaultLanguage): boolean {
  const normalized = language.trim().toLowerCase();
  return config.rtlLanguages.some((rtl) => rtl.trim().toLowerCase() === normalized);
}
