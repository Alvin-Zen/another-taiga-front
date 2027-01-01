import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef } from 'react';
import { useI18n, type TranslationKey } from '../../i18n';
import { SHORTCUT_DEFINITIONS } from './shortcuts';
import type { ShortcutDefinition, ShortcutHelpDialogProps } from './types';
import './command-palette.css';

const SHORTCUT_LABEL_KEYS: Record<string, TranslationKey> = {
  'command-palette': 'shortcutsHelp.items.commandPalette',
  'toggle-sidebar': 'shortcutsHelp.items.toggleSidebar',
  'create-story': 'shortcutsHelp.items.createStory',
  'focus-filter': 'shortcutsHelp.items.focusFilter',
  'shortcuts-help': 'shortcutsHelp.items.shortcutsHelp',
  escape: 'shortcutsHelp.items.escape',
  'cursor-next': 'shortcutsHelp.items.cursorNext',
  'cursor-prev': 'shortcutsHelp.items.cursorPrev',
  'toggle-peek': 'shortcutsHelp.items.togglePeek',
  'open-detail': 'shortcutsHelp.items.openDetail',
  'quick-status': 'shortcutsHelp.items.quickStatus',
  'quick-assignee': 'shortcutsHelp.items.quickAssignee',
  'quick-points': 'shortcutsHelp.items.quickPoints',
  'quick-sprint': 'shortcutsHelp.items.quickSprint',
  'quick-epic': 'shortcutsHelp.items.quickEpic',
};

const GROUP_ORDER: readonly {
  key: ShortcutDefinition['group'];
  titleKey: 'shortcutsHelp.groups.global' | 'shortcutsHelp.groups.navigation' | 'shortcutsHelp.groups.quickEdit';
}[] = [
  { key: 'global', titleKey: 'shortcutsHelp.groups.global' },
  { key: 'navigation', titleKey: 'shortcutsHelp.groups.navigation' },
  { key: 'quick-edit', titleKey: 'shortcutsHelp.groups.quickEdit' },
];

/**
 * Centered keyboard shortcuts cheat sheet modal triggered by `?`.
 *
 * Motion contract (DESIGN.md §5):
 * - Enter: 200ms ease-out from scale(0.98).
 * - Exit: 150ms ease-out to scale(0.99).
 * - Restores focus to the previous element on close.
 */
export function ShortcutHelpDialog({
  open,
  onOpenChange,
  shortcuts = SHORTCUT_DEFINITIONS,
}: ShortcutHelpDialogProps) {
  const { t } = useI18n();
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleOpenAutoFocus = () => {
    if (typeof document !== 'undefined') {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active !== document.body &&
        active !== closeBtnRef.current
      ) {
        previousFocusRef.current = active;
      } else {
        previousFocusRef.current = null;
      }
    }
  };

  const handleCloseAutoFocus = (event: Event) => {
    const previous = previousFocusRef.current;
    if (previous && previous.isConnected && typeof previous.focus === 'function') {
      event.preventDefault();
      previous.focus();
      previousFocusRef.current = null;
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="cp-overlay" />
        <Dialog.Content
          className="cp-help-shell"
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
        >
          <div className="cp-help-header">
            <div>
              <Dialog.Title className="cp-help-title">
                {t('shortcutsHelp.title')}
              </Dialog.Title>
              <Dialog.Description className="cp-help-desc">
                {t('shortcutsHelp.description')}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                ref={closeBtnRef}
                type="button"
                className="cp-close-btn"
                aria-label={t('shortcutsHelp.closeLabel')}
              >
                <X size={16} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="cp-help-body">
            {GROUP_ORDER.map((group) => {
              const items = shortcuts.filter((item) => item.group === group.key);
              if (items.length === 0) return null;
              return (
                <section key={group.key} aria-labelledby={`cp-help-group-${group.key}`}>
                  <h3
                    id={`cp-help-group-${group.key}`}
                    className="cp-help-section-title"
                  >
                    {t(group.titleKey)}
                  </h3>
                  <ul className="cp-help-list">
                    {items.map((item) => (
                      <li key={item.id} className="cp-help-row">
                        <span className="cp-help-label">
                          {SHORTCUT_LABEL_KEYS[item.id] ? t(SHORTCUT_LABEL_KEYS[item.id]) : item.label}
                        </span>
                        <kbd className="cp-kbd">{item.displayKeys}</kbd>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
