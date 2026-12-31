import type { ActiveStoryTarget } from './types';

const EDITABLE_TAG_NAMES = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function asElement(target: EventTarget | null): Element | null {
  if (!target || typeof target !== 'object') {
    return null;
  }
  if (typeof Element !== 'undefined' && target instanceof Element) {
    return target;
  }
  if ('nodeType' in target && (target as Node).nodeType === 1) {
    return target as Element;
  }
  if ('parentElement' in target) {
    return (target as Node).parentElement;
  }
  return null;
}

/**
 * Returns true when focus/target is inside an input, textarea, select,
 * contenteditable element, cmdk input, combobox, or CodeMirror 6 `.cm-editor`.
 * Under DESIGN.md §6, all single-key shortcuts must silently bypass.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el) return false;

  if (EDITABLE_TAG_NAMES.has(el.tagName)) {
    return true;
  }

  if (
    el.getAttribute('contenteditable') === 'true' ||
    el.getAttribute('contenteditable') === '' ||
    (el as HTMLElement).isContentEditable
  ) {
    return true;
  }

  if (el.hasAttribute('cmdk-input')) {
    return true;
  }

  if (el.getAttribute('role') === 'combobox') {
    return true;
  }

  if (
    typeof el.closest === 'function' &&
    el.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [cmdk-input], [role="combobox"], .cm-editor'
    )
  ) {
    return true;
  }

  return false;
}

const OVERLAY_ROLE_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/**
 * Returns true when focus/target sits inside another modal dialog, alertdialog,
 * menu, or listbox so background global shortcuts and Escape do not cascade.
 */
export function isInsideModalOrMenuRole(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(OVERLAY_ROLE_SELECTOR));
}

/**
 * Returns true when a key event comes from a native interactive control where
 * Space/Enter should retain native activation instead of triggering Peek/Detail.
 */
export function isNativeInteractiveControl(target: EventTarget | null): boolean {
  const el = asElement(target);
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest('button, a[href], summary, [role="button"], [role="link"], [role="menuitem"]')
  );
}

/**
 * Returns true when Ctrl, Meta, or Alt modifier keys are held.
 */
export function hasDisallowedModifier(event: KeyboardEvent): boolean {
  return event.metaKey || event.ctrlKey || event.altKey;
}

/**
 * Matches the global Cmd/Ctrl+K command palette shortcut (ignoring AltGr/Alt).
 */
export function isCommandPaletteShortcut(event: KeyboardEvent): boolean {
  if (event.altKey || event.shiftKey) return false;
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
}

/**
 * Extracts a positive integer Taiga story ref from `[data-story-ref]` on the
 * element or its nearest ancestor.
 */
export function extractStoryRefFromElement(target: EventTarget | null): number | null {
  const el = asElement(target);
  if (!el || typeof el.closest !== 'function') return null;

  const storyNode = el.closest('[data-story-ref]');
  if (!storyNode) return null;

  const raw = storyNode.getAttribute('data-story-ref');
  if (!raw) return null;

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Resolves ActiveStoryTarget according to DESIGN.md §6 priority:
 * currently hovered card/row (`data-story-ref`) > J/K cursor focused card/row.
 */
export function resolveActiveStoryTarget(
  hoveredRef: number | null,
  cursorRef: number | null
): ActiveStoryTarget | null {
  if (hoveredRef !== null && Number.isFinite(hoveredRef) && hoveredRef > 0) {
    return { ref: hoveredRef, source: 'hover' };
  }
  if (cursorRef !== null && Number.isFinite(cursorRef) && cursorRef > 0) {
    return { ref: cursorRef, source: 'cursor' };
  }
  return null;
}

/**
 * Computes the next/previous story ref when moving the J/K keyboard cursor
 * through visible cards/rows.
 */
export function computeNextCursorRef(
  visibleRefs: readonly number[],
  currentRef: number | null,
  direction: 'next' | 'prev'
): number | null {
  if (visibleRefs.length === 0) return null;

  if (currentRef === null) {
    return direction === 'next' ? visibleRefs[0] : visibleRefs[visibleRefs.length - 1];
  }

  const currentIndex = visibleRefs.indexOf(currentRef);
  if (currentIndex === -1) {
    return direction === 'next' ? visibleRefs[0] : visibleRefs[visibleRefs.length - 1];
  }

  if (direction === 'next') {
    const nextIndex = Math.min(currentIndex + 1, visibleRefs.length - 1);
    return visibleRefs[nextIndex];
  }

  const prevIndex = Math.max(currentIndex - 1, 0);
  return visibleRefs[prevIndex];
}
