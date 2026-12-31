/**
 * Strict input-state silent bypass guard aligned with DESIGN.md §6.
 * Single-key shortcuts (J, K, Space, S, A, F, /, C) must never fire while typing.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  if (
    target.closest(
      '[contenteditable="true"], [cmdk-input], [role="combobox"], .cm-editor'
    )
  ) {
    return true;
  }
  return false;
}
