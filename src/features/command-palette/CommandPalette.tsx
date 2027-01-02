import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import {
  Columns2,
  ExternalLink,
  Filter,
  FolderKanban,
  Keyboard,
  LayoutList,
  Layers,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { switchThemeInstant } from './shortcuts';
import type { CommandPaletteProps, DensityMode, WorkspaceView } from './types';
import './command-palette.css';

const VIEW_LABELS: Record<WorkspaceView, string> = {
  kanban: 'Kanban',
  backlog: 'Backlog',
  epics: 'Epics',
};

const DENSITY_LABELS: Record<DensityMode, string> = {
  compact: 'Compact (32px)',
  comfortable: 'Comfortable (40px)',
};

/**
 * Zero-latency global Cmd/Ctrl+K command palette (`cmdk` + Radix Dialog).
 *
 * Close & focus contract (US-#23):
 * - Opens in 0ms (no enter animation).
 * - Unmounts cleanly on close (`if (!open) return null`) so Escape never leaves
 *   a semi-transparent ghost overlay or traps focus inside `.cp-input` while
 *   blocking follow-up global shortcuts such as `?`.
 * - Restores focus to the exact previously focused element on close.
 */
export function CommandPalette({
  open,
  onOpenChange,
  stories = [],
  projects = [],
  currentProjectSlug,
  currentView,
  isSplitPlanning = false,
  density = 'compact',
  theme = 'light',
  legacyUrl = null,
  filterPresets = [],
  onSelectStory,
  onSwitchView,
  onToggleSplitPlanning,
  onSwitchProject,
  onChangeDensity,
  onToggleTheme,
  onApplyFilter,
  onOpenLegacy,
  onCreateStory,
  onOpenShortcutsHelp,
}: CommandPaletteProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(open);

  const restorePreviousFocus = useCallback((event?: Event) => {
    const previous = previousFocusRef.current;
    if (previous && previous.isConnected && typeof previous.focus === 'function') {
      event?.preventDefault();
      previous.focus();
      previousFocusRef.current = null;
    } else {
      previousFocusRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (wasOpenRef.current && !open) {
      restorePreviousFocus();
    }
    wasOpenRef.current = open;
  }, [open, restorePreviousFocus]);

  const runAndClose = (action: () => void) => {
    action();
    onOpenChange(false);
  };

  const handleOpenAutoFocus = (event: Event) => {
    if (typeof document !== 'undefined') {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active !== document.body &&
        active !== inputRef.current
      ) {
        previousFocusRef.current = active;
      } else {
        previousFocusRef.current = null;
      }
    }
    event.preventDefault();
    inputRef.current?.focus();
  };

  const handleCloseAutoFocus = (event: Event) => {
    restorePreviousFocus(event);
  };

  const handleEscapeKeyDown = (event: KeyboardEvent) => {
    // Prevent cascading Escape to background overlays (e.g. Peek Dock) and close immediately.
    event.preventDefault();
    onOpenChange(false);
  };

  if (!open) {
    return null;
  }

  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const nextDensity: DensityMode = density === 'compact' ? 'comfortable' : 'compact';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="cp-overlay" />
        <Dialog.Content
          className="cp-dialog-shell"
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
          onEscapeKeyDown={handleEscapeKeyDown}
        >
          <Dialog.Title className="cp-sr-only">Command Palette</Dialog.Title>
          <Dialog.Description className="cp-sr-only">
            Jump to stories by reference or title, switch views, projects, density, theme, or open Legacy Taiga.
          </Dialog.Description>

          <Command className="cp-cmdk-root" label="Search commands and stories" loop>
            <div className="cp-input-row">
              <Search
                size={16}
                strokeWidth={1.5}
                absoluteStrokeWidth
                className="cp-input-icon"
                aria-hidden="true"
              />
              <Command.Input
                ref={inputRef}
                className="cp-input"
                placeholder="Jump to #ref, story title, view, or command…"
              />
            </div>

            <Command.List className="cp-list">
              <Command.Empty className="cp-empty">
                No matching stories or commands.
              </Command.Empty>

              {stories.length > 0 && (
                <Command.Group className="cp-group" heading="Stories">
                  {stories.map((story) => (
                    <Command.Item
                      key={story.id ?? story.ref}
                      value={`#${story.ref} ${story.ref} ${story.subject} ${story.epicName ?? ''}`}
                      className="cp-item"
                      onSelect={() => {
                        runAndClose(() => onSelectStory?.(story));
                      }}
                    >
                      <span className="cp-item-ref">#{story.ref}</span>
                      <span className="cp-item-main">
                        <span className="cp-item-title">{story.subject}</span>
                      </span>
                      {story.statusName && (
                        <span className="cp-item-meta">{story.statusName}</span>
                      )}
                      {story.points !== undefined && story.points !== null && (
                        <span className="cp-item-meta">{story.points} pt</span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {(onSwitchView || onToggleSplitPlanning) && (
                <Command.Group className="cp-group" heading="Views & Planning">
                  {onSwitchView &&
                    (['kanban', 'backlog', 'epics'] as const).map((view) => {
                      const ViewIcon =
                        view === 'kanban'
                          ? FolderKanban
                          : view === 'backlog'
                            ? LayoutList
                            : Layers;
                      return (
                        <Command.Item
                          key={view}
                          value={`Switch view ${VIEW_LABELS[view]} ${view}`}
                          className="cp-item"
                          onSelect={() => {
                            runAndClose(() => onSwitchView(view));
                          }}
                        >
                          <ViewIcon
                            size={16}
                            strokeWidth={1.5}
                            absoluteStrokeWidth
                            className="cp-item-icon"
                            aria-hidden="true"
                          />
                          <span className="cp-item-title">
                            Switch to {VIEW_LABELS[view]}
                          </span>
                          {currentView === view && (
                            <span className="cp-item-meta">Current</span>
                          )}
                        </Command.Item>
                      );
                    })}

                  {onToggleSplitPlanning && (
                    <Command.Item
                      value="Toggle split sprint planning dual column backlog"
                      className="cp-item"
                      onSelect={() => {
                        runAndClose(() => onToggleSplitPlanning());
                      }}
                    >
                      <Columns2
                        size={16}
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        className="cp-item-icon"
                        aria-hidden="true"
                      />
                      <span className="cp-item-title">
                        {isSplitPlanning
                          ? 'Exit split sprint planning'
                          : 'Switch to split sprint planning'}
                      </span>
                    </Command.Item>
                  )}
                </Command.Group>
              )}

              {projects.length > 0 && onSwitchProject && (
                <Command.Group className="cp-group" heading="Projects">
                  {projects.map((project) => (
                    <Command.Item
                      key={project.id}
                      value={`Switch project ${project.name} ${project.slug}`}
                      className="cp-item"
                      onSelect={() => {
                        runAndClose(() => onSwitchProject(project));
                      }}
                    >
                      <FolderKanban
                        size={16}
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        className="cp-item-icon"
                        aria-hidden="true"
                      />
                      <span className="cp-item-title">{project.name}</span>
                      {currentProjectSlug === project.slug && (
                        <span className="cp-item-meta">Active</span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {filterPresets.length > 0 && onApplyFilter && (
                <Command.Group className="cp-group" heading="Quick Filters">
                  {filterPresets.map((preset) => (
                    <Command.Item
                      key={preset.id}
                      value={`Filter ${preset.label} ${preset.description ?? ''} ${(preset.keywords ?? []).join(' ')}`}
                      className="cp-item"
                      onSelect={() => {
                        runAndClose(() => onApplyFilter(preset));
                      }}
                    >
                      <Filter
                        size={16}
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        className="cp-item-icon"
                        aria-hidden="true"
                      />
                      <span className="cp-item-title">{preset.label}</span>
                      {preset.description && (
                        <span className="cp-item-meta">{preset.description}</span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              <Command.Group className="cp-group" heading="Actions & Preferences">
                {onCreateStory && (
                  <Command.Item
                    value="Create new user story"
                    className="cp-item"
                    onSelect={() => {
                      runAndClose(() => onCreateStory());
                    }}
                  >
                    <Plus
                      size={16}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="cp-item-icon"
                      aria-hidden="true"
                    />
                    <span className="cp-item-title">Create new user story</span>
                    <kbd className="cp-kbd">C</kbd>
                  </Command.Item>
                )}

                {onChangeDensity && (
                  <Command.Item
                    value={`Switch density ${nextDensity} compact comfortable`}
                    className="cp-item"
                    onSelect={() => {
                      runAndClose(() => onChangeDensity(nextDensity));
                    }}
                  >
                    <SlidersHorizontal
                      size={16}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="cp-item-icon"
                      aria-hidden="true"
                    />
                    <span className="cp-item-title">
                      Switch density to {DENSITY_LABELS[nextDensity]}
                    </span>
                  </Command.Item>
                )}

                <Command.Item
                  value={`Switch theme ${nextTheme} light dark appearance`}
                  className="cp-item"
                  onSelect={() => {
                    runAndClose(() => {
                      switchThemeInstant(nextTheme);
                      onToggleTheme?.(nextTheme);
                    });
                  }}
                >
                  {nextTheme === 'dark' ? (
                    <Moon
                      size={16}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="cp-item-icon"
                      aria-hidden="true"
                    />
                  ) : (
                    <Sun
                      size={16}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="cp-item-icon"
                      aria-hidden="true"
                    />
                  )}
                  <span className="cp-item-title">
                    Switch theme to {nextTheme === 'dark' ? 'Dark' : 'Light'}
                  </span>
                </Command.Item>

                {onOpenShortcutsHelp && (
                  <Command.Item
                    value="Keyboard shortcuts help cheat sheet"
                    className="cp-item"
                    onSelect={() => {
                      runAndClose(() => onOpenShortcutsHelp());
                    }}
                  >
                    <Keyboard
                      size={16}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="cp-item-icon"
                      aria-hidden="true"
                    />
                    <span className="cp-item-title">Keyboard shortcuts</span>
                    <kbd className="cp-kbd">?</kbd>
                  </Command.Item>
                )}

                {legacyUrl && (
                  <Command.Item
                    value="Open in Legacy Taiga escape hatch classic"
                    className="cp-item"
                    onSelect={() => {
                      runAndClose(() => {
                        if (onOpenLegacy) {
                          onOpenLegacy(legacyUrl);
                        } else if (typeof window !== 'undefined') {
                          window.open(legacyUrl, '_blank', 'noopener,noreferrer');
                        }
                      });
                    }}
                  >
                    <ExternalLink
                      size={16}
                      strokeWidth={1.5}
                      absoluteStrokeWidth
                      className="cp-item-icon"
                      aria-hidden="true"
                    />
                    <span className="cp-item-title">Open in Legacy Taiga</span>
                  </Command.Item>
                )}
              </Command.Group>
            </Command.List>

            <div className="cp-footer" aria-hidden="true">
              <div className="cp-footer-hints">
                <span className="cp-footer-hint">
                  <kbd className="cp-kbd">↑↓</kbd> Navigate
                </span>
                <span className="cp-footer-hint">
                  <kbd className="cp-kbd">↵</kbd> Select
                </span>
                <span className="cp-footer-hint">
                  <kbd className="cp-kbd">Esc</kbd> Close
                </span>
              </div>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
