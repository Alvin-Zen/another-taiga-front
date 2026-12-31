import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSessionId,
  getOrCreateSessionId,
  getSessionIdHeaders,
  resetSessionIdForTests,
  SESSION_ID_HEADER,
} from './sessionId';

describe('sessionId', () => {
  afterEach(() => {
    resetSessionIdForTests();
    vi.restoreAllMocks();
  });

  it('generates one persistent UUID per tab and reuses it across calls', () => {
    const first = getOrCreateSessionId();
    const second = getOrCreateSessionId();

    expect(first).toBe(second);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  it('builds X-Session-Id header matching the tab sessionId', () => {
    const sessionId = getOrCreateSessionId();
    expect(getSessionIdHeaders()).toEqual({
      [SESSION_ID_HEADER]: sessionId,
    });
    expect(getSessionIdHeaders('custom-tab-id')).toEqual({
      'X-Session-Id': 'custom-tab-id',
    });
  });

  it('creates distinct IDs via createSessionId for multi-tab simulation', () => {
    const tabA = createSessionId();
    const tabB = createSessionId();
    expect(tabA).not.toBe(tabB);
  });

  it('falls back to crypto.getRandomValues RFC 4122 v4 UUID when randomUUID is missing', () => {
    const originalCrypto = globalThis.crypto;
    const mockCrypto = {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i += 1) {
          arr[i] = i * 11;
        }
        return arr;
      },
    };
    Object.defineProperty(globalThis, 'crypto', {
      value: mockCrypto,
      configurable: true,
    });

    try {
      const id = getOrCreateSessionId();
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        value: originalCrypto,
        configurable: true,
      });
    }
  });
});
