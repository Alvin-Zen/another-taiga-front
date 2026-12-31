const SAFE_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const SAFE_IMAGE_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Sanitizes URLs rendered by react-markdown GFM preview to prevent XSS.
 * Blocks javascript:, vbscript:, data:text/html, and other dangerous schemes.
 */
export function sanitizePreviewUrl(rawUrl: string, kind: 'link' | 'image' = 'link'): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Block protocol-relative URLs (e.g. //evil.example, /\evil.example, \\evil.example).
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.startsWith('\\\\')) {
    return '';
  }

  // Relative paths, fragments, and query links are safe.
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('?')
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    const allowed = kind === 'image' ? SAFE_IMAGE_PROTOCOLS : SAFE_LINK_PROTOCOLS;
    if (allowed.has(parsed.protocol)) {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}
