import { useEffect, useRef, useState } from 'react';
import {
  computeNextCursorRef,
  extractStoryRefFromElement,
  hasDisallowedModifier,
  isCommandPaletteShortcut,
  isEditableTarget,
  isInsideModalOrMenuRole,
  isNativeInteractiveControl,
  resolveActiveStoryTarget,
} from './activeStoryTarget';
import type {
  QuickEditAction,
  UseGlobalShortcutsOptions,
  UseGlobalShortcutsResult,
} from './types';

const QUICK_EDIT_KEY_MAP = new Map<string, QuickEditAction>([
  ['s', 'status'],
  ['a', 'assignee'],
  ['p', 'points'],
  ['m', 'sprint'],
  ['e', 'epic'],
]);

/**
 * Unified global & row-level muscle-memory keyboard coordinator (DESIGN.md §6).
 *
 * ActiveStoryTarget priority:
 * 1. Hovered card/row carrying `[data-story-ref]`
 * 2. Current J/K cursor focused card/row (`cursorRef`)
 *
 * Bypass invariant:
 * Single-key shortcuts are 100% silenced inside input, textarea, select,
 * `[contenteditable="true"]`, `[cmdk-input]`, `[role="combobox"]`, `.cm-editor`,
 * IME composition, or when Meta/Ctrl/Alt modifiers are held (`Cmd/Ctrl+K` excepted).
 */
export function useGlobalShortcuts(
  options: UseGlobalShortcutsOptions
): UseGlobalShortcutsResult {
  const {
    enabled = true,
    visibleRefs = [],
    cursorRef = null,
    isPaletteOpen = false,
    isHelpOpen = false,
    onOpenPalette,
    onTogglePalette,
    onToggleSidebar,
    onCreateStory,
    onFocusFilter,
    onCursorChange,
    onTogglePeek,
    onOpenDetail,
    onQuickEdit,
    onToggleHelp,
    onEscape,
  } = options;

  const [hoveredRef, setHoveredRef] = useState<number | null>(null);
  const hoveredRefLatest = useRef<number | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    hoveredRefLatest.current = hoveredRef;
  }, [hoveredRef]);

  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;

    const handlePointerOver = (event: PointerEvent | MouseEvent) => {
      const nextRef = extractStoryRefFromElement(event.target);
      if (nextRef !== hoveredRefLatest.current) {
        hoveredRefLatest.current = nextRef;
        setHoveredRef(nextRef);
      }
    };

    const handlePointerOut = (event: PointerEvent | MouseEvent) => {
      const current = extractStoryRefFromElement(event.target);
      if (current === null) return;
      const related = extractStoryRefFromElement(event.relatedTarget);
      if (related !== hoveredRefLatest.current) {
        hoveredRefLatest.current = related;
        setHoveredRef(related);
      }
    };

    document.addEventListener('pointerover', handlePointerOver, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });

    return () => {
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const opts = optionsRef.current;

      // Cmd/Ctrl+K always works, even when focus sits inside an editable control
      if (isCommandPaletteShortcut(event)) {
        event.preventDefault();
        if (opts.onTogglePalette) {
          opts.onTogglePalette();
        } else {
          opts.onOpenPalette?.();
        }
        return;
      }

      // Skip IME composition events
      if (event.isComposing) return;

      // Respect events already consumed by nested popovers, menus, dialogs, or editors
      if (event.defaultPrevented) return;

      // When modal overlays (Command Palette or Shortcuts Help) are open,
      // let Radix Dialog handle Escape and internal navigation.
      if (opts.isPaletteOpen || opts.isHelpOpen) {
        return;
      }

      // Avoid cascading Escape or background single-key shortcuts when focus sits
      // inside another dialog, alertdialog, menu, or listbox.
      if (isInsideModalOrMenuRole(event.target)) {
        return;
      }

      // Escape closes Peek Dock / active secondary overlay when no modal dialog is open
      if (event.key === 'Escape') {
        if (opts.onEscape) {
          opts.onEscape();
        }
        return;
      }

      // 100% silent bypass for modifier chords or editable targets (incl. `.cm-editor`)
      if (hasDisallowedModifier(event) || isEditableTarget(event.target)) {
        return;
      }

      const key = event.key;
      const lowerKey = key.toLowerCase();

      // `?` (typically Shift + /) opens the shortcuts cheat sheet
      if (key === '?') {
        if (opts.onToggleHelp) {
          event.preventDefault();
          opts.onToggleHelp();
        }
        return;
      }

      if (key === '[') {
        if (opts.onToggleSidebar) {
          event.preventDefault();
          opts.onToggleSidebar();
        }
        return;
      }

      if (lowerKey === 'c') {
        if (opts.onCreateStory) {
          event.preventDefault();
          opts.onCreateStory();
        }
        return;
      }

      if (lowerKey === 'f' || key === '/') {
        if (opts.onFocusFilter) {
          event.preventDefault();
          opts.onFocusFilter();
        }
        return;
      }

      if (lowerKey === 'j' || lowerKey === 'k') {
        const direction = lowerKey === 'j' ? 'next' : 'prev';
        const nextRef = computeNextCursorRef(
          opts.visibleRefs ?? [],
          opts.cursorRef ?? null,
          direction
        );
        if (nextRef !== null && opts.onCursorChange) {
          event.preventDefault();
          opts.onCursorChange(nextRef);
        }
        return;
      }

      const activeTarget = resolveActiveStoryTarget(
        hoveredRefLatest.current,
        opts.cursorRef ?? null
      );

      // Preserve native activation for buttons/links when Space or Enter is pressed on them
      if (key === ' ' || key === 'Enter') {
        if (isNativeInteractiveControl(event.target)) return;
        if (!activeTarget) return;

        if (key === ' ' && opts.onTogglePeek) {
          event.preventDefault();
          opts.onTogglePeek(activeTarget);
          return;
        }
        if (key === 'Enter' && opts.onOpenDetail) {
          event.preventDefault();
          opts.onOpenDetail(activeTarget);
          return;
        }
        return;
      }

      // Row-level quick-edit commands (S, A, P, M, E) targeting ActiveStoryTarget
      const quickAction = QUICK_EDIT_KEY_MAP.get(lowerKey);
      if (quickAction && activeTarget && opts.onQuickEdit) {
        event.preventDefault();
        opts.onQuickEdit(quickAction, activeTarget);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    enabled,
    visibleRefs,
    cursorRef,
    isPaletteOpen,
    isHelpOpen,
    onOpenPalette,
    onTogglePalette,
    onToggleSidebar,
    onCreateStory,
    onFocusFilter,
    onCursorChange,
    onTogglePeek,
    onOpenDetail,
    onQuickEdit,
    onToggleHelp,
    onEscape,
  ]);

  return {
    hoveredRef,
    activeStoryTarget: resolveActiveStoryTarget(hoveredRef, cursorRef),
  };
}
