import { afterEach, describe, expect, it } from 'vitest';
import type { RuntimeConfig } from '../config/runtimeConfig';
import {
  DEFAULT_RUNTIME_CONFIG,
  dictionaries,
  formatStoryCount,
  resolveLocale,
  syncDocumentDirection,
  translate,
} from './index';

function collectLeafEntries(
  obj: Record<string, unknown>,
  prefix = ''
): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      entries.push([fullKey, value]);
    } else if (value && typeof value === 'object') {
      entries.push(...collectLeafEntries(value as Record<string, unknown>, fullKey));
    }
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{([A-Za-z0-9_]+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe('i18n dictionaries and parity', () => {
  it('maintains 100% key parity and placeholder parity between en and zh-Hans', () => {
    const enEntries = collectLeafEntries(dictionaries.en as unknown as Record<string, unknown>);
    const zhEntries = collectLeafEntries(
      dictionaries['zh-Hans'] as unknown as Record<string, unknown>
    );

    const enMap = new Map(enEntries);
    const zhMap = new Map(zhEntries);

    expect([...zhMap.keys()].sort()).toEqual([...enMap.keys()].sort());

    for (const [key, enValue] of enMap.entries()) {
      const zhValue = zhMap.get(key);
      expect(enValue.trim().length, `en:${key} should be non-empty`).toBeGreaterThan(0);
      expect(zhValue?.trim().length ?? 0, `zh-Hans:${key} should be non-empty`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(zhValue ?? ''),
        `Placeholder mismatch for key "${key}"`
      ).toEqual(extractPlaceholders(enValue));
    }
  });

  it('resolves language variants cleanly', () => {
    expect(resolveLocale('zh-Hans')).toBe('zh-Hans');
    expect(resolveLocale('zh-CN')).toBe('zh-Hans');
    expect(resolveLocale('zh_Hans_CN')).toBe('zh-Hans');
    expect(resolveLocale('zh')).toBe('zh-Hans');
    expect(resolveLocale('en-US')).toBe('en');
    expect(resolveLocale('ar')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
  });

  it('interpolates parameters and formats pluralized story counts', () => {
    expect(
      translate('en', 'epics.row.progressSummary', { closed: 3, total: 5, percent: 60 })
    ).toBe('3 of 5 stories closed (60%)');
    expect(
      translate('zh-Hans', 'epics.row.progressSummary', { closed: 3, total: 5, percent: 60 })
    ).toBe('已完成 3/5 个故事（60%）');

    expect(formatStoryCount('en', 1)).toBe('1 story');
    expect(formatStoryCount('en', 4)).toBe('4 stories');
    expect(formatStoryCount('zh-Hans', 1)).toBe('1 个故事');
    expect(formatStoryCount('zh-Hans', 4)).toBe('4 个故事');
  });
});

describe('RTL document direction sync', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  it('sets dir="rtl" and lang for ar, fa, and he via isRtlLanguage', () => {
    const config: RuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };

    for (const lang of ['ar', 'fa', 'he']) {
      expect(syncDocumentDirection(config, lang)).toBe('rtl');
      expect(document.documentElement.getAttribute('dir')).toBe('rtl');
      expect(document.documentElement.getAttribute('lang')).toBe(lang);
    }
  });

  it('sets dir="ltr" for en and zh-Hans', () => {
    const config: RuntimeConfig = { ...DEFAULT_RUNTIME_CONFIG };

    for (const lang of ['en', 'zh-Hans']) {
      expect(syncDocumentDirection(config, lang)).toBe('ltr');
      expect(document.documentElement.getAttribute('dir')).toBe('ltr');
      expect(document.documentElement.getAttribute('lang')).toBe(lang);
    }
  });
});
