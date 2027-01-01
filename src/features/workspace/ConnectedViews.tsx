import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { Button, Icon } from '../../components/ui';
import type { RuntimeConfig } from '../../config/runtimeConfig';
import { usePreferences } from '../../app/PreferencesContext';
import { I18nProvider, t, type SupportedLocale } from '../../i18n';
import { useAuth } from '../auth';
import { BacklogWorkspace, type BacklogDataAdapter } from '../backlog';
import { EpicsWorkspace } from '../epics';
import { filterStoriesBySearch, type WorkspaceSearch } from '../filters';
import { KanbanBoard } from '../kanban';
import type { ProjectMetadataCacheEntry } from '../projects';
import { StoryDetailPage, StoryDetailPanel } from '../story-detail';
import { useWorkspaceApiClient } from './ApiClientContext';
import {
  bulkCreateWorkspaceStories,
  bulkUpdateBacklogOrder,
  bulkUpdateKanbanOrder,
  createClientEpicsAdapter,
  createClientStoryDetailAdapter,
  createWorkspaceMilestone,
  deleteWorkspaceMilestone,
  fetchProjectEpics,
  fetchProjectMilestones,
  fetchProjectUserStories,
  fetchStoryDetailBundle,
  mapToBacklogData,
  mapToEpicsData,
  mapToKanbanData,
  patchBacklogStory,
  patchKanbanStoryQuick,
  updateWorkspaceMilestone,
  type WorkspaceUserStoryDto,
} from './workspaceApi';
import './workspace.css';

function filterRawStories(
  rawStories: readonly WorkspaceUserStoryDto[],
  search: WorkspaceSearch
): WorkspaceUserStoryDto[] {
  return filterStoriesBySearch(
    rawStories.map((dto) => ({
      dto,
      ref: dto.ref,
      subject: dto.subject,
      statusId: dto.status,
      assignedToId: dto.assigned_to ?? null,
      epicIds: (dto.epics ?? []).map((e) => e.id),
      swimlaneId: dto.swimlane ?? null,
      milestoneId: dto.milestone ?? null,
    })),
    search
  ).map((wrapped) => wrapped.dto);
}

function WorkspaceLoadingSkeleton({ label }: { label: string }) {
  return (
    <div className="ws-loading" role="status" aria-live="polite" aria-label={label}>
      <div className="ws-loading-bar" />
      <div className="ws-loading-grid">
        <div className="ws-loading-card" />
        <div className="ws-loading-card" />
        <div className="ws-loading-card" />
        <div className="ws-loading-card" />
      </div>
    </div>
  );
}

export interface ConnectedWorkspaceBaseProps {
  config: RuntimeConfig;
  locale: SupportedLocale;
  languageTag: string;
  projectSlug: string;
  projectMeta?: ProjectMetadataCacheEntry;
  isProjectLoading: boolean;
  projectError?: Error | null;
  onRetryProject?: () => void;
  search: WorkspaceSearch;
  legacyUrl: string;
  activePeekRef: number | null;
  onTogglePeek: (storyRef: number) => void;
  onVisibleStoryRefsChange?: (refs: number[]) => void;
}

export function ConnectedKanbanView({
  locale,
  projectSlug,
  projectMeta,
  isProjectLoading,
  projectError,
  onRetryProject,
  search,
  legacyUrl,
  activePeekRef,
  onTogglePeek,
  onVisibleStoryRefsChange,
}: ConnectedWorkspaceBaseProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { density } = usePreferences();
  const projectId = projectMeta?.project.id;

  const storiesQuery = useQuery({
    queryKey: ['workspace', 'userstories', projectId, 'kanban'],
    queryFn: () => fetchProjectUserStories(apiClient!, projectId!, { excludeArchived: true }),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const milestonesQuery = useQuery({
    queryKey: ['workspace', 'milestones', projectId],
    queryFn: () => fetchProjectMilestones(apiClient!, projectId!),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 60_000,
  });

  const epicsQuery = useQuery({
    queryKey: ['workspace', 'epics', projectId],
    queryFn: () => fetchProjectEpics(apiClient!, projectId!),
    enabled: Boolean(
      apiClient && typeof projectId === 'number' && projectMeta?.project.is_epics_activated
    ),
    staleTime: 60_000,
  });

  const filteredRaw = useMemo(
    () => filterRawStories(storiesQuery.data ?? [], search),
    [storiesQuery.data, search]
  );

  const kanbanData = useMemo(() => {
    if (!projectMeta) return null;
    return mapToKanbanData(
      projectMeta,
      filteredRaw,
      milestonesQuery.data ?? [],
      epicsQuery.data ?? []
    );
  }, [projectMeta, filteredRaw, milestonesQuery.data, epicsQuery.data]);

  const rawById = useMemo(() => {
    const map = new Map<number, WorkspaceUserStoryDto>();
    for (const item of storiesQuery.data ?? []) {
      map.set(item.id, item);
    }
    return map;
  }, [storiesQuery.data]);

  const invalidateStories = useCallback(() => {
    if (typeof projectId !== 'number') return;
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'userstories', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['userstories', 'filters_data'] });
  }, [projectId, queryClient]);

  const dir = typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
  const uncategorizedLabel = locale === 'zh' ? '未归类泳道' : 'Unassigned';

  return (
    <section className="ws-stage" aria-labelledby="kanban-heading" data-project-slug={projectSlug}>
      <h1 id="kanban-heading" className="ws-sr-only">
        {t(locale, 'stubKanbanTitle')}
      </h1>

      {isProjectLoading || (projectMeta && storiesQuery.isPending) ? (
        <WorkspaceLoadingSkeleton label={t(locale, 'stubKanbanTitle')} />
      ) : projectError || !projectMeta || !kanbanData ? (
        <div className="ws-status-banner" role="status">
          <span>
            {projectError?.message ??
              (locale === 'zh' ? '正在连接项目元数据…' : 'Unable to load project board metadata.')}
          </span>
          <div className="ws-status-actions">
            {onRetryProject && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRetryProject}
                leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
              >
                <span>{locale === 'zh' ? '重试' : 'Retry'}</span>
              </Button>
            )}
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          </div>
        </div>
      ) : (
        <KanbanBoard
          projectId={projectMeta.project.id}
          statuses={kanbanData.statuses}
          swimlanes={kanbanData.swimlanes}
          stories={kanbanData.stories}
          members={kanbanData.members}
          pointOptions={kanbanData.pointOptions}
          milestones={kanbanData.milestones}
          epics={kanbanData.epics}
          density={density}
          dir={dir}
          uncategorizedLabel={uncategorizedLabel}
          activePeekRef={activePeekRef}
          onTogglePeek={onTogglePeek}
          onVisibleStoryRefsChange={onVisibleStoryRefsChange}
          onBulkUpdateOrder={async (payload) => {
            if (!apiClient) return;
            await bulkUpdateKanbanOrder(apiClient, payload);
            invalidateStories();
          }}
          onQuickPatch={async (story, patch) => {
            if (!apiClient) return;
            await patchKanbanStoryQuick(
              apiClient,
              projectMeta,
              story,
              rawById.get(story.id),
              patch
            );
            invalidateStories();
            if (patch.epicId !== undefined) {
              void queryClient.invalidateQueries({ queryKey: ['workspace', 'epics', projectId] });
            }
          }}
        />
      )}
    </section>
  );
}

export function ConnectedBacklogView({
  locale,
  projectSlug,
  projectMeta,
  isProjectLoading,
  projectError,
  onRetryProject,
  search,
  legacyUrl,
  activePeekRef,
  onTogglePeek,
  onVisibleStoryRefsChange,
}: ConnectedWorkspaceBaseProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { density, theme } = usePreferences();
  const projectId = projectMeta?.project.id;

  const storiesQuery = useQuery({
    queryKey: ['workspace', 'userstories', projectId, 'all'],
    queryFn: () => fetchProjectUserStories(apiClient!, projectId!, { excludeArchived: false }),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const milestonesQuery = useQuery({
    queryKey: ['workspace', 'milestones', projectId],
    queryFn: () => fetchProjectMilestones(apiClient!, projectId!),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const epicsQuery = useQuery({
    queryKey: ['workspace', 'epics', projectId],
    queryFn: () => fetchProjectEpics(apiClient!, projectId!),
    enabled: Boolean(
      apiClient && typeof projectId === 'number' && projectMeta?.project.is_epics_activated
    ),
    staleTime: 60_000,
  });

  const filteredRaw = useMemo(
    () => filterRawStories(storiesQuery.data ?? [], search),
    [storiesQuery.data, search]
  );

  const backlogData = useMemo(() => {
    if (!projectMeta) return null;
    return mapToBacklogData(
      projectMeta,
      filteredRaw,
      milestonesQuery.data ?? [],
      epicsQuery.data ?? []
    );
  }, [projectMeta, filteredRaw, milestonesQuery.data, epicsQuery.data]);

  const rawById = useMemo(() => {
    const map = new Map<number, WorkspaceUserStoryDto>();
    for (const item of storiesQuery.data ?? []) {
      map.set(item.id, item);
    }
    return map;
  }, [storiesQuery.data]);

  const invalidateBacklogQueries = useCallback(() => {
    if (typeof projectId !== 'number') return;
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'userstories', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'milestones', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['projects', 'by-slug', projectSlug] });
    void queryClient.invalidateQueries({ queryKey: ['userstories', 'filters_data'] });
  }, [projectId, projectSlug, queryClient]);

  const adapter = useMemo<BacklogDataAdapter>(
    () => ({
      patchStory: async (storyId, patch, expectedVersion) => {
        if (!apiClient) return;
        const currentEpics = (rawById.get(storyId)?.epics ?? []).map((e) => e.id);
        await patchBacklogStory(apiClient, storyId, currentEpics, patch, expectedVersion);
        invalidateBacklogQueries();
      },
      bulkUpdateBacklogOrder: async (milestoneId, items) => {
        if (!apiClient || typeof projectId !== 'number') return;
        await bulkUpdateBacklogOrder(apiClient, projectId, milestoneId, items);
        invalidateBacklogQueries();
      },
      bulkCreateStories: async (payload) => {
        if (!apiClient || !projectMeta) return [];
        const created = await bulkCreateWorkspaceStories(apiClient, payload);
        invalidateBacklogQueries();
        return mapToBacklogData(projectMeta, created, [], []).stories;
      },
      createMilestone: async (input) => {
        if (!apiClient || typeof projectId !== 'number') {
          throw new Error('Workspace API client unavailable.');
        }
        const created = await createWorkspaceMilestone(apiClient, projectId, input);
        invalidateBacklogQueries();
        return created;
      },
      updateMilestone: async (milestoneId, input) => {
        if (!apiClient) {
          throw new Error('Workspace API client unavailable.');
        }
        const updated = await updateWorkspaceMilestone(apiClient, milestoneId, input);
        invalidateBacklogQueries();
        return updated;
      },
      deleteMilestone: async (milestoneId) => {
        if (!apiClient) return;
        await deleteWorkspaceMilestone(apiClient, milestoneId);
        invalidateBacklogQueries();
      },
      onPeekChange: (peekValue) => {
        if (!peekValue) {
          if (activePeekRef !== null) onTogglePeek(activePeekRef);
          return;
        }
        const match = /^us-(\d+)$/.exec(peekValue);
        if (match) {
          onTogglePeek(Number.parseInt(match[1], 10));
        }
      },
    }),
    [
      activePeekRef,
      apiClient,
      invalidateBacklogQueries,
      onTogglePeek,
      projectId,
      projectMeta,
      rawById,
    ]
  );

  const dir = typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';

  return (
    <section className="ws-stage" aria-labelledby="backlog-heading" data-project-slug={projectSlug}>
      <h1 id="backlog-heading" className="ws-sr-only">
        {t(locale, 'stubBacklogTitle')}
      </h1>

      {isProjectLoading || (projectMeta && (storiesQuery.isPending || milestonesQuery.isPending)) ? (
        <WorkspaceLoadingSkeleton label={t(locale, 'stubBacklogTitle')} />
      ) : projectError || !projectMeta || !backlogData ? (
        <div className="ws-status-banner" role="status">
          <span>
            {projectError?.message ??
              (locale === 'zh' ? '无法加载待办池数据。' : 'Unable to load project backlog data.')}
          </span>
          <div className="ws-status-actions">
            {onRetryProject && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRetryProject}
                leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
              >
                <span>{locale === 'zh' ? '重试' : 'Retry'}</span>
              </Button>
            )}
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          </div>
        </div>
      ) : (
        <BacklogWorkspace
          project={backlogData.backlogProject}
          initialStories={backlogData.stories}
          initialMilestones={backlogData.milestones}
          defaultViewMode={search.mode === 'list' ? 'single' : 'split'}
          defaultDensity={density}
          adapter={adapter}
          dir={dir}
          theme={theme}
          activePeekRef={activePeekRef}
          onTogglePeek={onTogglePeek}
          onVisibleStoryRefsChange={onVisibleStoryRefsChange}
        />
      )}
    </section>
  );
}

export function ConnectedEpicsView({
  config,
  locale,
  languageTag,
  projectSlug,
  projectMeta,
  isProjectLoading,
  projectError,
  onRetryProject,
  search,
  legacyUrl,
  onTogglePeek,
}: ConnectedWorkspaceBaseProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { density } = usePreferences();
  const projectId = projectMeta?.project.id;

  const epicsQuery = useQuery({
    queryKey: ['workspace', 'epics', projectId],
    queryFn: () => fetchProjectEpics(apiClient!, projectId!),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const storiesQuery = useQuery({
    queryKey: ['workspace', 'userstories', projectId, 'all'],
    queryFn: () => fetchProjectUserStories(apiClient!, projectId!, { excludeArchived: false }),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const filteredStories = useMemo(
    () => filterRawStories(storiesQuery.data ?? [], search),
    [storiesQuery.data, search]
  );

  const epicsData = useMemo(() => {
    if (!projectMeta) return null;
    return mapToEpicsData(projectMeta, epicsQuery.data ?? [], filteredStories);
  }, [projectMeta, epicsQuery.data, filteredStories]);

  const invalidateEpicsQueries = useCallback(() => {
    if (typeof projectId !== 'number') return;
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'epics', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'userstories', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['userstories', 'filters_data'] });
  }, [projectId, queryClient]);

  const adapter = useMemo(() => {
    if (!apiClient) return undefined;
    const base = createClientEpicsAdapter(apiClient, invalidateEpicsQueries);
    return {
      ...base,
      onPeekChange: (peekVal: string | null) => {
        if (!peekVal) return;
        const match = /^us-(\d+)$/.exec(peekVal);
        if (match) {
          onTogglePeek(Number.parseInt(match[1], 10));
        }
      },
    };
  }, [apiClient, invalidateEpicsQueries, onTogglePeek]);

  return (
    <section className="ws-stage" aria-labelledby="epics-heading" data-project-slug={projectSlug}>
      <h1 id="epics-heading" className="ws-sr-only">
        {t(locale, 'stubEpicsTitle')}
      </h1>

      {isProjectLoading || (projectMeta && (epicsQuery.isPending || storiesQuery.isPending)) ? (
        <WorkspaceLoadingSkeleton label={t(locale, 'stubEpicsTitle')} />
      ) : projectError || !projectMeta || !epicsData ? (
        <div className="ws-status-banner" role="status">
          <span>
            {projectError?.message ??
              (locale === 'zh' ? '无法加载史诗数据。' : 'Unable to load project epics.')}
          </span>
          <div className="ws-status-actions">
            {onRetryProject && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRetryProject}
                leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
              >
                <span>{locale === 'zh' ? '重试' : 'Retry'}</span>
              </Button>
            )}
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          </div>
        </div>
      ) : (
        <I18nProvider config={config} language={languageTag}>
          <EpicsWorkspace
            project={epicsData.epicsProject}
            initialEpics={epicsData.epics}
            initialDensity={density}
            adapter={adapter}
          />
        </I18nProvider>
      )}
    </section>
  );
}

export interface ConnectedStoryDetailViewProps {
  config: RuntimeConfig;
  locale: SupportedLocale;
  projectSlug: string;
  storyRef: number;
  projectMeta?: ProjectMetadataCacheEntry;
  isProjectLoading: boolean;
  legacyUrl: string;
  onBack?: () => void;
}

export function ConnectedStoryDetailView({
  config,
  locale,
  projectSlug,
  storyRef,
  projectMeta,
  isProjectLoading,
  legacyUrl,
  onBack,
}: ConnectedStoryDetailViewProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const projectId = projectMeta?.project.id;

  const allStoriesQuery = useQuery({
    queryKey: ['workspace', 'userstories', projectId, 'kanban'],
    queryFn: () => fetchProjectUserStories(apiClient!, projectId!, { excludeArchived: true }),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 60_000,
  });

  const detailQuery = useQuery({
    queryKey: ['workspace', 'story-detail', projectId, storyRef],
    queryFn: () =>
      fetchStoryDetailBundle(apiClient!, projectMeta!, storyRef, allStoriesQuery.data),
    enabled: Boolean(
      apiClient && projectMeta && Number.isFinite(storyRef) && storyRef > 0
    ),
    staleTime: 15_000,
    retry: false,
  });

  const adapter = useMemo(() => {
    if (!apiClient || !projectMeta) return null;
    return createClientStoryDetailAdapter(
      apiClient,
      projectMeta,
      session?.user
        ? {
            id: session.user.id,
            username: session.user.username,
            fullName: session.user.fullName,
            avatarUrl: session.user.photo,
          }
        : undefined
    );
  }, [apiClient, projectMeta, session?.user]);

  const handleStoryUpdated = useCallback(() => {
    if (typeof projectId !== 'number') return;
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'userstories', projectId] });
    void queryClient.invalidateQueries({
      queryKey: ['workspace', 'story-detail', projectId, storyRef],
    });
  }, [projectId, queryClient, storyRef]);

  if (isProjectLoading || (projectMeta && detailQuery.isPending)) {
    return <WorkspaceLoadingSkeleton label={`US-#${storyRef}`} />;
  }

  if (!projectMeta || !detailQuery.data || !adapter) {
    return (
      <div className="ws-status-banner" role="status">
        <span>
          {locale === 'zh'
            ? `未能加载用户故事 #${storyRef}`
            : `Unable to load user story #${storyRef}.`}
        </span>
        <div className="ws-status-actions">
          {onBack && (
            <Button type="button" size="sm" variant="secondary" onClick={onBack}>
              <span>{t(locale, 'backToKanban')}</span>
            </Button>
          )}
          <a
            href={legacyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ui-btn"
            data-variant="secondary"
            data-size="sm"
          >
            <span>{t(locale, 'openLegacyTaiga')}</span>
            <Icon icon={ExternalLink} size={13} textWeight={500} directional />
          </a>
        </div>
      </div>
    );
  }

  return (
    <StoryDetailPage
      key={`${projectMeta.project.id}-${storyRef}`}
      projectSlug={projectSlug}
      projectName={projectMeta.project.name}
      projectId={projectMeta.project.id}
      usRef={storyRef}
      story={detailQuery.data.story}
      metadata={detailQuery.data.metadata}
      adapter={adapter}
      maxUploadFileSize={config.maxUploadFileSize}
      onStoryUpdated={handleStoryUpdated}
      onBack={onBack}
    />
  );
}

export interface ConnectedPeekStoryContentProps {
  config: RuntimeConfig;
  locale: SupportedLocale;
  peekRef: number;
  projectMeta?: ProjectMetadataCacheEntry;
  legacyUrl: string;
}

export function ConnectedPeekStoryContent({
  config,
  locale,
  peekRef,
  projectMeta,
  legacyUrl,
}: ConnectedPeekStoryContentProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const projectId = projectMeta?.project.id;

  const allStoriesQuery = useQuery({
    queryKey: ['workspace', 'userstories', projectId, 'kanban'],
    queryFn: () => fetchProjectUserStories(apiClient!, projectId!, { excludeArchived: true }),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 60_000,
  });

  const detailQuery = useQuery({
    queryKey: ['workspace', 'story-detail', projectId, peekRef],
    queryFn: () => fetchStoryDetailBundle(apiClient!, projectMeta!, peekRef, allStoriesQuery.data),
    enabled: Boolean(apiClient && projectMeta && peekRef > 0),
    staleTime: 15_000,
    retry: false,
  });

  const adapter = useMemo(() => {
    if (!apiClient || !projectMeta) return null;
    return createClientStoryDetailAdapter(
      apiClient,
      projectMeta,
      session?.user
        ? {
            id: session.user.id,
            username: session.user.username,
            fullName: session.user.fullName,
            avatarUrl: session.user.photo,
          }
        : undefined
    );
  }, [apiClient, projectMeta, session?.user]);

  const handleStoryUpdated = useCallback(() => {
    if (typeof projectId !== 'number') return;
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'userstories', projectId] });
    void queryClient.invalidateQueries({
      queryKey: ['workspace', 'story-detail', projectId, peekRef],
    });
  }, [peekRef, projectId, queryClient]);

  if (!projectMeta || !apiClient || detailQuery.isError) {
    return (
      <div className="peek-dock-placeholder">
        <h2 className="peek-dock-placeholder-title tabular-nums">
          {t(locale, 'stubStoryTitle')} #{peekRef}
        </h2>
        <div className="peek-dock-placeholder-meta tabular-nums">
          <span>
            <code>?peek=us-{peekRef}</code>
          </span>
        </div>
        <div className="peek-dock-placeholder-actions">
          <a
            href={legacyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ui-btn"
            data-variant="secondary"
            data-size="sm"
          >
            <span>{t(locale, 'openLegacyTaiga')}</span>
            <Icon icon={ExternalLink} size={13} textWeight={500} directional />
          </a>
        </div>
      </div>
    );
  }

  if (detailQuery.isPending || !detailQuery.data || !adapter) {
    return <WorkspaceLoadingSkeleton label={`US-#${peekRef}`} />;
  }

  return (
    <div className="ws-peek-scroll">
      <StoryDetailPanel
        key={`dock-${projectMeta.project.id}-${peekRef}`}
        projectId={projectMeta.project.id}
        usRef={peekRef}
        mode="dock"
        story={detailQuery.data.story}
        metadata={detailQuery.data.metadata}
        adapter={adapter}
        maxUploadFileSize={config.maxUploadFileSize}
        onStoryUpdated={handleStoryUpdated}
      />
    </div>
  );
}
