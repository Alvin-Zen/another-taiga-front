import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { isRtlLanguage, type RuntimeConfig } from '../config/runtimeConfig';
import { en } from './en';
import type { I18nDictionary, LocaleCode, TextDirection, TranslationParams } from './types';
import { zhHans } from './zh-Hans';

export {
  getMessages,
  normalizeLocale,
  t,
  type MessageKey,
  type SupportedLocale,
} from './shell';
export type { I18nDictionary, LocaleCode, TextDirection, TranslationParams } from './types';
export { en } from './en';
export { zhHans } from './zh-Hans';

export const dictionaries: Record<LocaleCode, I18nDictionary> = {
  en,
  'zh-Hans': zhHans,
};

export const DEFAULT_RUNTIME_CONFIG: RuntimeConfig = {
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
};

/**
 * Normalizes underscore-separated tags (e.g. `zh_Hans_CN`, `pt_BR`) into BCP-47 hyphenated form.
 */
export function normalizeLanguageTag(language: string): string {
  return language.trim().replace(/_/g, '-');
}

function createSafeNumberFormatter(
  language: string,
  fallbackLocale: LocaleCode
): Intl.NumberFormat {
  const candidate = normalizeLanguageTag(language) || fallbackLocale;
  try {
    return new Intl.NumberFormat(candidate);
  } catch {
    return new Intl.NumberFormat(fallbackLocale);
  }
}

/**
 * Resolves any BCP-47 language tag to a supported local dictionary.
 */
export function resolveLocale(language?: string | null): LocaleCode {
  if (!language) return 'en';
  const normalized = normalizeLanguageTag(language).toLowerCase();
  if (
    normalized === 'zh' ||
    normalized === 'zh-cn' ||
    normalized === 'zh-hans' ||
    normalized.startsWith('zh-hans-') ||
    normalized === 'zh-sg'
  ) {
    return 'zh-Hans';
  }
  return 'en';
}

/**
 * Synchronizes `<html dir="..." lang="...">` using `isRtlLanguage(config, language)`.
 */
export function syncDocumentDirection(
  config: RuntimeConfig,
  language?: string | null,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): TextDirection {
  const effectiveLanguage =
    normalizeLanguageTag(language?.trim() || config.defaultLanguage || 'en') || 'en';
  const dir: TextDirection = isRtlLanguage(config, effectiveLanguage) ? 'rtl' : 'ltr';
  if (doc?.documentElement) {
    doc.documentElement.setAttribute('dir', dir);
    doc.documentElement.setAttribute('lang', effectiveLanguage);
  }
  return dir;
}

type NestedKeys<T, Prefix extends string = ''> = T extends string
  ? Prefix
  : {
      [K in keyof T & string]: NestedKeys<T[K], Prefix extends '' ? K : `${Prefix}.${K}`>;
    }[keyof T & string];

export type TranslationKey = NestedKeys<I18nDictionary>;

function getNestedValue(obj: unknown, keyPath: string): string | undefined {
  const parts = keyPath.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, token: string) => {
    if (Object.prototype.hasOwnProperty.call(params, token)) {
      return String(params[token]);
    }
    return match;
  });
}

export function translate(
  locale: LocaleCode,
  key: TranslationKey,
  params?: TranslationParams
): string {
  const template =
    getNestedValue(dictionaries[locale], key) ?? getNestedValue(dictionaries.en, key) ?? key;
  return interpolate(template, params);
}

/**
 * Formats story counts using `Intl.PluralRules` and `Intl.NumberFormat` instead of string concat.
 */
export function formatStoryCount(locale: LocaleCode, count: number): string {
  const rule = new Intl.PluralRules(locale).select(count);
  const formatted = new Intl.NumberFormat(locale).format(count);
  const key: TranslationKey =
    rule === 'one' ? 'epics.row.storyCountOne' : 'epics.row.storyCountOther';
  return translate(locale, key, { count: formatted });
}

export interface I18nContextValue {
  locale: LocaleCode;
  language: string;
  dir: TextDirection;
  setLanguage: (nextLanguage: string) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (value: number) => string;
  formatStoryCount: (count: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export interface I18nProviderProps {
  config?: RuntimeConfig;
  initialLanguage?: string;
  language?: string;
  onLanguageChange?: (language: string) => void;
  children: ReactNode;
}

export function I18nProvider({
  config = DEFAULT_RUNTIME_CONFIG,
  initialLanguage,
  language: controlledLanguage,
  onLanguageChange,
  children,
}: I18nProviderProps) {
  const [internalLanguage, setInternalLanguage] = useState<string>(
    () => initialLanguage ?? config.defaultLanguage ?? 'en'
  );
  const activeLanguage = controlledLanguage ?? internalLanguage;
  const normalizedLanguage = normalizeLanguageTag(activeLanguage);
  const locale = resolveLocale(activeLanguage);
  const dir: TextDirection = isRtlLanguage(config, normalizedLanguage || activeLanguage)
    ? 'rtl'
    : 'ltr';

  useEffect(() => {
    syncDocumentDirection(config, activeLanguage);
  }, [config, activeLanguage]);

  const setLanguage = useCallback(
    (nextLanguage: string) => {
      if (controlledLanguage === undefined) {
        setInternalLanguage(nextLanguage);
      }
      onLanguageChange?.(nextLanguage);
    },
    [controlledLanguage, onLanguageChange]
  );

  const value = useMemo<I18nContextValue>(() => {
    const numberFormatter = createSafeNumberFormatter(activeLanguage, locale);
    return {
      locale,
      language: activeLanguage,
      dir,
      setLanguage,
      t: (key, params) => translate(locale, key, params),
      formatNumber: (n) => numberFormatter.format(n),
      formatStoryCount: (count) => formatStoryCount(locale, count),
    };
  }, [activeLanguage, dir, locale, setLanguage]);

  return createElement(I18nContext.Provider, { value }, children);
}

/**
 * Reads the active i18n context, falling back gracefully to English if used standalone.
 */
export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;
  return {
    locale: 'en',
    language: 'en',
    dir: 'ltr',
    setLanguage: () => {},
    t: (key, params) => translate('en', key, params),
    formatNumber: (n) => new Intl.NumberFormat('en').format(n),
    formatStoryCount: (count) => formatStoryCount('en', count),
  };
}
