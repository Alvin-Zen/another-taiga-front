export const PEEK_DOCK_MIN_WIDTH = 420;
export const PEEK_DOCK_DEFAULT_WIDTH = 480;
export const PEEK_DOCK_MAX_RATIO = 0.55;
export const PEEK_DOCK_STORAGE_KEY = 'atf.peekDock.width';
export const PEEK_DOCK_DESKTOP_BREAKPOINT = 1024;

/**
 * Computes the maximum allowed Peek Dock width in pixels (`55%` of container width),
 * floored at `PEEK_DOCK_MIN_WIDTH` so desktop bounds stay valid.
 */
export function getMaxPeekWidth(containerWidth: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return PEEK_DOCK_DEFAULT_WIDTH;
  }
  return Math.max(PEEK_DOCK_MIN_WIDTH, Math.floor(containerWidth * PEEK_DOCK_MAX_RATIO));
}

/**
 * Clamps a requested Peek Dock width into the `[420px, 55%]` contract (`DESIGN.md §7.3`).
 */
export function clampPeekWidth(width: number, containerWidth: number): number {
  const safeWidth = Number.isFinite(width) ? width : PEEK_DOCK_DEFAULT_WIDTH;
  const maxWidth = getMaxPeekWidth(containerWidth);
  return Math.round(Math.min(Math.max(safeWidth, PEEK_DOCK_MIN_WIDTH), maxWidth));
}

/**
 * Reads the persisted Peek Dock width from `localStorage`.
 */
export function readStoredPeekWidth(fallback = PEEK_DOCK_DEFAULT_WIDTH): number {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(PEEK_DOCK_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < PEEK_DOCK_MIN_WIDTH) {
      return fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * Persists the Peek Dock width to `localStorage`.
 */
export function writeStoredPeekWidth(width: number): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PEEK_DOCK_STORAGE_KEY, String(Math.round(width)));
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

/**
 * Returns the adjacent story ref for `J` (next) / `K` (prev) traversal while Peek Dock is open.
 */
export function getAdjacentPeekRef(
  visibleRefs: readonly number[],
  currentRef: number,
  direction: 'next' | 'prev'
): number | null {
  if (visibleRefs.length === 0) return null;
  const idx = visibleRefs.indexOf(currentRef);
  if (idx === -1) {
    return direction === 'next' ? visibleRefs[0] : visibleRefs[visibleRefs.length - 1];
  }
  if (direction === 'next') {
    return idx < visibleRefs.length - 1 ? visibleRefs[idx + 1] : null;
  }
  return idx > 0 ? visibleRefs[idx - 1] : null;
}
