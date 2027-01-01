import { useEffect } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
  useParams,
  useSearch,
  type RouterHistory,
} from '@tanstack/react-router';
import { Search, X } from 'lucide-react';
import { Icon } from '../components/ui';
import type { RuntimeConfig } from '../config/runtimeConfig';
import { LoginPage, useAuth } from '../features/auth';
import { EpicsStub } from '../features/epics';
import {
  parseLoginSearch,
  parsePeekStoryRef,
  parseWorkspaceSearch,
  sanitizeNextPath,
  type WorkspaceSearch,
} from '../features/filters/searchSchema';
import { PeekDrawerStub } from '../features/peek-drawer';
import { buildLegacyTaigaUrl, useProjectBySlug, useProjects } from '../features/projects';
import { StoryDetailStub } from '../features/story-detail';
import { normalizeLocale, t } from '../i18n';
import { AppShell, type ShellViewKey } from './AppShell';
import { LegacyRouteCard } from './LegacyRouteCard';
import { usePreferences } from './PreferencesContext';

export interface AppRouterDeps {
  config: RuntimeConfig;
  history?: RouterHistory;
}

function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

function InlineFilterSlot({
  locale,
  value,
  onChange,
  onClear,
}: {
  locale: 'en' | 'zh';
  value: string;
  onChange: (next: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="shell-filter-capsule" role="search">
      <Icon icon={Search} size={13} textWeight={500} />
      <input
        type="search"
        className="shell-filter-input"
        aria-label={t(locale, 'filterPlaceholder')}
        placeholder={t(locale, 'filterPlaceholder')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="ui-btn"
          data-variant="ghost"
          data-size="sm"
          onClick={onClear}
          aria-label={t(locale, 'clearFilters')}
        >
          <Icon icon={X} size={12} textWeight={500} />
        </button>
      )}
    </div>
  );
}

export function createAppRouter({ config, history }: AppRouterDeps) {
  const locale = normalizeLocale(config.defaultLanguage);

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    validateSearch: parseLoginSearch,
    component: function LoginRouteComponent() {
      const navigate = useNavigate();
      const search = useSearch({ from: '/login' });
      const { theme, toggleTheme } = usePreferences();

      useDocumentTitle(`${t(locale, 'loginTitle')} · ${t(locale, 'brandName')}`);

      return (
        <LoginPage
          config={config}
          locale={locale}
          theme={theme}
          onToggleTheme={toggleTheme}
          nextPath={search.next}
          onSuccess={(redirectPath) => {
            const safePath = sanitizeNextPath(redirectPath, '/');
            void navigate({ href: safePath });
          }}
        />
      );
    },
  });

  function ProjectShellLayout({
    activeView,
    children,
  }: {
    activeView: ShellViewKey;
    children: React.ReactNode;
  }) {
    const params = useParams({ strict: false }) as { projectSlug?: string };
    const projectSlug = params.projectSlug;
    const location = useLocation();
    const navigate = useNavigate();
    const { session, logout } = useAuth();
    const search = useSearch({ strict: false }) as WorkspaceSearch;

    const projectsQuery = useProjects({
      apiBaseUrl: config.api,
      authToken: session?.authToken,
      memberId: session?.user?.id,
      enabled: Boolean(session?.authToken),
    });

    const projectQuery = useProjectBySlug({
      apiBaseUrl: config.api,
      slug: projectSlug,
      authToken: session?.authToken,
      enabled: Boolean(session?.authToken && projectSlug),
    });

    const currentPathWithSearch = `${location.pathname}${location.searchStr ?? ''}`;
    const legacyUrl = buildLegacyTaigaUrl(config.api, currentPathWithSearch);
    const peekRef = parsePeekStoryRef(search.peek);

    const handleSelectProject = (nextSlug: string) => {
      void navigate({
        to: '/project/$projectSlug/kanban',
        params: { projectSlug: nextSlug },
      });
    };

    const handleNavigateView = (
      view: 'kanban' | 'backlog' | 'epics' | 'issues' | 'wiki' | 'admin'
    ) => {
      if (!projectSlug) return;
      if (view === 'kanban' || view === 'backlog' || view === 'epics') {
        void navigate({
          to: `/project/$projectSlug/${view}`,
          params: { projectSlug },
        });
        return;
      }
      void navigate({
        to: `/project/$projectSlug/${view}/$`,
        params: { projectSlug, _splat: '' },
      });
    };

    const handleLogout = () => {
      logout();
      void navigate({ to: '/login', search: { next: undefined } });
    };

    const handleFilterChange = (nextQ: string) => {
      void navigate({
        search: (prev: WorkspaceSearch) => ({
          ...prev,
          q: nextQ || undefined,
        }),
        replace: true,
      } as never);
    };

    const handleClosePeek = () => {
      void navigate({
        search: (prev: WorkspaceSearch) => ({
          ...prev,
          peek: undefined,
        }),
        replace: true,
      } as never);
    };

    return (
      <AppShell
        locale={locale}
        projectSlug={projectSlug}
        projectName={projectQuery.data?.project.name}
        projects={projectsQuery.data}
        activeView={activeView}
        legacyUrl={legacyUrl}
        userDisplayName={session?.user?.fullName}
        onSelectProject={handleSelectProject}
        onNavigateView={handleNavigateView}
        onLogout={session ? handleLogout : undefined}
        filterSlot={
          activeView === 'kanban' || activeView === 'backlog' || activeView === 'epics' ? (
            <InlineFilterSlot
              locale={locale}
              value={search.q ?? ''}
              onChange={handleFilterChange}
              onClear={() => handleFilterChange('')}
            />
          ) : undefined
        }
        peekSlot={
          projectSlug && peekRef !== null ? (
            <PeekDrawerStub
              projectSlug={projectSlug}
              peekRef={peekRef}
              legacyUrl={buildLegacyTaigaUrl(config.api, `/project/${projectSlug}/us/${peekRef}`)}
              locale={locale}
              onClose={handleClosePeek}
            />
          ) : undefined
        }
      >
        {children}
      </AppShell>
    );
  }

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: function IndexRouteComponent() {
      const { session, isAuthenticated, logout } = useAuth();
      const navigate = useNavigate();
      const projectsQuery = useProjects({
        apiBaseUrl: config.api,
        authToken: session?.authToken,
        memberId: session?.user?.id,
        enabled: isAuthenticated,
      });

      useDocumentTitle(t(locale, 'brandName'));

      useEffect(() => {
        if (!isAuthenticated) {
          void navigate({ to: '/login', search: { next: '/' }, replace: true });
          return;
        }
        const firstProject = projectsQuery.data?.[0];
        if (firstProject) {
          void navigate({
            to: '/project/$projectSlug/kanban',
            params: { projectSlug: firstProject.slug },
            replace: true,
          });
        }
      }, [isAuthenticated, navigate, projectsQuery.data]);

      const legacyUrl = buildLegacyTaigaUrl(config.api, '/');

      return (
        <AppShell
          locale={locale}
          projects={projectsQuery.data}
          activeView="kanban"
          legacyUrl={legacyUrl}
          userDisplayName={session?.user?.fullName}
          onSelectProject={(slug) => {
            void navigate({
              to: '/project/$projectSlug/kanban',
              params: { projectSlug: slug },
            });
          }}
          onLogout={
            session
              ? () => {
                  logout();
                  void navigate({ to: '/login', search: { next: undefined } });
                }
              : undefined
          }
        >
          <section className="shell-stage-stub" aria-labelledby="home-heading">
            <div className="shell-stub-card surface-bordered">
              <h1 id="home-heading" className="shell-stub-title">
                {t(locale, 'noProjectsTitle')}
              </h1>
              <p className="shell-stub-body">{t(locale, 'noProjectsDescription')}</p>
            </div>
          </section>
        </AppShell>
      );
    },
  });

  const projectIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug',
    beforeLoad: ({ params }) => {
      throw redirect({
        to: '/project/$projectSlug/kanban',
        params: { projectSlug: params.projectSlug },
      });
    },
  });

  const kanbanRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug/kanban',
    validateSearch: parseWorkspaceSearch,
    component: function KanbanRouteComponent() {
      const { projectSlug } = useParams({ from: '/project/$projectSlug/kanban' });
      const search = useSearch({ from: '/project/$projectSlug/kanban' });
      const legacyUrl = buildLegacyTaigaUrl(config.api, `/project/${projectSlug}/kanban`);
      useDocumentTitle(`${t(locale, 'viewKanban')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      return (
        <ProjectShellLayout activeView="kanban">
          <section className="shell-stage-stub" aria-labelledby="kanban-heading">
            <div className="shell-stub-card surface-bordered">
              <div className="shell-stub-eyebrow">{projectSlug}</div>
              <h1 id="kanban-heading" className="shell-stub-title">
                {t(locale, 'stubKanbanTitle')}
              </h1>
              <p className="shell-stub-body">
                {search.q
                  ? `Active filter: "${search.q}". `
                  : ''}
                2D virtualized swimlane board mounts inside this <code>min-width: 0</code> stage.
              </p>
              <div className="shell-stub-actions">
                <a
                  href={legacyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn"
                  data-variant="secondary"
                >
                  {t(locale, 'openLegacyTaiga')}
                </a>
              </div>
            </div>
          </section>
        </ProjectShellLayout>
      );
    },
  });

  const backlogRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug/backlog',
    validateSearch: parseWorkspaceSearch,
    component: function BacklogRouteComponent() {
      const { projectSlug } = useParams({ from: '/project/$projectSlug/backlog' });
      const legacyUrl = buildLegacyTaigaUrl(config.api, `/project/${projectSlug}/backlog`);
      useDocumentTitle(`${t(locale, 'viewBacklog')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      return (
        <ProjectShellLayout activeView="backlog">
          <section className="shell-stage-stub" aria-labelledby="backlog-heading">
            <div className="shell-stub-card surface-bordered">
              <div className="shell-stub-eyebrow">{projectSlug}</div>
              <h1 id="backlog-heading" className="shell-stub-title">
                {t(locale, 'stubBacklogTitle')}
              </h1>
              <p className="shell-stub-body">
                Dual-pane sprint planner and role capacity bars mount inside this{' '}
                <code>min-width: 0</code> stage.
              </p>
              <div className="shell-stub-actions">
                <a
                  href={legacyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn"
                  data-variant="secondary"
                >
                  {t(locale, 'openLegacyTaiga')}
                </a>
              </div>
            </div>
          </section>
        </ProjectShellLayout>
      );
    },
  });

  const epicsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug/epics',
    validateSearch: parseWorkspaceSearch,
    component: function EpicsRouteComponent() {
      const { projectSlug } = useParams({ from: '/project/$projectSlug/epics' });
      const legacyUrl = buildLegacyTaigaUrl(config.api, `/project/${projectSlug}/epics`);
      useDocumentTitle(`${t(locale, 'viewEpics')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      return (
        <ProjectShellLayout activeView="epics">
          <EpicsStub projectSlug={projectSlug} legacyUrl={legacyUrl} locale={locale} />
        </ProjectShellLayout>
      );
    },
  });

  const storyDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug/us/$ref',
    validateSearch: parseWorkspaceSearch,
    component: function StoryDetailRouteComponent() {
      const { projectSlug, ref } = useParams({ from: '/project/$projectSlug/us/$ref' });
      const navigate = useNavigate();
      const legacyUrl = buildLegacyTaigaUrl(config.api, `/project/${projectSlug}/us/${ref}`);
      useDocumentTitle(`#${ref} · ${projectSlug} · ${t(locale, 'brandName')}`);

      return (
        <ProjectShellLayout activeView="story">
          <StoryDetailStub
            projectSlug={projectSlug}
            storyRef={ref}
            legacyUrl={legacyUrl}
            locale={locale}
            onBackToKanban={() => {
              void navigate({
                to: '/project/$projectSlug/kanban',
                params: { projectSlug },
              });
            }}
          />
        </ProjectShellLayout>
      );
    },
  });

  function createDeferredLegacyRoute(
    path: '/project/$projectSlug/issues/$' | '/project/$projectSlug/wiki/$' | '/project/$projectSlug/admin/$',
    moduleKey: 'issues' | 'wiki' | 'admin',
    moduleLabelKey: 'viewIssues' | 'viewWiki' | 'viewAdmin'
  ) {
    return createRoute({
      getParentRoute: () => rootRoute,
      path,
      component: function DeferredLegacyComponent() {
        const params = useParams({ strict: false }) as { projectSlug: string; _splat?: string };
        const navigate = useNavigate();
        const location = useLocation();
        const legacyUrl = buildLegacyTaigaUrl(
          config.api,
          `${location.pathname}${location.searchStr ?? ''}`
        );
        const label = t(locale, moduleLabelKey);
        useDocumentTitle(`${label} · ${params.projectSlug} · ${t(locale, 'brandName')}`);

        return (
          <ProjectShellLayout activeView={moduleKey}>
            <LegacyRouteCard
              moduleName={label}
              routePath={location.pathname}
              legacyUrl={legacyUrl}
              locale={locale}
              onBackToKanban={() => {
                void navigate({
                  to: '/project/$projectSlug/kanban',
                  params: { projectSlug: params.projectSlug },
                });
              }}
            />
          </ProjectShellLayout>
        );
      },
    });
  }

  const issuesRoute = createDeferredLegacyRoute(
    '/project/$projectSlug/issues/$',
    'issues',
    'viewIssues'
  );
  const wikiRoute = createDeferredLegacyRoute(
    '/project/$projectSlug/wiki/$',
    'wiki',
    'viewWiki'
  );
  const adminRoute = createDeferredLegacyRoute(
    '/project/$projectSlug/admin/$',
    'admin',
    'viewAdmin'
  );

  // Also handle top-level /admin/*, /wiki/*, /issues/* paths
  function createRootDeferredLegacyRoute(
    path: '/issues/$' | '/wiki/$' | '/admin/$',
    moduleKey: 'issues' | 'wiki' | 'admin',
    moduleLabelKey: 'viewIssues' | 'viewWiki' | 'viewAdmin'
  ) {
    return createRoute({
      getParentRoute: () => rootRoute,
      path,
      component: function RootDeferredLegacyComponent() {
        const location = useLocation();
        const legacyUrl = buildLegacyTaigaUrl(
          config.api,
          `${location.pathname}${location.searchStr ?? ''}`
        );
        const label = t(locale, moduleLabelKey);
        useDocumentTitle(`${label} · ${t(locale, 'brandName')}`);

        return (
          <AppShell locale={locale} activeView={moduleKey} legacyUrl={legacyUrl}>
            <LegacyRouteCard
              moduleName={label}
              routePath={location.pathname}
              legacyUrl={legacyUrl}
              locale={locale}
            />
          </AppShell>
        );
      },
    });
  }

  const rootIssuesRoute = createRootDeferredLegacyRoute('/issues/$', 'issues', 'viewIssues');
  const rootWikiRoute = createRootDeferredLegacyRoute('/wiki/$', 'wiki', 'viewWiki');
  const rootAdminRoute = createRootDeferredLegacyRoute('/admin/$', 'admin', 'viewAdmin');

  const routeTree = rootRoute.addChildren([
    indexRoute,
    loginRoute,
    projectIndexRoute,
    kanbanRoute,
    backlogRoute,
    epicsRoute,
    storyDetailRoute,
    issuesRoute,
    wikiRoute,
    adminRoute,
    rootIssuesRoute,
    rootWikiRoute,
    rootAdminRoute,
  ]);

  return createRouter({
    routeTree,
    history,
    defaultNotFoundComponent: function NotFoundComponent() {
      const location = useLocation();
      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `${location.pathname}${location.searchStr ?? ''}`
      );
      return (
        <AppShell locale={locale} activeView="kanban" legacyUrl={legacyUrl}>
          <LegacyRouteCard
            moduleName={t(locale, 'notFoundTitle')}
            routePath={location.pathname}
            legacyUrl={legacyUrl}
            locale={locale}
          />
        </AppShell>
      );
    },
  });
}
