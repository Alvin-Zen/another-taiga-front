import type { ShortcutDefinition, ThemeMode } from './types';

/**
 * Single source of truth for global and row-level shortcuts (DESIGN.md §6).
 */
export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  {
    id: 'command-palette',
    keys: ['Mod+K'],
    displayKeys: 'Cmd/Ctrl+K',
    label: 'Open command palette',
    group: 'global',
  },
  {
    id: 'toggle-sidebar',
    keys: ['['],
    displayKeys: '[',
    label: 'Collapse / expand sidebar',
    group: 'global',
  },
  {
    id: 'create-story',
    keys: ['c'],
    displayKeys: 'C',
    label: 'Create new user story',
    group: 'global',
  },
  {
    id: 'focus-filter',
    keys: ['f', '/'],
    displayKeys: 'F / /',
    label: 'Focus inline filter search',
    group: 'global',
  },
  {
    id: 'shortcuts-help',
    keys: ['?'],
    displayKeys: '?',
    label: 'Open shortcuts cheat sheet',
    group: 'global',
  },
  {
    id: 'escape',
    keys: ['Escape'],
    displayKeys: 'Esc',
    label: 'Close top overlay or Peek Dock',
    group: 'global',
  },
  {
    id: 'cursor-next',
    keys: ['j'],
    displayKeys: 'J',
    label: 'Move cursor to next story',
    group: 'navigation',
  },
  {
    id: 'cursor-prev',
    keys: ['k'],
    displayKeys: 'K',
    label: 'Move cursor to previous story',
    group: 'navigation',
  },
  {
    id: 'toggle-peek',
    keys: [' '],
    displayKeys: 'Space',
    label: 'Toggle Push-Aside Peek Dock',
    group: 'navigation',
    requiresActiveStory: true,
  },
  {
    id: 'open-detail',
    keys: ['Enter'],
    displayKeys: 'Enter',
    label: 'Open story detail',
    group: 'navigation',
    requiresActiveStory: true,
  },
  {
    id: 'quick-status',
    keys: ['s'],
    displayKeys: 'S',
    label: 'Change status',
    group: 'quick-edit',
    requiresActiveStory: true,
  },
  {
    id: 'quick-assignee',
    keys: ['a'],
    displayKeys: 'A',
    label: 'Change assignee',
    group: 'quick-edit',
    requiresActiveStory: true,
  },
  {
    id: 'quick-points',
    keys: ['p'],
    displayKeys: 'P',
    label: 'Set story points',
    group: 'quick-edit',
    requiresActiveStory: true,
  },
  {
    id: 'quick-sprint',
    keys: ['m'],
    displayKeys: 'M',
    label: 'Move to sprint (Milestone)',
    group: 'quick-edit',
    requiresActiveStory: true,
  },
  {
    id: 'quick-epic',
    keys: ['e'],
    displayKeys: 'E',
    label: 'Link epic',
    group: 'quick-edit',
    requiresActiveStory: true,
  },
] as const;

/**
 * Switches `[data-theme]` instantaneously without color-transition smear
 * (DESIGN.md §5 / better-motion theme switch suppression recipe).
 */
export function switchThemeInstant(nextTheme: ThemeMode): void {
  if (typeof document === 'undefined') return;

  const style = document.createElement('style');
  style.append(document.createTextNode('*,*::before,*::after{transition:none !important}'));
  document.head.append(style);

  document.documentElement.dataset.theme = nextTheme;
  // Force synchronous style flush so theme tokens apply in one atomic frame
  void document.body.offsetHeight;

  const cleanup = () => style.remove();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      requestAnimationFrame(cleanup);
    });
  } else {
    cleanup();
  }
}

export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function formatModKLabel(isMac = isApplePlatform()): string {
  return isMac ? '⌘K' : 'Ctrl+K';
}
