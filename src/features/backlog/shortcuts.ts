export type QuickPickerType = 'status' | 'assignee' | 'points' | 'milestone' | 'epic';

const INPUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Strictly bypasses single-key shortcuts while typing inside form inputs,
 * contenteditable regions, command palettes, comboboxes, or CodeMirror 6 editors.
 */
export function isTextInputTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as HTMLElement;
  if (typeof el.tagName === 'string' && INPUT_TAGS.has(el.tagName.toUpperCase())) {
    return true;
  }
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function') {
    if (el.getAttribute('contenteditable') === 'true') return true;
    if (el.hasAttribute('cmdk-input')) return true;
    if (el.getAttribute('role') === 'combobox') return true;
  }
  if (typeof el.closest === 'function') {
    const match = el.closest(
      'input, textarea, select, [contenteditable="true"], [cmdk-input], [role="combobox"], .cm-editor'
    );
    if (match) return true;
  }
  return false;
}

export function mapKeyToPicker(key: string): QuickPickerType | null {
  switch (key.toLowerCase()) {
    case 's':
      return 'status';
    case 'a':
      return 'assignee';
    case 'p':
      return 'points';
    case 'm':
      return 'milestone';
    case 'e':
      return 'epic';
    default:
      return null;
  }
}

/**
 * ActiveStoryTarget priority per DESIGN.md §6:
 * hovered story row takes precedence over J/K keyboard cursor focus.
 */
export function resolveActiveStoryRef(
  hoveredRef: number | null,
  focusedRef: number | null
): number | null {
  return hoveredRef ?? focusedRef;
}

export function getPeekParamFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  return params.get('peek');
}

export function togglePeekParamInUrl(
  storyRef: number,
  onPeekChange?: (peekValue: string | null) => void
): string | null {
  const targetPeek = `us-${storyRef}`;
  const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
  const params = new URLSearchParams(currentSearch);
  const nextPeek = params.get('peek') === targetPeek ? null : targetPeek;

  if (nextPeek) {
    params.set('peek', nextPeek);
  } else {
    params.delete('peek');
  }

  if (typeof window !== 'undefined' && window.history?.replaceState) {
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }

  onPeekChange?.(nextPeek);
  return nextPeek;
}
