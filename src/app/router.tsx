import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { Plus, Search } from 'lucide-react';
import { Button, Icon } from '../components/ui';
import type { RuntimeConfig } from '../config/runtimeConfig';
import { LoginPage, useAuth } from '../features/auth';
import { StoryCreateDialog, type BacklogViewMode } from '../features/backlog';
import {
  CommandPalette,
  formatModKLabel,
  ShortcutHelpDialog,
  useGlobalShortcuts,
  type CommandFilterPreset,
  type CommandStoryItem,
  type WorkspaceView,
} from '../features/command-palette';
import {
  InlineFilterBar,
  parseLoginSearch,
  parsePeekIssueRef,
  parsePeekStoryRef,
  parsePeekTarget,
  parseWorkspaceSearch,
  sanitizeNextPath,
  useFiltersData,
  type WorkspaceSearch,
} from '../features/filters';
import { PeekDock } from '../features/peek-drawer';
import { buildLegacyTaigaUrl, useProjectBySlug, useProjects } from '../features/projects';
import {
  bulkCreateWorkspaceStories,
  ConnectedBacklogView,
  ConnectedEpicsView,
  ConnectedIssuesView,
  ConnectedKanbanView,
  ConnectedPeekEpicContent,
  ConnectedPeekIssueContent,
  ConnectedPeekStoryContent,
  ConnectedStoryDetailView,
  fetchProjectMilestones,
  fetchProjectUserStories,
  mapToBacklogData,
  useIsHydratingWorkspaceUser,
  useProjectRealtimeSubscription,
  useWorkspaceApiClient,
} from '../features/workspace';
import { I18nProvider, normalizeLocale, syncDocumentDirection, t } from '../i18n';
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

function useEffectiveLocale(config: RuntimeConfig) {
  const { languageOverride } = usePreferences();
  const effectiveLanguage = languageOverride ?? config.defaultLanguage;
  const locale = normalizeLocale(effectiveLanguage);

  useEffect(() => {
    syncDocumentDirection(config, effectiveLanguage);
  }, [config, effectiveLanguage]);

  return { locale, effectiveLanguage };
}

export function createAppRouter({ config, history }: AppRouterDeps) {
  function RootLayout() {
    const { languageOverride, setLanguageOverride } = usePreferences();
    const effectiveLanguage = languageOverride ?? config.defaultLanguage;

    return (
      <I18nProvider
        config={config}
        language={effectiveLanguage}
        onLanguageChange={setLanguageOverride}
      >
        <Outlet />
      </I18nProvider>
    );
  }

  const rootRoute = createRootRoute({
    component: RootLayout,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    validateSearch: parseLoginSearch,
    component: function LoginRouteComponent() {
      const navigate = useNavigate();
      const search = useSearch({ from: '/login' });
      const { theme, toggleTheme } = usePreferences();
      const { locale } = useEffectiveLocale(config);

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
    visibleStoryRefs = [],
    requireAuth = false,
    children,
  }: {
    activeView: ShellViewKey;
    visibleStoryRefs?: readonly number[];
    requireAuth?: boolean;
    children: React.ReactNode;
  }) {
    const params = useParams({ strict: false }) as { projectSlug?: string };
    const projectSlug = params.projectSlug;
    const location = useLocation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const apiClient = useWorkspaceApiClient();
    const isHydratingUser = useIsHydratingWorkspaceUser();
    const { session, isAuthenticated, logout } = useAuth();
    const { density, setDensity, theme, setTheme, toggleLanguage } = usePreferences();
    const { locale, effectiveLanguage } = useEffectiveLocale(config);
    const search = useSearch({ strict: false }) as WorkspaceSearch;

    const [paletteOpen, setPaletteOpen] = useState(false);
    const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
    const [createStoryOpen, setCreateStoryOpen] = useState(false);

    const currentPathWithSearch = `${location.pathname}${location.searchStr ?? ''}`;

    useEffect(() => {
      if (requireAuth && !isAuthenticated) {
        void navigate({
          to: '/login',
          search: { next: currentPathWithSearch },
          replace: true,
        });
      }
    }, [currentPathWithSearch, isAuthenticated, navigate, requireAuth]);

    const projectsQuery = useProjects({
      apiBaseUrl: config.api,
      authToken: session?.authToken,
      memberId: session?.user?.id,
      enabled: Boolean(session?.authToken && !isHydratingUser),
      apiClient,
    });

    const projectQuery = useProjectBySlug({
      apiBaseUrl: config.api,
      slug: projectSlug,
      authToken: session?.authToken,
      enabled: Boolean(session?.authToken && projectSlug),
      apiClient,
    });

    const projectId = projectQuery.data?.project.id;
    useProjectRealtimeSubscription(projectId);

    const filtersDataQuery = useFiltersData({
      apiBaseUrl: config.api,
      projectId,
      authToken: session?.authToken,
      enabled: Boolean(
        session?.authToken &&
          projectId &&
          (activeView === 'kanban' || activeView === 'backlog')
      ),
      apiClient,
    });

    const commandStoriesQuery = useQuery({
      queryKey: ['workspace', 'userstories', projectId, 'kanban'],
      queryFn: () => fetchProjectUserStories(apiClient!, projectId!, { excludeArchived: true }),
      enabled: Boolean(apiClient && typeof projectId === 'number' && (paletteOpen || createStoryOpen)),
      staleTime: 30_000,
    });

    const milestonesForCreateQuery = useQuery({
      queryKey: ['workspace', 'milestones', projectId],
      queryFn: () => fetchProjectMilestones(apiClient!, projectId!),
      enabled: Boolean(apiClient && typeof projectId === 'number' && createStoryOpen),
      staleTime: 60_000,
    });

    const createStoriesMutation = useMutation({
      mutationFn: async ({
        titles,
        statusId,
        milestoneId,
      }: {
        titles: string[];
        statusId: number | undefined;
        milestoneId: number | null;
      }) => {
        if (!apiClient || !projectQuery.data) return;
        const bulkText = titles.map((line) => line.trim()).filter(Boolean).join('\n');
        if (!bulkText) return;
        await bulkCreateWorkspaceStories(apiClient, {
          project_id: projectQuery.data.project.id,
          status_id: statusId,
          milestone_id: milestoneId,
          bulk_stories: bulkText,
        });
      },
      onSuccess: () => {
        if (!projectQuery.data) return;
        void queryClient.invalidateQueries({
          queryKey: ['workspace', 'userstories', projectQuery.data.project.id],
        });
        void queryClient.invalidateQueries({
          queryKey: ['userstories', 'filters_data'],
        });
      },
    });

    const legacyUrl = buildLegacyTaigaUrl(config.api, currentPathWithSearch, config.legacyUrl);
    const peekTarget = parsePeekTarget(search.peek);

    const handleSelectProject = useCallback(
      (nextSlug: string) => {
        void navigate({
          to: '/project/$projectSlug/kanban',
          params: { projectSlug: nextSlug },
        });
      },
      [navigate]
    );

    const handleNavigateView = useCallback(
      (view: 'kanban' | 'backlog' | 'epics' | 'issues' | 'wiki' | 'admin') => {
        if (!projectSlug) return;
        if (view === 'kanban' || view === 'backlog' || view === 'epics' || view === 'issues') {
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
      },
      [navigate, projectSlug]
    );

    const handleLogout = useCallback(() => {
      logout();
      void navigate({ to: '/login', search: { next: undefined } });
    }, [logout, navigate]);

    const handleSearchPatch = useCallback(
      (patch: Partial<WorkspaceSearch>) => {
        void navigate({
          search: (prev: WorkspaceSearch) => ({
            ...prev,
            ...patch,
          }),
          replace: true,
        } as never);
      },
      [navigate]
    );

    const handleClosePeek = useCallback(() => {
      handleSearchPatch({ peek: undefined });
    }, [handleSearchPatch]);

    const handleNavigatePeek = useCallback(
      (nextStoryRef: number) => {
        handleSearchPatch({ peek: `us-${nextStoryRef}` });
      },
      [handleSearchPatch]
    );

    const handlePromotePeekToFullPage = useCallback(
      (storyRef: number) => {
        if (!projectSlug) return;
        void navigate({
          to: '/project/$projectSlug/us/$ref',
          params: { projectSlug, ref: String(storyRef) },
        });
      },
      [navigate, projectSlug]
    );

    const handleTogglePalette = useCallback(() => {
      setPaletteOpen((prev) => !prev);
    }, []);

    const handleToggleHelp = useCallback(() => {
      setShortcutsHelpOpen((prev) => !prev);
    }, []);

    const handleOpenCreateStory = useCallback(() => {
      setCreateStoryOpen(true);
    }, []);

    const focusFilterInput = useCallback(() => {
      if (typeof document === 'undefined') return;
      const filterInput = document.querySelector<HTMLInputElement>(
        '.shell-topbar-center input[type="search"], .shell-topbar-center input'
      );
      filterInput?.focus();
    }, []);

    // Only Kanban delegates `C` to the shell dialog; Backlog & Epics own their view-specific `C` dialogs.
    const canShellCreateStory = activeView === 'kanban' && Boolean(projectQuery.data);
    // Kanban & Backlog delegate `F`/`/` to the unified topbar filter; Epics owns its epic-level filter.
    const canShellFocusFilter = activeView === 'kanban' || activeView === 'backlog';

    useGlobalShortcuts({
      enabled: Boolean(projectSlug),
      isPaletteOpen: paletteOpen,
      isHelpOpen: shortcutsHelpOpen,
      isPeekOpen: peekTarget !== null,
      onTogglePalette: handleTogglePalette,
      onToggleHelp: handleToggleHelp,
      onCreateStory: canShellCreateStory ? handleOpenCreateStory : undefined,
      onFocusFilter: canShellFocusFilter ? focusFilterInput : undefined,
    });

    const commandStories = useMemo<CommandStoryItem[]>(() => {
      const statusesById = projectQuery.data?.statusesById ?? {};
      return (commandStoriesQuery.data ?? []).map((dto) => ({
        id: dto.id,
        ref: dto.ref,
        subject: dto.subject,
        statusName: dto.status_extra_info?.name ?? statusesById[String(dto.status)]?.name,
        points: dto.total_points,
        epicName: dto.epics?.[0]?.subject,
      }));
    }, [commandStoriesQuery.data, projectQuery.data?.statusesById]);

    const filterPresets = useMemo<CommandFilterPreset[]>(() => {
      const presets: CommandFilterPreset[] = [
        {
          id: 'language-toggle',
          label:
            locale === 'zh'
              ? '切换界面语言为 English'
              : 'Switch interface language to 简体中文',
          keywords: ['language', 'locale', 'zh', 'chinese', 'english', '中文', '语言'],
        },
        {
          id: 'clear',
          label: locale === 'zh' ? '清空当前全部筛选条件' : 'Clear all active filters',
          keywords: ['clear', 'reset', 'all'],
        },
        {
          id: 'unassigned',
          label: locale === 'zh' ? '筛选：未指派给任何人' : 'Filter: Unassigned stories',
          keywords: ['unassigned', 'nobody'],
        },
      ];
      if (session?.user?.id) {
        presets.splice(1, 0, {
          id: 'mine',
          label: locale === 'zh' ? '筛选：指派给我的故事' : 'Filter: Assigned to me',
          keywords: ['mine', 'me', session.user.username],
        });
      }
      return presets;
    }, [locale, session?.user]);

    const createDialogCatalog = useMemo(() => {
      if (!projectQuery.data) return null;
      return mapToBacklogData(
        projectQuery.data,
        [],
        milestonesForCreateQuery.data ?? [],
        []
      );
    }, [milestonesForCreateQuery.data, projectQuery.data]);

    const currentWorkspaceView: WorkspaceView | undefined =
      activeView === 'kanban' || activeView === 'backlog' || activeView === 'epics'
        ? activeView
        : undefined;

    const modKLabel = formatModKLabel();
    const paletteTriggerLabel =
      locale === 'zh' ? `打开命令面板 (${modKLabel})` : `Command Palette (${modKLabel})`;

    return (
      <>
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
            activeView === 'kanban' || activeView === 'backlog' ? (
              <InlineFilterBar
                locale={locale}
                search={search}
                filtersData={filtersDataQuery.data}
                onChangeSearch={handleSearchPatch}
              />
            ) : undefined
          }
          primaryActionSlot={
            projectSlug ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPaletteOpen(true)}
                  leadingIcon={<Icon icon={Search} size={13} textWeight={500} />}
                  aria-label={paletteTriggerLabel}
                  title={paletteTriggerLabel}
                >
                  <span className="tabular-nums">{modKLabel}</span>
                </Button>
                {activeView === 'kanban' && projectQuery.data && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleOpenCreateStory}
                    leadingIcon={<Icon icon={Plus} size={13} textWeight={600} />}
                    aria-label={locale === 'zh' ? '新建用户故事 (C)' : 'New user story (C)'}
                    title={locale === 'zh' ? '新建用户故事 (C)' : 'New user story (C)'}
                  >
                    <span>{locale === 'zh' ? '新建' : 'New'}</span>
                  </Button>
                )}
              </div>
            ) : undefined
          }
          peekSlot={
            projectSlug && peekTarget !== null ? (
              peekTarget.kind === 'epic' ? (
                <PeekDock
                  projectSlug={projectSlug}
                  peekRef={peekTarget.ref}
                  peekKind="epic"
                  legacyUrl={buildLegacyTaigaUrl(
                    config.api,
                    `/project/${projectSlug}/epic/${peekTarget.ref}`,
                    config.legacyUrl
                  )}
                  locale={locale}
                  onClose={handleClosePeek}
                >
                  <ConnectedPeekEpicContent
                    locale={locale}
                    peekRef={peekTarget.ref}
                    projectMeta={projectQuery.data}
                    legacyUrl={buildLegacyTaigaUrl(
                      config.api,
                      `/project/${projectSlug}/epic/${peekTarget.ref}`,
                      config.legacyUrl
                    )}
                    onInspectStory={(storyRef) => handleNavigatePeek(storyRef)}
                  />
                </PeekDock>
              ) : peekTarget.kind === 'issue' ? (
                <PeekDock
                  projectSlug={projectSlug}
                  peekRef={peekTarget.ref}
                  peekKind="issue"
                  legacyUrl={buildLegacyTaigaUrl(
                    config.api,
                    `/project/${projectSlug}/issue/${peekTarget.ref}`,
                    config.legacyUrl
                  )}
                  locale={locale}
                  onPromoteToFullPage={(issueRef) => {
                    void navigate({
                      to: '/project/$projectSlug/issue/$ref',
                      params: { projectSlug, ref: String(issueRef) },
                    });
                  }}
                  onClose={handleClosePeek}
                >
                  <ConnectedPeekIssueContent
                    locale={locale}
                    peekRef={peekTarget.ref}
                    projectMeta={projectQuery.data}
                    legacyUrl={buildLegacyTaigaUrl(
                      config.api,
                      `/project/${projectSlug}/issue/${peekTarget.ref}`,
                      config.legacyUrl
                    )}
                    onPromoteToFullPage={() => {
                      void navigate({
                        to: '/project/$projectSlug/issue/$ref',
                        params: { projectSlug, ref: String(peekTarget.ref) },
                      });
                    }}
                    onDeleted={handleClosePeek}
                  />
                </PeekDock>
              ) : (
                <PeekDock
                  projectSlug={projectSlug}
                  peekRef={peekTarget.ref}
                  peekKind="us"
                  legacyUrl={buildLegacyTaigaUrl(
                    config.api,
                    `/project/${projectSlug}/us/${peekTarget.ref}`,
                    config.legacyUrl
                  )}
                  locale={locale}
                  visibleStoryRefs={visibleStoryRefs}
                  onNavigatePeek={handleNavigatePeek}
                  onPromoteToFullPage={handlePromotePeekToFullPage}
                  onClose={handleClosePeek}
                >
                  <ConnectedPeekStoryContent
                    config={config}
                    locale={locale}
                    peekRef={peekTarget.ref}
                    projectMeta={projectQuery.data}
                    legacyUrl={buildLegacyTaigaUrl(
                      config.api,
                      `/project/${projectSlug}/us/${peekTarget.ref}`,
                      config.legacyUrl
                    )}
                  />
                </PeekDock>
              )
            ) : undefined
          }
        >
          {children}
        </AppShell>

        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          stories={commandStories}
          projects={projectsQuery.data ?? []}
          currentProjectSlug={projectSlug}
          currentView={currentWorkspaceView}
          isSplitPlanning={activeView === 'backlog' && search.mode !== 'list'}
          density={density}
          theme={theme}
          legacyUrl={legacyUrl}
          filterPresets={filterPresets}
          onSelectStory={(story) => {
            handleSearchPatch({ peek: `us-${story.ref}` });
          }}
          onSwitchView={(view) => {
            handleNavigateView(view);
          }}
          onToggleSplitPlanning={
            activeView === 'backlog'
              ? () => {
                  handleSearchPatch({
                    mode: search.mode === 'list' ? 'split' : 'list',
                  });
                }
              : undefined
          }
          onSwitchProject={(proj) => {
            handleSelectProject(proj.slug);
          }}
          onChangeDensity={(nextDensity) => {
            setDensity(nextDensity);
          }}
          onToggleTheme={(nextTheme) => {
            setTheme(nextTheme);
          }}
          onApplyFilter={(preset) => {
            if (preset.id === 'language-toggle') {
              toggleLanguage(effectiveLanguage);
              return;
            }
            if (preset.id === 'clear') {
              handleSearchPatch({
                q: undefined,
                status: undefined,
                assignee: undefined,
                epic: undefined,
                swimlane: undefined,
                milestone: undefined,
              });
              return;
            }
            if (preset.id === 'mine' && session?.user?.id) {
              handleSearchPatch({ assignee: String(session.user.id) });
              return;
            }
            if (preset.id === 'unassigned') {
              handleSearchPatch({ assignee: 'null' });
            }
          }}
          onOpenLegacy={(url) => {
            window.open(url, '_blank', 'noopener,noreferrer');
          }}
          onCreateStory={projectQuery.data ? handleOpenCreateStory : undefined}
          onOpenShortcutsHelp={() => setShortcutsHelpOpen(true)}
        />

        <ShortcutHelpDialog open={shortcutsHelpOpen} onOpenChange={setShortcutsHelpOpen} />

        {createDialogCatalog && projectQuery.data && apiClient && (
          <StoryCreateDialog
            open={createStoryOpen}
            onOpenChange={setCreateStoryOpen}
            statuses={createDialogCatalog.backlogProject.statuses}
            milestones={createDialogCatalog.milestones}
            defaultMilestoneId={null}
            onCreate={(payload) => createStoriesMutation.mutateAsync(payload)}
          />
        )}
      </>
    );
  }

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: function IndexRouteComponent() {
      const { session, isAuthenticated, logout } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const isHydratingUser = useIsHydratingWorkspaceUser();
      const navigate = useNavigate();
      const { locale } = useEffectiveLocale(config);
      const projectsQuery = useProjects({
        apiBaseUrl: config.api,
        authToken: session?.authToken,
        memberId: session?.user?.id,
        enabled: Boolean(isAuthenticated && !isHydratingUser),
        apiClient,
      });

      useDocumentTitle(t(locale, 'brandName'));

      useEffect(() => {
        if (!isAuthenticated) {
          void navigate({ to: '/login', search: { next: '/' }, replace: true });
          return;
        }
        if (isHydratingUser) {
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
      }, [isAuthenticated, isHydratingUser, navigate, projectsQuery.data]);

      const legacyUrl = buildLegacyTaigaUrl(config.api, '/', config.legacyUrl);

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
                {isHydratingUser || projectsQuery.isPending
                  ? locale === 'zh'
                    ? '正在加载工作区…'
                    : 'Loading workspace…'
                  : t(locale, 'noProjectsTitle')}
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
      const navigate = useNavigate();
      const { session } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const { locale, effectiveLanguage } = useEffectiveLocale(config);
      const [visibleRefs, setVisibleRefs] = useState<number[]>([]);

      const projectQuery = useProjectBySlug({
        apiBaseUrl: config.api,
        slug: projectSlug,
        authToken: session?.authToken,
        enabled: Boolean(session?.authToken && projectSlug),
        apiClient,
      });

      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/kanban`,
        config.legacyUrl
      );
      const peekRef = parsePeekStoryRef(search.peek);
      useDocumentTitle(`${t(locale, 'viewKanban')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      const handleTogglePeek = useCallback(
        (storyRef: number) => {
          void navigate({
            search: (prev: WorkspaceSearch) => ({
              ...prev,
              peek: parsePeekStoryRef(prev.peek) === storyRef ? undefined : `us-${storyRef}`,
            }),
            replace: true,
          } as never);
        },
        [navigate]
      );

      return (
        <ProjectShellLayout
          activeView="kanban"
          visibleStoryRefs={visibleRefs}
          requireAuth
        >
          <ConnectedKanbanView
            config={config}
            locale={locale}
            languageTag={effectiveLanguage}
            projectSlug={projectSlug}
            projectMeta={projectQuery.data}
            isProjectLoading={projectQuery.isPending}
            projectError={projectQuery.error}
            onRetryProject={() => {
              void projectQuery.refetch();
            }}
            search={search}
            legacyUrl={legacyUrl}
            activePeekRef={peekRef}
            onTogglePeek={handleTogglePeek}
            onVisibleStoryRefsChange={setVisibleRefs}
          />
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
      const search = useSearch({ from: '/project/$projectSlug/backlog' });
      const navigate = useNavigate();
      const { session } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const { locale, effectiveLanguage } = useEffectiveLocale(config);
      const [visibleRefs, setVisibleRefs] = useState<number[]>([]);

      const projectQuery = useProjectBySlug({
        apiBaseUrl: config.api,
        slug: projectSlug,
        authToken: session?.authToken,
        enabled: Boolean(session?.authToken && projectSlug),
        apiClient,
      });

      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/backlog`,
        config.legacyUrl
      );
      const peekRef = parsePeekStoryRef(search.peek);
      useDocumentTitle(`${t(locale, 'viewBacklog')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      const handleTogglePeek = useCallback(
        (storyRef: number) => {
          void navigate({
            search: (prev: WorkspaceSearch) => ({
              ...prev,
              peek: parsePeekStoryRef(prev.peek) === storyRef ? undefined : `us-${storyRef}`,
            }),
            replace: true,
          } as never);
        },
        [navigate]
      );

      const handleChangeViewMode = useCallback(
        (nextMode: BacklogViewMode) => {
          void navigate({
            search: (prev: WorkspaceSearch) => ({
              ...prev,
              mode: nextMode === 'single' ? 'list' : 'split',
            }),
            replace: true,
          } as never);
        },
        [navigate]
      );

      return (
        <ProjectShellLayout
          activeView="backlog"
          visibleStoryRefs={visibleRefs}
          requireAuth
        >
          <ConnectedBacklogView
            config={config}
            locale={locale}
            languageTag={effectiveLanguage}
            projectSlug={projectSlug}
            projectMeta={projectQuery.data}
            isProjectLoading={projectQuery.isPending}
            projectError={projectQuery.error}
            onRetryProject={() => {
              void projectQuery.refetch();
            }}
            search={search}
            legacyUrl={legacyUrl}
            activePeekRef={peekRef}
            onTogglePeek={handleTogglePeek}
            onVisibleStoryRefsChange={setVisibleRefs}
            onChangeViewMode={handleChangeViewMode}
          />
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
      const search = useSearch({ from: '/project/$projectSlug/epics' });
      const navigate = useNavigate();
      const { session } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const { locale, effectiveLanguage } = useEffectiveLocale(config);

      const projectQuery = useProjectBySlug({
        apiBaseUrl: config.api,
        slug: projectSlug,
        authToken: session?.authToken,
        enabled: Boolean(session?.authToken && projectSlug),
        apiClient,
      });

      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/epics`,
        config.legacyUrl
      );
      const peekTarget = parsePeekTarget(search.peek);
      const peekRef = peekTarget?.ref ?? null;
      useDocumentTitle(`${t(locale, 'viewEpics')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      const handleTogglePeek = useCallback(
        (storyRef: number) => {
          void navigate({
            search: (prev: WorkspaceSearch) => ({
              ...prev,
              peek: parsePeekStoryRef(prev.peek) === storyRef ? undefined : `us-${storyRef}`,
            }),
            replace: true,
          } as never);
        },
        [navigate]
      );

      const handlePeekChange = useCallback(
        (peek: string | null) => {
          void navigate({
            search: (prev: WorkspaceSearch) => ({
              ...prev,
              peek: peek ?? undefined,
            }),
            replace: true,
          } as never);
        },
        [navigate]
      );

      return (
        <ProjectShellLayout activeView="epics" requireAuth>
          <ConnectedEpicsView
            config={config}
            locale={locale}
            languageTag={effectiveLanguage}
            projectSlug={projectSlug}
            projectMeta={projectQuery.data}
            isProjectLoading={projectQuery.isPending}
            projectError={projectQuery.error}
            onRetryProject={() => {
              void projectQuery.refetch();
            }}
            search={search}
            legacyUrl={legacyUrl}
            activePeekRef={peekRef}
            onTogglePeek={handleTogglePeek}
            onPeekChange={handlePeekChange}
          />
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
      const { session } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const { locale } = useEffectiveLocale(config);

      const projectQuery = useProjectBySlug({
        apiBaseUrl: config.api,
        slug: projectSlug,
        authToken: session?.authToken,
        enabled: Boolean(session?.authToken && projectSlug),
        apiClient,
      });

      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/us/${ref}`,
        config.legacyUrl
      );
      const parsedRef = Number.parseInt(ref, 10);
      useDocumentTitle(`#${ref} · ${projectSlug} · ${t(locale, 'brandName')}`);

      return (
        <ProjectShellLayout activeView="story" requireAuth>
          <ConnectedStoryDetailView
            config={config}
            locale={locale}
            projectSlug={projectSlug}
            storyRef={Number.isFinite(parsedRef) ? parsedRef : 0}
            projectMeta={projectQuery.data}
            isProjectLoading={projectQuery.isPending}
            projectError={projectQuery.error}
            onRetryProject={() => {
              void projectQuery.refetch();
            }}
            legacyUrl={legacyUrl}
            onBack={() => {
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
    path:
      | '/project/$projectSlug/issues/$'
      | '/project/$projectSlug/wiki/$'
      | '/project/$projectSlug/admin/$',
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
        const { locale } = useEffectiveLocale(config);
        const legacyUrl = buildLegacyTaigaUrl(
          config.api,
          `${location.pathname}${location.searchStr ?? ''}`,
          config.legacyUrl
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

  const issuesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug/issues',
    validateSearch: parseWorkspaceSearch,
    component: function IssuesRouteComponent() {
      const { projectSlug } = useParams({ from: '/project/$projectSlug/issues' });
      const search = useSearch({ from: '/project/$projectSlug/issues' });
      const navigate = useNavigate();
      const { session } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const { locale } = useEffectiveLocale(config);

      const projectQuery = useProjectBySlug({
        apiBaseUrl: config.api,
        slug: projectSlug,
        authToken: session?.authToken,
        enabled: Boolean(session?.authToken && projectSlug),
        apiClient,
      });

      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/issues`,
        config.legacyUrl
      );
      const legacyModulesUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/admin/project-profile/modules`,
        config.legacyUrl
      );
      const peekRef = parsePeekIssueRef(search.peek);
      useDocumentTitle(`${t(locale, 'viewIssues')} · ${projectSlug} · ${t(locale, 'brandName')}`);

      const handleSelectIssue = useCallback(
        (issueRef: number) => {
          void navigate({
            search: (prev: WorkspaceSearch) => ({
              ...prev,
              peek: parsePeekIssueRef(prev.peek) === issueRef ? undefined : `issue-${issueRef}`,
            }),
            replace: true,
          } as never);
        },
        [navigate]
      );

      return (
        <ProjectShellLayout activeView="issues" requireAuth>
          <ConnectedIssuesView
            locale={locale}
            projectSlug={projectSlug}
            projectMeta={projectQuery.data}
            isProjectLoading={projectQuery.isPending}
            projectError={projectQuery.error}
            onRetryProject={() => {
              void projectQuery.refetch();
            }}
            legacyUrl={legacyUrl}
            legacyModulesUrl={legacyModulesUrl}
            activePeekRef={peekRef}
            onSelectIssue={handleSelectIssue}
          />
        </ProjectShellLayout>
      );
    },
  });

  const issueDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/project/$projectSlug/issue/$ref',
    validateSearch: parseWorkspaceSearch,
    component: function IssueDetailRouteComponent() {
      const { projectSlug, ref } = useParams({ from: '/project/$projectSlug/issue/$ref' });
      const navigate = useNavigate();
      const { session } = useAuth();
      const apiClient = useWorkspaceApiClient();
      const { locale } = useEffectiveLocale(config);

      const projectQuery = useProjectBySlug({
        apiBaseUrl: config.api,
        slug: projectSlug,
        authToken: session?.authToken,
        enabled: Boolean(session?.authToken && projectSlug),
        apiClient,
      });

      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `/project/${projectSlug}/issue/${ref}`,
        config.legacyUrl
      );
      const parsedRef = Number.parseInt(ref, 10);
      useDocumentTitle(
        `${t(locale, 'viewIssues')} #${ref} · ${projectSlug} · ${t(locale, 'brandName')}`
      );

      return (
        <ProjectShellLayout activeView="issues" requireAuth>
          <ConnectedPeekIssueContent
            locale={locale}
            peekRef={Number.isFinite(parsedRef) ? parsedRef : 0}
            projectMeta={projectQuery.data}
            legacyUrl={legacyUrl}
            mode="page"
            onBack={() => {
              void navigate({
                to: '/project/$projectSlug/issues',
                params: { projectSlug },
              });
            }}
            onDeleted={() => {
              void navigate({
                to: '/project/$projectSlug/issues',
                params: { projectSlug },
              });
            }}
          />
        </ProjectShellLayout>
      );
    },
  });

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
        const { locale } = useEffectiveLocale(config);
        const legacyUrl = buildLegacyTaigaUrl(
          config.api,
          `${location.pathname}${location.searchStr ?? ''}`,
          config.legacyUrl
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
    issueDetailRoute,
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
      const { locale } = useEffectiveLocale(config);
      const legacyUrl = buildLegacyTaigaUrl(
        config.api,
        `${location.pathname}${location.searchStr ?? ''}`,
        config.legacyUrl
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
