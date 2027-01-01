import { useEffect, type ReactNode } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  BookOpen,
  Bug,
  ChevronDown,
  ExternalLink,
  KanbanSquare,
  Layers,
  ListTodo,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Rows3,
  Rows4,
  Settings,
  Sun,
} from 'lucide-react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from '../components/ui';
import { isEditableTarget } from '../features/command-palette';
import type { ProjectSummary } from '../features/projects';
import { t, translate, type SupportedLocale } from '../i18n';
import { usePreferences } from './PreferencesContext';
import './app-shell.css';

export type ShellViewKey = 'kanban' | 'backlog' | 'epics' | 'issues' | 'wiki' | 'admin' | 'story';

export interface AppShellProps {
  locale: SupportedLocale;
  projectSlug?: string;
  projectName?: string;
  projects?: ProjectSummary[];
  activeView: ShellViewKey;
  legacyUrl: string | null;
  filterSlot?: ReactNode;
  primaryActionSlot?: ReactNode;
  peekSlot?: ReactNode;
  onSelectProject?: (slug: string) => void;
  onNavigateView?: (view: 'kanban' | 'backlog' | 'epics' | 'issues' | 'wiki' | 'admin') => void;
  onLogout?: () => void;
  userDisplayName?: string;
  children: ReactNode;
}

interface NavItemConfig {
  key: 'kanban' | 'backlog' | 'epics' | 'issues' | 'wiki' | 'admin';
  labelKey: 'viewKanban' | 'viewBacklog' | 'viewEpics' | 'viewIssues' | 'viewWiki' | 'viewAdmin';
  icon: typeof KanbanSquare;
  group: 'workspace' | 'legacy';
}

const NAV_ITEMS: readonly NavItemConfig[] = [
  { key: 'kanban', labelKey: 'viewKanban', icon: KanbanSquare, group: 'workspace' },
  { key: 'backlog', labelKey: 'viewBacklog', icon: ListTodo, group: 'workspace' },
  { key: 'epics', labelKey: 'viewEpics', icon: Layers, group: 'workspace' },
  { key: 'issues', labelKey: 'viewIssues', icon: Bug, group: 'workspace' },
  { key: 'wiki', labelKey: 'viewWiki', icon: BookOpen, group: 'legacy' },
  { key: 'admin', labelKey: 'viewAdmin', icon: Settings, group: 'legacy' },
];

const VIEW_TABS: readonly {
  key: 'kanban' | 'backlog' | 'epics' | 'issues';
  labelKey: 'viewKanban' | 'viewBacklog' | 'viewEpics' | 'viewIssues';
}[] = [
  { key: 'kanban', labelKey: 'viewKanban' },
  { key: 'backlog', labelKey: 'viewBacklog' },
  { key: 'epics', labelKey: 'viewEpics' },
  { key: 'issues', labelKey: 'viewIssues' },
];

/**
 * 100dvh single-screen Linear-grade workbench shell (DESIGN.md §2).
 * - Outer frame: `height: 100dvh; width: 100%; overflow: hidden` (never `100vw`).
 * - Single-row `44px` topbar with project switcher, view tabs, filter slot, dual-density,
 *   instant theme toggle, and "Open in Legacy Taiga" escape door.
 * - Collapsible left rail (`220px` expanded / `48px` icon rail) toggled via `[` key or button.
 * - Main stage sets `min-width: 0; min-height: 0` to reserve Wave 4 Push-Aside Peek Dock space.
 */
export function AppShell({
  locale,
  projectSlug,
  projectName,
  projects = [],
  activeView,
  legacyUrl,
  filterSlot,
  primaryActionSlot,
  peekSlot,
  onSelectProject,
  onNavigateView,
  onLogout,
  userDisplayName,
  children,
}: AppShellProps) {
  const { sidebarCollapsed, toggleSidebar, density, toggleDensity, theme, toggleTheme } =
    usePreferences();

  // Global `[` shortcut to collapse/expand left navigation rail (silently bypassed in inputs)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== '[') return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      toggleSidebar();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar]);

  const currentProjectLabel = projectName ?? projectSlug ?? t(locale, 'projectsLabel');
  const workspaceItems = NAV_ITEMS.filter((item) => item.group === 'workspace');
  const legacyItems = NAV_ITEMS.filter((item) => item.group === 'legacy');

  function renderNavItem(item: NavItemConfig) {
    const label = t(locale, item.labelKey);
    const isActive = activeView === item.key;

    const buttonEl = (
      <button
        key={item.key}
        type="button"
        className="shell-nav-item"
        data-active={isActive ? 'true' : 'false'}
        aria-current={isActive ? 'page' : undefined}
        aria-label={sidebarCollapsed ? label : undefined}
        onClick={() => onNavigateView?.(item.key)}
      >
        <span className="shell-nav-icon" aria-hidden="true">
          <Icon icon={item.icon} size={16} textWeight={isActive ? 600 : 500} />
        </span>
        {!sidebarCollapsed && <span className="shell-nav-label">{label}</span>}
      </button>
    );

    if (!sidebarCollapsed) {
      return buttonEl;
    }

    return (
      <Tooltip.Root key={item.key} delayDuration={150}>
        <Tooltip.Trigger asChild>{buttonEl}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="shell-tooltip" side="right" sideOffset={8}>
            {label}
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    );
  }

  return (
    <Tooltip.Provider delayDuration={150}>
      <div
        className="shell-root"
        data-sidebar-collapsed={sidebarCollapsed ? 'true' : 'false'}
        data-peek-open={peekSlot ? 'true' : 'false'}
      >
        <a href="#main-content" className="shell-skip-link">
          {t(locale, 'skipToContent')}
        </a>

        {/* Single-row 44px global topbar */}
        <header className="shell-topbar" role="banner">
          <div className="shell-topbar-leading">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shell-sidebar-toggle"
              onClick={toggleSidebar}
              aria-expanded={!sidebarCollapsed}
              aria-label={
                sidebarCollapsed ? t(locale, 'expandSidebar') : t(locale, 'collapseSidebar')
              }
              title={`${
                sidebarCollapsed ? t(locale, 'expandSidebar') : t(locale, 'collapseSidebar')
              } ([)`}
            >
              <Icon
                icon={sidebarCollapsed ? PanelLeftOpen : PanelLeftClose}
                size={16}
                textWeight={500}
                directional
              />
            </Button>

            {/* Project breadcrumb switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="shell-project-switcher"
                  aria-label={`${t(locale, 'switchProject')}: ${currentProjectLabel}`}
                >
                  <span className="shell-project-name">{currentProjectLabel}</span>
                  <span className="shell-project-caret" aria-hidden="true">
                    <Icon icon={ChevronDown} size={13} textWeight={500} />
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" sideOffset={6}>
                <DropdownMenuLabel>{t(locale, 'projectsLabel')}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {projects.length > 0 ? (
                  projects.map((proj) => (
                    <DropdownMenuItem
                      key={proj.id}
                      onSelect={() => onSelectProject?.(proj.slug)}
                    >
                      <span>{proj.name}</span>
                    </DropdownMenuItem>
                  ))
                ) : (
                  <DropdownMenuItem disabled>
                    <span>{currentProjectLabel}</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* View switcher (Kanban / Backlog / Epics) */}
            {projectSlug && (
              <nav
                className="shell-view-tabs"
                aria-label={translate(locale === 'zh' ? 'zh-Hans' : 'en', 'appShell.viewSwitcher')}
              >
                {VIEW_TABS.map((tab) => {
                  const isActive = activeView === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      className="shell-view-tab"
                      data-active={isActive ? 'true' : 'false'}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => onNavigateView?.(tab.key)}
                    >
                      {t(locale, tab.labelKey)}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {/* Inline filter capsule slot */}
          {filterSlot && <div className="shell-topbar-center">{filterSlot}</div>}

          {/* Trailing utility controls */}
          <div className="shell-topbar-trailing">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shell-density-toggle"
              onClick={toggleDensity}
              aria-pressed={density === 'comfortable'}
              aria-label={t(locale, 'densityToggleLabel')}
              leadingIcon={
                <Icon icon={density === 'compact' ? Rows4 : Rows3} size={14} textWeight={500} />
              }
              title={
                density === 'compact'
                  ? t(locale, 'densityCompact')
                  : t(locale, 'densityComfortable')
              }
            >
              <span className="shell-density-label tabular-nums">
                {density === 'compact'
                  ? t(locale, 'densityCompact')
                  : t(locale, 'densityComfortable')}
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="shell-icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t(locale, 'themeDark') : t(locale, 'themeLight')}
              title={theme === 'dark' ? t(locale, 'themeDark') : t(locale, 'themeLight')}
            >
              <Icon icon={theme === 'dark' ? Sun : Moon} size={14} textWeight={500} />
            </Button>

            {legacyUrl && (
              <a
                href={legacyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shell-legacy-link"
                aria-label={t(locale, 'openLegacyTaiga')}
                title={t(locale, 'openLegacyTaiga')}
              >
                <span className="shell-legacy-label">{t(locale, 'openLegacyTaiga')}</span>
                <Icon icon={ExternalLink} size={13} textWeight={500} directional />
              </a>
            )}

            {primaryActionSlot}
          </div>
        </header>

        {/* Body row: Collapsible Left Rail + Main Stage + Peek Dock slot */}
        <div className="shell-body">
          <nav
            className="shell-sidebar scroll-contain"
            data-collapsed={sidebarCollapsed ? 'true' : 'false'}
            aria-label={t(locale, 'navLabel')}
          >
            <div className="shell-nav-group">
              {!sidebarCollapsed && (
                <div className="shell-nav-section-label">{t(locale, 'sectionWorkspace')}</div>
              )}
              {workspaceItems.map(renderNavItem)}
            </div>

            <div className="shell-nav-group">
              {!sidebarCollapsed && (
                <div className="shell-nav-section-label">{t(locale, 'sectionLegacy')}</div>
              )}
              {legacyItems.map(renderNavItem)}
            </div>

            <div className="shell-sidebar-footer">
              {onLogout && (
                <Tooltip.Root delayDuration={150}>
                  <Tooltip.Trigger asChild>
                    <button
                      type="button"
                      className="shell-nav-item"
                      onClick={onLogout}
                      aria-label={
                        userDisplayName
                          ? `${t(locale, 'signOut')} (${userDisplayName})`
                          : t(locale, 'signOut')
                      }
                    >
                      <span className="shell-nav-icon" aria-hidden="true">
                        <Icon icon={LogOut} size={16} textWeight={500} directional />
                      </span>
                      {!sidebarCollapsed && (
                        <span className="shell-nav-label">
                          {userDisplayName ?? t(locale, 'signOut')}
                        </span>
                      )}
                    </button>
                  </Tooltip.Trigger>
                  {sidebarCollapsed && (
                    <Tooltip.Portal>
                      <Tooltip.Content className="shell-tooltip" side="right" sideOffset={8}>
                        {t(locale, 'signOut')}
                      </Tooltip.Content>
                    </Tooltip.Portal>
                  )}
                </Tooltip.Root>
              )}
            </div>
          </nav>

          <main id="main-content" className="shell-main" tabIndex={-1}>
            {children}
          </main>

          {peekSlot}
        </div>
      </div>
    </Tooltip.Provider>
  );
}
