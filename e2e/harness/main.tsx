import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createApiClient,
  executeWithOccRebase,
  OccConflictError as ApiOccConflictError,
} from '../../src/api';
import {
  Button,
  OccConflictDialog,
  setDensity,
  switchThemeInstant,
  type DensityMode,
  type OccConflictField,
  type ThemeMode,
} from '../../src/components/ui';
import { BacklogWorkspace } from '../../src/features/backlog';
import { KanbanBoard } from '../../src/features/kanban';
import {
  StoryDetailPanel,
  createTaigaStoryDetailAdapter,
  type StoryDetail,
} from '../../src/features/story-detail';
import {
  RealtimeCacheReconciler,
  TaigaEventsClient,
  bindRealtimeCacheReconciler,
  type TaigaChangeEvent,
} from '../../src/realtime';
import '../../src/styles/base.css';
import {
  HARNESS_BACKLOG_MILESTONES,
  HARNESS_BACKLOG_PROJECT,
  HARNESS_BACKLOG_STORIES,
  HARNESS_EPICS,
  HARNESS_KANBAN_STORIES,
  HARNESS_MEMBERS,
  HARNESS_MILESTONES,
  HARNESS_POINTS,
  HARNESS_STATUSES,
  HARNESS_STORY_DETAIL,
  HARNESS_STORY_METADATA,
  HARNESS_SWIMLANES,
} from './fixtures';

function HarnessToolbar({
  title,
  onToggleTheme,
  onToggleDensity,
  onToggleDir,
  theme,
  density,
  dir,
}: {
  title: string;
  onToggleTheme: () => void;
  onToggleDensity: () => void;
  onToggleDir: () => void;
  theme: ThemeMode;
  density: DensityMode;
  dir: 'ltr' | 'rtl';
}) {
  return (
    <header
      className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-panel)] px-3"
      style={{ height: '44px' }}
    >
      <strong className="text-[0.875rem] font-semibold">{title}</strong>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onToggleDensity} data-testid="harness-density">
          {density === 'compact' ? 'Compact (32px)' : 'Comfortable (40px)'}
        </Button>
        <Button size="sm" variant="secondary" onClick={onToggleTheme} data-testid="harness-theme">
          Theme: {theme}
        </Button>
        <Button size="sm" variant="secondary" onClick={onToggleDir} data-testid="harness-dir">
          Dir: {dir}
        </Button>
      </div>
    </header>
  );
}

function KanbanHarness({ density, dir }: { density: DensityMode; dir: 'ltr' | 'rtl' }) {
  const [lastPeek, setLastPeek] = useState<number | null>(null);
  const [lastPatch, setLastPatch] = useState<string>('none');

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="flex items-center gap-4 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1 text-[0.75rem] tabular-nums"
        data-testid="kanban-telemetry"
      >
        <span>Peek: {lastPeek ?? 'closed'}</span>
        <span>Last patch: {lastPatch}</span>
      </div>
      <div className="min-h-0 flex-1">
        <KanbanBoard
          projectId={42}
          statuses={HARNESS_STATUSES}
          swimlanes={HARNESS_SWIMLANES}
          stories={HARNESS_KANBAN_STORIES}
          members={HARNESS_MEMBERS}
          pointOptions={HARNESS_POINTS}
          milestones={HARNESS_MILESTONES}
          epics={HARNESS_EPICS}
          density={density}
          dir={dir}
          onTogglePeek={(ref) => setLastPeek((prev) => (prev === ref ? null : ref))}
          onQuickPatch={(story, patch) => {
            setLastPatch(`#${story.ref}:${JSON.stringify(patch)}`);
          }}
        />
      </div>
    </div>
  );
}

function BacklogHarness({
  density,
  dir,
  theme,
}: {
  density: DensityMode;
  dir: 'ltr' | 'rtl';
  theme: ThemeMode;
}) {
  return (
    <div className="min-h-0 flex-1">
      <BacklogWorkspace
        project={HARNESS_BACKLOG_PROJECT}
        initialStories={HARNESS_BACKLOG_STORIES}
        initialMilestones={HARNESS_BACKLOG_MILESTONES}
        defaultViewMode="split"
        defaultDensity={density}
        defaultTargetMilestoneId={301}
        dir={dir}
        theme={theme}
      />
    </div>
  );
}

function StoryDetailHarness() {
  const [story, setStory] = useState<StoryDetail>(HARNESS_STORY_DETAIL);
  const adapter = useMemo(
    () =>
      createTaigaStoryDetailAdapter({
        apiBaseUrl: '/api/v1/',
        getAuthToken: () => 'mock-access-token',
        defaultClosedTaskStatusId: 2,
        defaultOpenTaskStatusId: 1,
      }),
    []
  );

  return (
    <main className="scroll-contain min-h-0 flex-1 overflow-auto p-4">
      <div className="mx-auto max-w-[1040px]">
        <StoryDetailPanel
          projectId={42}
          usRef={42}
          mode="page"
          story={story}
          metadata={HARNESS_STORY_METADATA}
          adapter={adapter}
          onStoryUpdated={setStory}
        />
      </div>
    </main>
  );
}

function ApiOccHarness() {
  const [log, setLog] = useState<string[]>([]);
  const [conflict, setConflict] = useState<ApiOccConflictError | null>(null);
  const [resolvedResult, setResolvedResult] = useState<string>('none');

  const appendLog = (entry: string) => setLog((prev) => [...prev, entry]);

  const tokenRef = useRef('expired-token');
  const refreshRef = useRef('valid-refresh');

  const client = useMemo(
    () =>
      createApiClient({
        config: { api: '/api/v1/' },
        getAuthToken: () => tokenRef.current,
        getRefreshToken: () => refreshRef.current,
        onTokensRefreshed: (tokens) => {
          tokenRef.current = tokens.auth_token;
          if (tokens.refresh) refreshRef.current = tokens.refresh;
          appendLog(`refreshed:${tokens.auth_token}`);
        },
      }),
    []
  );

  const runConcurrent401 = async () => {
    const results = await Promise.all([
      client.get('projects/42').json<{ id: number; name: string }>(),
      client.get('userstories/1').json<{ id: number; subject: string }>(),
      client.get('userstories/2').json<{ id: number; subject: string }>(),
    ]);
    appendLog(`concurrent401_ok:${results.length}`);
  };

  const runDisjointOcc = async () => {
    let rebased = false;
    const data = await executeWithOccRebase<{
      id: number;
      subject: string;
      blocked_note: string;
      version: number;
    }>({
      resource: 'userstories/501',
      baseSnapshot: { id: 501, subject: 'Original title', blocked_note: '', version: 1 },
      localPatch: { subject: 'Local title edit', version: 1 },
      sendPatch: (patch) =>
        client.patch('userstories/501', { json: patch }).json(),
      fetchLatest: () => client.get('userstories/501').json(),
      onAutoRebase: () => {
        rebased = true;
      },
    });
    appendLog(
      `disjoint_occ_rebased:${String(rebased)}:${String(data.version)}:${String(data.blocked_note)}`
    );
  };

  const runSameFieldOcc = async () => {
    try {
      await executeWithOccRebase<{
        id: number;
        subject: string;
        version: number;
      }>({
        resource: 'userstories/502',
        baseSnapshot: { id: 502, subject: 'Base subject', version: 1 },
        localPatch: { subject: 'Your local subject', version: 1 },
        sendPatch: (patch) =>
          client.patch('userstories/502', { json: patch }).json(),
        fetchLatest: () => client.get('userstories/502').json(),
      });
    } catch (error) {
      if (error instanceof ApiOccConflictError) {
        setConflict(error);
        appendLog(`same_field_occ_conflict:${error.overlappingKeys.join(',')}`);
        return;
      }
      throw error;
    }
  };

  const conflictFields: OccConflictField[] = conflict
    ? conflict.fields.map((field) => ({
        key: field.key,
        label: field.key === 'subject' ? 'Title' : field.key,
        localValue: field.localValue,
        serverValue: field.serverValue,
      }))
    : [];

  return (
    <main className="scroll-contain flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
      <h1 className="m-0 text-[1.125rem] font-semibold">API Protocol & OCC Harness</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void runConcurrent401()} data-testid="btn-401">
          Run 3 concurrent 401 calls
        </Button>
        <Button variant="secondary" onClick={() => void runDisjointOcc()} data-testid="btn-occ-disjoint">
          Run disjoint HTTP 400 OCC
        </Button>
        <Button variant="secondary" onClick={() => void runSameFieldOcc()} data-testid="btn-occ-same">
          Run same-field HTTP 400 OCC
        </Button>
      </div>
      <div className="surface-bordered rounded-[var(--radius-card-sm)] bg-[var(--surface-card)] p-4">
        <h2 className="m-0 mb-2 text-[0.875rem] font-semibold">Event Log</h2>
        <pre className="m-0 font-mono text-[0.75rem]" data-testid="api-occ-log">
          {log.join('\n') || 'idle'}
        </pre>
        <div className="mt-2 text-[0.75rem] text-[var(--text-secondary)]" data-testid="occ-resolved">
          Resolved: {resolvedResult}
        </div>
      </div>
      <OccConflictDialog
        open={conflict !== null}
        onOpenChange={(open) => {
          if (!open) setConflict(null);
        }}
        resourceLabel={conflict?.resource ?? 'userstories/502'}
        localVersion={conflict?.localVersion}
        serverVersion={conflict?.serverVersion}
        conflicts={conflictFields}
        onResolve={(resolved) => setResolvedResult(JSON.stringify(resolved))}
      />
    </main>
  );
}

function RealtimeHarness() {
  const [wsState, setWsState] = useState<string>('IDLE');
  const [dropped, setDropped] = useState<string[]>([]);
  const [deferred, setDeferred] = useState<string[]>([]);
  const [flushed, setFlushed] = useState<string[]>([]);
  const [sessionId, setSessionId] = useState<string>('');
  const [invalidationCount, setInvalidationCount] = useState<number>(0);

  const reconcilerRef = useRef<RealtimeCacheReconciler | null>(null);
  const queryClient = useMemo(() => new QueryClient(), []);

  useEffect(() => {
    queryClient.setQueryData(
      ['projects', 42, 'userstories'],
      [{ id: 101, version: 5, subject: 'Cached story' }]
    );

    const originalInvalidate = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = (...args) => {
      setInvalidationCount((count) => count + 1);
      return originalInvalidate(...args);
    };

    const client = new TaigaEventsClient({
      config: {
        eventsUrl: 'ws://127.0.0.1:4173/events',
        eventsHeartbeatIntervalTime: 250,
        eventsMaxMissedHeartbeats: 3,
        eventsReconnectTryInterval: 500,
      },
      getAuthToken: () => 'mock-ws-token',
      onStateChange: (next) => setWsState(next),
    });

    setSessionId(client.sessionId);

    const reconciler = new RealtimeCacheReconciler({
      queryClient,
      localSessionId: client.sessionId,
      onEventDropped: (reason, event: TaigaChangeEvent) => {
        setDropped((prev) => [...prev, `${reason}:${String(event.pk ?? 'none')}`]);
      },
      onInvalidationDeferred: (keys) => {
        setDeferred((prev) => [...prev, JSON.stringify(keys)]);
      },
      onFlushed: (keys) => {
        setFlushed((prev) => [...prev, JSON.stringify(keys)]);
      },
    });
    reconcilerRef.current = reconciler;

    const unbind = bindRealtimeCacheReconciler(client, reconciler);
    const unsub1 = client.subscribe('changes.project.42.userstories');
    const unsub2 = client.subscribe('changes.project.42.userstories'); // refcount 2 -> no duplicate frame
    client.connect();

    return () => {
      unsub1();
      unsub2();
      unbind();
      client.disconnect();
      queryClient.invalidateQueries = originalInvalidate;
    };
  }, [queryClient]);

  return (
    <main className="scroll-contain flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-6">
      <h1 className="m-0 text-[1.125rem] font-semibold">Realtime taiga-events Harness</h1>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          data-testid="btn-drag-start"
          onClick={() => window.dispatchEvent(new Event('dragstart'))}
        >
          Start drag lock
        </Button>
        <Button
          variant="secondary"
          data-testid="btn-drag-end"
          onClick={() => window.dispatchEvent(new Event('dragend'))}
        >
          End drag lock
        </Button>
      </div>
      <dl
        className="surface-bordered grid grid-cols-1 gap-2 rounded-[var(--radius-card-sm)] bg-[var(--surface-card)] p-4 text-[0.8125rem] tabular-nums"
        data-testid="realtime-telemetry"
      >
        <div>
          <dt className="font-semibold">State</dt>
          <dd data-testid="rt-state">{wsState}</dd>
        </div>
        <div>
          <dt className="font-semibold">Session ID</dt>
          <dd data-testid="rt-session">{sessionId}</dd>
        </div>
        <div>
          <dt className="font-semibold">Dropped</dt>
          <dd data-testid="rt-dropped">{dropped.join(',') || 'none'}</dd>
        </div>
        <div>
          <dt className="font-semibold">Deferred</dt>
          <dd data-testid="rt-deferred">{deferred.join('|') || 'none'}</dd>
        </div>
        <div>
          <dt className="font-semibold">Flushed</dt>
          <dd data-testid="rt-flushed">{flushed.join('|') || 'none'}</dd>
        </div>
        <div>
          <dt className="font-semibold">Invalidations</dt>
          <dd data-testid="rt-invalidations">{invalidationCount}</dd>
        </div>
      </dl>
    </main>
  );
}

function HarnessApp() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view') ?? 'kanban';
  const [theme, setTheme] = useState<ThemeMode>(
    params.get('theme') === 'dark' ? 'dark' : 'light'
  );
  const [density, setDensityState] = useState<DensityMode>(
    params.get('density') === 'comfortable' ? 'comfortable' : 'compact'
  );
  const [dir, setDir] = useState<'ltr' | 'rtl'>(params.get('dir') === 'rtl' ? 'rtl' : 'ltr');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    setDensity(density);
  }, [density]);

  useEffect(() => {
    document.documentElement.dir = dir;
  }, [dir]);

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    switchThemeInstant(next);
  };

  const handleToggleDensity = () => {
    setDensityState((prev) => (prev === 'compact' ? 'comfortable' : 'compact'));
  };

  const handleToggleDir = () => {
    setDir((prev) => (prev === 'ltr' ? 'rtl' : 'ltr'));
  };

  const queryClient = useMemo(() => new QueryClient(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--surface-canvas)] text-[var(--text-primary)]">
        <HarnessToolbar
          title={`E2E Harness · ${view}`}
          theme={theme}
          density={density}
          dir={dir}
          onToggleTheme={handleToggleTheme}
          onToggleDensity={handleToggleDensity}
          onToggleDir={handleToggleDir}
        />
        {view === 'kanban' && <KanbanHarness density={density} dir={dir} />}
        {view === 'backlog' && <BacklogHarness density={density} dir={dir} theme={theme} />}
        {view === 'story-detail' && <StoryDetailHarness />}
        {view === 'api-occ' && <ApiOccHarness />}
        {view === 'realtime' && <RealtimeHarness />}
      </div>
    </QueryClientProvider>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element in E2E harness');
}

createRoot(root).render(
  <StrictMode>
    <HarnessApp />
  </StrictMode>
);
