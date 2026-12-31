/**
 * Tab-scoped session identity shared between REST `X-Session-Id` headers
 * and the `taiga-events` WebSocket `auth` handshake.
 *
 * Implements ADR-0001 §3 & Roadmap §3 Trap 3 so this browser tab can
 * reliably recognize and suppress its own broadcast echoes.
 */
export const SESSION_ID_HEADER = 'X-Session-Id';

let tabSessionId: string | null = null;

function generateUuidV4(): string {
  if (typeof globalThis.crypto !== 'undefined') {
    if (typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }

    if (typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      // Set RFC 4122 version (4) and variant (10xx) bits
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
      return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
    }
  }

  throw new Error('Secure Web Crypto API is unavailable to generate tab sessionId');
}

/**
 * Returns the persistent `crypto.randomUUID()` session identifier for the
 * current browser tab, creating it lazily on first access.
 */
export function getOrCreateSessionId(): string {
  if (tabSessionId === null) {
    tabSessionId = generateUuidV4();
  }
  return tabSessionId;
}

/**
 * Returns the HTTP header map carrying this tab's `X-Session-Id` value.
 */
export function getSessionIdHeaders(sessionId = getOrCreateSessionId()): Record<string, string> {
  return { [SESSION_ID_HEADER]: sessionId };
}

/**
 * Creates a fresh isolated session identifier (useful for tests or multi-tab simulation).
 */
export function createSessionId(): string {
  return generateUuidV4();
}

/**
 * Resets the cached module-level session identifier. Intended for unit tests only.
 */
export function resetSessionIdForTests(): void {
  tabSessionId = null;
}
