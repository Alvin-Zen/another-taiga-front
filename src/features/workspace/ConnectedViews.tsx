import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { Avatar, Button, Icon } from '../../components/ui';
import { isRtlLanguage, type RuntimeConfig } from '../../config/runtimeConfig';
import { usePreferences } from '../../app/PreferencesContext';
import { t, type SupportedLocale } from '../../i18n';
import { useAuth } from '../auth';
import {
  BacklogWorkspace,
  type BacklogDataAdapter,
  type BacklogStory,
  type BacklogViewMode,
  type BulkCreateStoriesPayload,
  type BulkOrderItem,
  type MilestoneInput,
  type StoryPatch as BacklogStoryPatch,
} from '../backlog';
import { EpicProgressBar, EpicsWorkspace, computeEpicProgress } from '../epics';
import {
  IssueDetailPanel,
  IssuesWorkspace,
  buildIssuesProject,
  createIssue,
  deleteIssue,
  fetchIssueByRef,
  fetchIssueComments,
  fetchProjectIssues,
  mapIssueDtoToItem,
  patchIssue,
  postIssueComment,
  type IssueCreateInput,
  type IssuePatch,
} from '../issues';
import { filterStoriesBySearch, type WorkspaceSearch } from '../filters';
import {
  KanbanBoard,
  type BulkKanbanOrderPayload,
  type KanbanUserStory,
  type StoryQuickPatch,
} from '../kanban';
import type { ProjectMetadataCacheEntry } from '../projects';
import { StoryDetailPage, StoryDetailPanel, type StoryProjectMetadata } from '../story-detail';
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

function WorkspaceErrorBanner({
  locale,
  message,
  legacyUrl,
  onRetry,
}: {
  locale: SupportedLocale;
  message: string;
  legacyUrl: string | null;
  onRetry?: () => void;
}) {
  return (
    <div className="ws-status-banner" role="alert">
      <span className="ws-status-text">{message}</span>
      <div className="ws-status-actions">
        {onRetry && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onRetry}
            leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
          >
            <span>{locale === 'zh' ? '重试' : 'Retry'}</span>
          </Button>
        )}
        {legacyUrl && (
          <a
            href={legacyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ui-btn"
            data-variant="secondary"
            data-size="sm"
            data-trailing-icon="true"
          >
            <span>{t(locale, 'openLegacyTaiga')}</span>
            <Icon icon={ExternalLink} size={13} textWeight={500} directional />
          </a>
        )}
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
  legacyUrl: string | null;
  activePeekRef: number | null;
  onTogglePeek: (storyRef: number) => void;
  onPeekChange?: (peek: string | null) => void;
  onVisibleStoryRefsChange?: (refs: number[]) => void;
  onChangeViewMode?: (mode: BacklogViewMode) => void;
}

export function ConnectedKanbanView({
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

  const bulkOrderMutation = useMutation({
    mutationFn: async (payload: BulkKanbanOrderPayload) => {
      if (!apiClient) return;
      await bulkUpdateKanbanOrder(apiClient, payload);
    },
    onSuccess: () => {
      invalidateStories();
    },
  });

  const quickPatchMutation = useMutation({
    mutationFn: async ({
      story,
      patch,
    }: {
      story: KanbanUserStory;
      patch: StoryQuickPatch;
    }) => {
      if (!apiClient || !projectMeta) return;
      await patchKanbanStoryQuick(
        apiClient,
        projectMeta,
        story,
        rawById.get(story.id),
        patch
      );
      return patch;
    },
    onSuccess: (patch) => {
      invalidateStories();
      if (patch?.epicId !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ['workspace', 'epics', projectId] });
      }
    },
  });

  const activeError =
    projectError ?? storiesQuery.error ?? milestonesQuery.error ?? epicsQuery.error ?? null;

  const handleRetryAll = useCallback(() => {
    if (projectError) onRetryProject?.();
    if (storiesQuery.isError) void storiesQuery.refetch();
    if (milestonesQuery.isError) void milestonesQuery.refetch();
    if (epicsQuery.isError) void epicsQuery.refetch();
  }, [epicsQuery, milestonesQuery, onRetryProject, projectError, storiesQuery]);

  const dir = isRtlLanguage(config, languageTag) ? 'rtl' : 'ltr';
  const uncategorizedLabel = locale === 'zh' ? '未归类泳道' : 'Unassigned';

  return (
    <section className="ws-stage" aria-labelledby="kanban-heading" data-project-slug={projectSlug}>
      <h1 id="kanban-heading" className="ws-sr-only">
        {t(locale, 'stubKanbanTitle')}
      </h1>

      {isProjectLoading || (projectMeta && storiesQuery.isPending) ? (
        <WorkspaceLoadingSkeleton label={t(locale, 'stubKanbanTitle')} />
      ) : activeError || !projectMeta || !kanbanData ? (
        <WorkspaceErrorBanner
          locale={locale}
          message={
            activeError?.message ??
            (locale === 'zh' ? '无法加载项目看板数据。' : 'Unable to load project board data.')
          }
          legacyUrl={legacyUrl}
          onRetry={handleRetryAll}
        />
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
          onBulkUpdateOrder={(payload) => bulkOrderMutation.mutateAsync(payload)}
          onQuickPatch={(story, patch) =>
            quickPatchMutation.mutateAsync({ story, patch }).then(() => undefined)
          }
        />
      )}
    </section>
  );
}

export function ConnectedBacklogView({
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
  activePeekRef,
  onTogglePeek,
  onVisibleStoryRefsChange,
  onChangeViewMode,
}: ConnectedWorkspaceBaseProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { density, setDensity, theme } = usePreferences();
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

  const patchStoryMutation = useMutation({
    mutationFn: async ({
      storyId,
      patch,
      expectedVersion,
    }: {
      storyId: number;
      patch: BacklogStoryPatch;
      expectedVersion: number;
    }) => {
      if (!apiClient || !projectMeta) return;
      const raw = rawById.get(storyId);
      const currentEpics = (raw?.epics ?? []).map((e) => e.id);
      await patchBacklogStory(
        apiClient,
        projectMeta,
        storyId,
        raw,
        currentEpics,
        patch,
        expectedVersion
      );
    },
    onSuccess: () => invalidateBacklogQueries(),
  });

  const bulkOrderMutation = useMutation({
    mutationFn: async ({
      milestoneId,
      items,
    }: {
      milestoneId: number | null;
      items: BulkOrderItem[];
    }) => {
      if (!apiClient || typeof projectId !== 'number') return;
      await bulkUpdateBacklogOrder(apiClient, projectId, milestoneId, items);
    },
    onSuccess: () => invalidateBacklogQueries(),
  });

  const bulkCreateMutation = useMutation({
    mutationFn: async (payload: BulkCreateStoriesPayload): Promise<BacklogStory[]> => {
      if (!apiClient || !projectMeta) return [];
      const created = await bulkCreateWorkspaceStories(apiClient, payload);
      return mapToBacklogData(projectMeta, created, [], []).stories;
    },
    onSuccess: () => invalidateBacklogQueries(),
  });

  const createMsMutation = useMutation({
    mutationFn: async (input: MilestoneInput) => {
      if (!apiClient || typeof projectId !== 'number') {
        throw new Error('Workspace API client unavailable.');
      }
      return createWorkspaceMilestone(apiClient, projectId, input);
    },
    onSuccess: () => invalidateBacklogQueries(),
  });

  const updateMsMutation = useMutation({
    mutationFn: async ({
      milestoneId,
      input,
    }: {
      milestoneId: number;
      input: Partial<MilestoneInput>;
    }) => {
      if (!apiClient) {
        throw new Error('Workspace API client unavailable.');
      }
      return updateWorkspaceMilestone(apiClient, milestoneId, input);
    },
    onSuccess: () => invalidateBacklogQueries(),
  });

  const deleteMsMutation = useMutation({
    mutationFn: async (milestoneId: number) => {
      if (!apiClient) return;
      await deleteWorkspaceMilestone(apiClient, milestoneId);
    },
    onSuccess: () => invalidateBacklogQueries(),
  });

  const adapter = useMemo<BacklogDataAdapter>(
    () => ({
      patchStory: (storyId, patch, expectedVersion) =>
        patchStoryMutation.mutateAsync({ storyId, patch, expectedVersion }),
      bulkUpdateBacklogOrder: (milestoneId, items) =>
        bulkOrderMutation.mutateAsync({ milestoneId, items }),
      bulkCreateStories: (payload) => bulkCreateMutation.mutateAsync(payload),
      createMilestone: (input) => createMsMutation.mutateAsync(input),
      updateMilestone: (milestoneId, input) =>
        updateMsMutation.mutateAsync({ milestoneId, input }),
      deleteMilestone: (milestoneId) => deleteMsMutation.mutateAsync(milestoneId),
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
      bulkCreateMutation,
      bulkOrderMutation,
      createMsMutation,
      deleteMsMutation,
      onTogglePeek,
      patchStoryMutation,
      updateMsMutation,
    ]
  );

  const activeError =
    projectError ?? storiesQuery.error ?? milestonesQuery.error ?? epicsQuery.error ?? null;

  const handleRetryAll = useCallback(() => {
    if (projectError) onRetryProject?.();
    if (storiesQuery.isError) void storiesQuery.refetch();
    if (milestonesQuery.isError) void milestonesQuery.refetch();
    if (epicsQuery.isError) void epicsQuery.refetch();
  }, [epicsQuery, milestonesQuery, onRetryProject, projectError, storiesQuery]);

  const dir = isRtlLanguage(config, languageTag) ? 'rtl' : 'ltr';
  const resolvedViewMode: BacklogViewMode = search.mode === 'list' ? 'single' : 'split';

  return (
    <section className="ws-stage" aria-labelledby="backlog-heading" data-project-slug={projectSlug}>
      <h1 id="backlog-heading" className="ws-sr-only">
        {t(locale, 'stubBacklogTitle')}
      </h1>

      {isProjectLoading || (projectMeta && (storiesQuery.isPending || milestonesQuery.isPending)) ? (
        <WorkspaceLoadingSkeleton label={t(locale, 'stubBacklogTitle')} />
      ) : activeError || !projectMeta || !backlogData ? (
        <WorkspaceErrorBanner
          locale={locale}
          message={
            activeError?.message ??
            (locale === 'zh' ? '无法加载待办池数据。' : 'Unable to load project backlog data.')
          }
          legacyUrl={legacyUrl}
          onRetry={handleRetryAll}
        />
      ) : (
        <BacklogWorkspace
          project={backlogData.backlogProject}
          initialStories={backlogData.stories}
          initialMilestones={backlogData.milestones}
          defaultViewMode={resolvedViewMode}
          viewMode={resolvedViewMode}
          onViewModeChange={onChangeViewMode}
          defaultDensity={density}
          onDensityChange={setDensity}
          embeddedInShell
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
  onPeekChange,
}: ConnectedWorkspaceBaseProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const { density, setDensity } = usePreferences();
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
        if (onPeekChange) {
          onPeekChange(peekVal);
          return;
        }
        if (!peekVal) return;
        const match = /^us-(\d+)$/.exec(peekVal);
        if (match) {
          onTogglePeek(Number.parseInt(match[1], 10));
        }
      },
    };
  }, [apiClient, invalidateEpicsQueries, onPeekChange, onTogglePeek]);

  const activeError = projectError ?? epicsQuery.error ?? storiesQuery.error ?? null;

  const handleRetryAll = useCallback(() => {
    if (projectError) onRetryProject?.();
    if (epicsQuery.isError) void epicsQuery.refetch();
    if (storiesQuery.isError) void storiesQuery.refetch();
  }, [epicsQuery, onRetryProject, projectError, storiesQuery]);

  return (
    <section className="ws-stage" aria-labelledby="epics-heading" data-project-slug={projectSlug}>
      <h1 id="epics-heading" className="ws-sr-only">
        {t(locale, 'stubEpicsTitle')}
      </h1>

      {isProjectLoading || (projectMeta && (epicsQuery.isPending || storiesQuery.isPending)) ? (
        <WorkspaceLoadingSkeleton label={t(locale, 'stubEpicsTitle')} />
      ) : activeError || !projectMeta || !epicsData ? (
        <WorkspaceErrorBanner
          locale={locale}
          message={
            activeError?.message ??
            (locale === 'zh' ? '无法加载史诗数据。' : 'Unable to load project epics.')
          }
          legacyUrl={legacyUrl}
          onRetry={handleRetryAll}
        />
      ) : (
        <EpicsWorkspace
          project={epicsData.epicsProject}
          initialEpics={epicsData.epics}
          initialDensity={density}
          onDensityChange={setDensity}
          embeddedInShell
          activePeekRef={activePeekRef}
          adapter={adapter}
        />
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
  projectError?: Error | null;
  onRetryProject?: () => void;
  legacyUrl: string | null;
  onBack?: () => void;
}

export function ConnectedStoryDetailView({
  config,
  locale,
  projectSlug,
  storyRef,
  projectMeta,
  isProjectLoading,
  projectError,
  onRetryProject,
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
    queryFn: () => fetchStoryDetailBundle(apiClient!, projectMeta!, storyRef),
    enabled: Boolean(apiClient && projectMeta && Number.isFinite(storyRef) && storyRef > 0),
    staleTime: 15_000,
    retry: false,
  });

  const mergedMetadata = useMemo<StoryProjectMetadata | null>(() => {
    if (!detailQuery.data) return null;
    return {
      ...detailQuery.data.metadata,
      references: (allStoriesQuery.data ?? []).map((s) => ({
        ref: s.ref,
        subject: s.subject,
        kind: 'us' as const,
      })),
    };
  }, [allStoriesQuery.data, detailQuery.data]);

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

  const handleRetry = useCallback(() => {
    if (projectError) onRetryProject?.();
    if (detailQuery.isError) void detailQuery.refetch();
  }, [detailQuery, onRetryProject, projectError]);

  if (isProjectLoading || (projectMeta && detailQuery.isPending)) {
    return <WorkspaceLoadingSkeleton label={`US-#${storyRef}`} />;
  }

  if (!projectMeta || !detailQuery.data || !mergedMetadata || !adapter) {
    return (
      <div className="ws-status-banner" role="alert">
        <span className="ws-status-text">
          {projectError?.message ??
            detailQuery.error?.message ??
            (locale === 'zh'
              ? `未能加载用户故事 #${storyRef}。`
              : `Unable to load user story #${storyRef}.`)}
        </span>
        <div className="ws-status-actions">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleRetry}
            leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
          >
            <span>{locale === 'zh' ? '重试' : 'Retry'}</span>
          </Button>
          {onBack && (
            <Button type="button" size="sm" variant="secondary" onClick={onBack}>
              <span>{t(locale, 'backToKanban')}</span>
            </Button>
          )}
          {legacyUrl && (
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
              data-trailing-icon="true"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          )}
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
      metadata={mergedMetadata}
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
  legacyUrl: string | null;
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
    queryFn: () => fetchStoryDetailBundle(apiClient!, projectMeta!, peekRef),
    enabled: Boolean(apiClient && projectMeta && peekRef > 0),
    staleTime: 15_000,
    retry: false,
  });

  const mergedMetadata = useMemo<StoryProjectMetadata | null>(() => {
    if (!detailQuery.data) return null;
    return {
      ...detailQuery.data.metadata,
      references: (allStoriesQuery.data ?? []).map((s) => ({
        ref: s.ref,
        subject: s.subject,
        kind: 'us' as const,
      })),
    };
  }, [allStoriesQuery.data, detailQuery.data]);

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
            {detailQuery.isError
              ? locale === 'zh'
                ? `加载 #${peekRef} 失败`
                : `Failed to load #${peekRef}`
              : `?peek=us-${peekRef}`}
          </span>
        </div>
        <div className="peek-dock-placeholder-actions" style={{ display: 'inline-flex', gap: '0.5rem' }}>
          {detailQuery.isError && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void detailQuery.refetch()}
              leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
            >
              <span>{locale === 'zh' ? '重试' : 'Retry'}</span>
            </Button>
          )}
          {legacyUrl && (
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
              data-trailing-icon="true"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (detailQuery.isPending || !detailQuery.data || !mergedMetadata || !adapter) {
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
        metadata={mergedMetadata}
        adapter={adapter}
        maxUploadFileSize={config.maxUploadFileSize}
        onStoryUpdated={handleStoryUpdated}
      />
    </div>
  );
}

export interface ConnectedPeekEpicContentProps {
  locale: SupportedLocale;
  peekRef: number;
  projectMeta?: ProjectMetadataCacheEntry;
  legacyUrl: string | null;
  onInspectStory?: (storyRef: number) => void;
}

export function ConnectedPeekEpicContent({
  locale,
  peekRef,
  projectMeta,
  legacyUrl,
  onInspectStory,
}: ConnectedPeekEpicContentProps) {
  const apiClient = useWorkspaceApiClient();
  const projectId = projectMeta?.project.id;
  const isZh = locale === 'zh';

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

  const epicsData = useMemo(() => {
    if (!projectMeta) return null;
    return mapToEpicsData(projectMeta, epicsQuery.data ?? [], storiesQuery.data ?? []);
  }, [epicsQuery.data, projectMeta, storiesQuery.data]);

  const epic = useMemo(
    () => epicsData?.epics.find((item) => item.ref === peekRef) ?? null,
    [epicsData, peekRef]
  );

  if (
    !projectMeta ||
    !apiClient ||
    epicsQuery.isError ||
    storiesQuery.isError ||
    (!epicsQuery.isPending && !storiesQuery.isPending && !epic)
  ) {
    return (
      <div className="peek-dock-placeholder">
        <h2 className="peek-dock-placeholder-title tabular-nums">
          {isZh ? `史诗 #${peekRef}` : `Epic #${peekRef}`}
        </h2>
        <div className="peek-dock-placeholder-meta tabular-nums">
          <span>
            {epicsQuery.isError || storiesQuery.isError
              ? isZh
                ? `加载史诗 #${peekRef} 失败`
                : `Failed to load epic #${peekRef}`
              : isZh
                ? `未找到史诗 #${peekRef}`
                : `Epic #${peekRef} not found`}
          </span>
        </div>
        <div className="peek-dock-placeholder-actions" style={{ display: 'inline-flex', gap: '0.5rem' }}>
          {(epicsQuery.isError || storiesQuery.isError) && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                if (epicsQuery.isError) void epicsQuery.refetch();
                if (storiesQuery.isError) void storiesQuery.refetch();
              }}
              leadingIcon={<Icon icon={RefreshCw} size={13} textWeight={500} />}
            >
              <span>{isZh ? '重试' : 'Retry'}</span>
            </Button>
          )}
          {legacyUrl && (
            <a
              href={legacyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
              data-trailing-icon="true"
            >
              <span>{t(locale, 'openLegacyTaiga')}</span>
              <Icon icon={ExternalLink} size={13} textWeight={500} directional />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (epicsQuery.isPending || storiesQuery.isPending || !epicsData || !epic) {
    return <WorkspaceLoadingSkeleton label={isZh ? `史诗 #${peekRef}` : `Epic #${peekRef}`} />;
  }

  const status = epicsData.epicsProject.epicStatuses.find((s) => s.id === epic.status);
  const assignee =
    epic.assignedTo !== null
      ? epicsData.epicsProject.members.find((m) => m.id === epic.assignedTo)
      : undefined;
  const linkedStories = epic.relatedStoryIds
    .map((id) => epicsData.epicsProject.availableStories.find((s) => s.id === id))
    .filter((story): story is NonNullable<typeof story> => Boolean(story));
  const progress = computeEpicProgress(linkedStories);

  return (
    <div className="ws-peek-scroll">
      <article className="ws-epic-peek" aria-label={epic.subject}>
          <header className="ws-epic-peek-head">
            <div className="ws-epic-peek-badges">
              <span
                className="epics-color-dot"
                style={{ backgroundColor: epic.color }}
                aria-hidden="true"
              />
              <span className="ws-epic-peek-ref tabular-nums">#{epic.ref}</span>
              {status && (
                <span className="ws-epic-peek-status">
                  <span
                    className="epics-color-dot"
                    style={{ backgroundColor: status.color }}
                    aria-hidden="true"
                  />
                  <span>{status.name}</span>
                </span>
              )}
              {(epic.isBlocked || progress.blocked > 0) && (
                <span className="epics-blocked-badge">{isZh ? '阻塞' : 'Blocked'}</span>
              )}
            </div>
            <h2 className="ws-epic-peek-title">{epic.subject}</h2>
          </header>

          <dl className="ws-epic-peek-meta-grid">
            <dt className="ws-epic-peek-meta-label">{isZh ? '指派人' : 'Assignee'}</dt>
            <dd className="ws-epic-peek-meta-value" style={{ margin: 0 }}>
              {assignee ? (
                <>
                  <Avatar name={assignee.fullName} src={assignee.photoUrl} />
                  <span>{assignee.fullName}</span>
                </>
              ) : (
                <span className="ws-epic-peek-description-empty">
                  {isZh ? '未指派' : 'Unassigned'}
                </span>
              )}
            </dd>

            <dt className="ws-epic-peek-meta-label">{isZh ? '进度' : 'Progress'}</dt>
            <dd className="ws-epic-peek-meta-value" style={{ margin: 0 }}>
              <EpicProgressBar progress={progress} />
            </dd>
          </dl>

          <section className="ws-epic-peek-section">
            <h3 className="ws-epic-peek-section-title">{isZh ? '描述' : 'Description'}</h3>
            <p
              className={
                epic.description.trim()
                  ? 'ws-epic-peek-description'
                  : 'ws-epic-peek-description ws-epic-peek-description-empty'
              }
            >
              {epic.description.trim() || (isZh ? '暂无描述' : 'No description yet.')}
            </p>
          </section>

          <section className="ws-epic-peek-section">
            <h3 className="ws-epic-peek-section-title tabular-nums">
              {isZh ? `关联用户故事 (${linkedStories.length})` : `Related user stories (${linkedStories.length})`}
            </h3>
            {linkedStories.length === 0 ? (
              <p className="ws-epic-peek-description ws-epic-peek-description-empty">
                {isZh ? '暂无关联用户故事。' : 'No linked user stories.'}
              </p>
            ) : (
              <ul className="ws-epic-peek-stories">
                {linkedStories.map((story) => (
                  <li key={story.id}>
                    <button
                      type="button"
                      className="ws-epic-peek-story-btn"
                      onClick={() => onInspectStory?.(story.ref)}
                      aria-label={isZh ? `预览故事 #${story.ref}` : `Inspect story #${story.ref}`}
                    >
                      <span
                        className="epics-color-dot"
                        style={{ backgroundColor: story.statusColor }}
                        aria-hidden="true"
                      />
                      <span className="ws-epic-peek-ref tabular-nums">#{story.ref}</span>
                      <span className="ws-epic-peek-story-subject">{story.subject}</span>
                      <span className="ws-epic-peek-story-status">{story.statusName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {legacyUrl && (
            <div className="ws-epic-peek-actions">
              <a
                href={legacyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-btn"
                data-variant="secondary"
                data-size="sm"
                data-trailing-icon="true"
              >
                <span>{t(locale, 'openLegacyTaiga')}</span>
                <Icon icon={ExternalLink} size={13} textWeight={500} directional />
              </a>
            </div>
          )}
        </article>
      </div>
  );
}

export interface ConnectedIssuesViewProps {
  locale: SupportedLocale;
  projectSlug: string;
  projectMeta?: ProjectMetadataCacheEntry;
  isProjectLoading: boolean;
  projectError?: Error | null;
  onRetryProject?: () => void;
  legacyUrl: string | null;
  legacyModulesUrl: string | null;
  activePeekRef: number | null;
  onSelectIssue: (issueRef: number) => void;
}

export function ConnectedIssuesView({
  locale,
  projectMeta,
  isProjectLoading,
  projectError,
  onRetryProject,
  legacyUrl,
  legacyModulesUrl,
  activePeekRef,
  onSelectIssue,
}: ConnectedIssuesViewProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const projectId = projectMeta?.project.id;

  const milestonesQuery = useQuery({
    queryKey: ['workspace', 'milestones', projectId],
    queryFn: () => fetchProjectMilestones(apiClient!, projectId!),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const issuesQuery = useQuery({
    queryKey: ['projects', projectId, 'issues'],
    queryFn: () => fetchProjectIssues(apiClient!, projectId!),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 15_000,
  });

  const issuesProject = useMemo(() => {
    if (!projectMeta) return null;
    return buildIssuesProject(projectMeta, milestonesQuery.data ?? []);
  }, [milestonesQuery.data, projectMeta]);

  const issueItems = useMemo(() => {
    if (!issuesProject || !issuesQuery.data) return [];
    return issuesQuery.data.map((dto) => mapIssueDtoToItem(dto, issuesProject));
  }, [issuesProject, issuesQuery.data]);

  const createMutation = useMutation({
    mutationFn: async (input: IssueCreateInput) => {
      if (!apiClient) throw new Error('API client unavailable');
      return createIssue(apiClient, input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'issues'] });
    },
  });

  const patchMutation = useMutation({
    mutationFn: async ({ issueId, patch }: { issueId: number; patch: IssuePatch }) => {
      if (!apiClient || !issuesProject) throw new Error('API client unavailable');
      return patchIssue(apiClient, issueId, patch, issuesProject);
    },
    onSuccess: async (updated) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'issues'] }),
        queryClient.invalidateQueries({
          queryKey: ['projects', projectId, 'issues', 'by_ref', updated.ref],
        }),
      ]);
    },
  });

  if (isProjectLoading || (issuesQuery.isPending && !issuesQuery.data)) {
    return (
      <WorkspaceLoadingSkeleton
        label={locale === 'zh' ? '正在加载问题列表…' : 'Loading issues…'}
      />
    );
  }

  if (projectError || !projectMeta || !issuesProject) {
    return (
      <WorkspaceErrorBanner
        locale={locale}
        message={
          projectError?.message ??
          (locale === 'zh' ? '无法加载项目元数据。' : 'Unable to load project metadata.')
        }
        legacyUrl={legacyUrl}
        onRetry={onRetryProject}
      />
    );
  }

  if (issuesQuery.isError) {
    return (
      <WorkspaceErrorBanner
        locale={locale}
        message={
          locale === 'zh' ? '加载问题列表失败。' : 'Failed to load issues from Taiga API.'
        }
        legacyUrl={legacyUrl}
        onRetry={() => {
          void issuesQuery.refetch();
        }}
      />
    );
  }

  return (
    <IssuesWorkspace
      project={issuesProject}
      issues={issueItems}
      activePeekRef={activePeekRef}
      legacyModulesUrl={legacyModulesUrl}
      onSelectIssue={onSelectIssue}
      onCreateIssue={async (input) => {
        await createMutation.mutateAsync(input);
      }}
      onPatchIssue={(issueId, patch) => patchMutation.mutateAsync({ issueId, patch })}
    />
  );
}

export interface ConnectedPeekIssueContentProps {
  locale: SupportedLocale;
  peekRef: number;
  projectMeta?: ProjectMetadataCacheEntry;
  legacyUrl: string | null;
  mode?: 'peek' | 'page';
  onBack?: () => void;
  onPromoteToFullPage?: () => void;
  onDeleted?: () => void;
}

export function ConnectedPeekIssueContent({
  locale,
  peekRef,
  projectMeta,
  legacyUrl,
  mode = 'peek',
  onBack,
  onPromoteToFullPage,
  onDeleted,
}: ConnectedPeekIssueContentProps) {
  const apiClient = useWorkspaceApiClient();
  const queryClient = useQueryClient();
  const projectId = projectMeta?.project.id;

  const milestonesQuery = useQuery({
    queryKey: ['workspace', 'milestones', projectId],
    queryFn: () => fetchProjectMilestones(apiClient!, projectId!),
    enabled: Boolean(apiClient && typeof projectId === 'number'),
    staleTime: 30_000,
  });

  const issueQuery = useQuery({
    queryKey: ['projects', projectId, 'issues', 'by_ref', peekRef],
    queryFn: () => fetchIssueByRef(apiClient!, projectId!, peekRef),
    enabled: Boolean(apiClient && typeof projectId === 'number' && peekRef > 0),
    staleTime: 10_000,
  });

  const commentsQuery = useQuery({
    queryKey: ['projects', projectId, 'issues', issueQuery.data?.id, 'comments'],
    queryFn: () => fetchIssueComments(apiClient!, issueQuery.data!.id),
    enabled: Boolean(apiClient && issueQuery.data?.id),
    staleTime: 10_000,
  });

  const issuesProject = useMemo(() => {
    if (!projectMeta) return null;
    return buildIssuesProject(projectMeta, milestonesQuery.data ?? []);
  }, [milestonesQuery.data, projectMeta]);

  const issueItem = useMemo(() => {
    if (!issueQuery.data || !issuesProject) return null;
    return mapIssueDtoToItem(issueQuery.data, issuesProject);
  }, [issueQuery.data, issuesProject]);

  const patchMutation = useMutation({
    mutationFn: async ({ issueId, patch }: { issueId: number; patch: IssuePatch }) => {
      if (!apiClient || !issuesProject) throw new Error('API client unavailable');
      return patchIssue(apiClient, issueId, patch, issuesProject);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'issues'] }),
        queryClient.invalidateQueries({
          queryKey: ['projects', projectId, 'issues', 'by_ref', peekRef],
        }),
      ]);
    },
  });

  const commentMutation = useMutation({
    mutationFn: async ({
      issueId,
      version,
      comment,
    }: {
      issueId: number;
      version: number;
      comment: string;
    }) => {
      if (!apiClient) throw new Error('API client unavailable');
      return postIssueComment(apiClient, issueId, version, comment);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['projects', projectId, 'issues', 'by_ref', peekRef],
        }),
        queryClient.invalidateQueries({
          queryKey: ['projects', projectId, 'issues', issueQuery.data?.id, 'comments'],
        }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (issueId: number) => {
      if (!apiClient) throw new Error('API client unavailable');
      await deleteIssue(apiClient, issueId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'issues'] });
      onDeleted?.();
    },
  });

  if (issueQuery.isPending || !issuesProject) {
    return (
      <WorkspaceLoadingSkeleton
        label={locale === 'zh' ? `问题 #${peekRef}` : `Issue #${peekRef}`}
      />
    );
  }

  if (issueQuery.isError || !issueItem) {
    return (
      <WorkspaceErrorBanner
        locale={locale}
        message={
          locale === 'zh' ? `加载问题 #${peekRef} 失败。` : `Failed to load issue #${peekRef}.`
        }
        legacyUrl={legacyUrl}
        onRetry={() => {
          void issueQuery.refetch();
        }}
      />
    );
  }

  return (
    <IssueDetailPanel
      issue={issueItem}
      project={issuesProject}
      comments={commentsQuery.data ?? []}
      mode={mode}
      onPatch={(issueId, patch) => patchMutation.mutateAsync({ issueId, patch })}
      onPostComment={async (issueId, version, comment) => {
        await commentMutation.mutateAsync({ issueId, version, comment });
      }}
      onDelete={(issueId) => deleteMutation.mutateAsync(issueId)}
      onBack={onBack}
      onPromoteToFullPage={onPromoteToFullPage}
    />
  );
}
