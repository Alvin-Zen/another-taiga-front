import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { KyInstance } from 'ky';
import { createApiClient, UserSchema } from '../../api';
import type { RuntimeConfig } from '../../config/runtimeConfig';
import { useAuth } from '../auth';
import {
  bindRealtimeCacheReconciler,
  getOrCreateSessionId,
  RealtimeCacheReconciler,
  TaigaEventsClient,
  type TaigaChangeEvent,
} from '../../realtime';

export interface WorkspaceRuntimeContextValue {
  apiClient: KyInstance;
  eventsClient: TaigaEventsClient | null;
  sessionId: string;
}

const WorkspaceRuntimeContext = createContext<WorkspaceRuntimeContextValue | null>(null);

function resolveWorkspaceRealtimeKeys(event: TaigaChangeEvent): QueryKey[] {
  const pid = event.projectId;
  if (pid === null || event.entity === null) {
    return [];
  }

  switch (event.entity) {
    case 'userstories':
      return [
        ['workspace', 'userstories', pid],
        ['workspace', 'story-detail', pid],
        ['userstories', 'filters_data'],
      ];
    case 'tasks':
      return [['workspace', 'story-detail', pid]];
    case 'epics':
      return [
        ['workspace', 'epics', pid],
        ['workspace', 'userstories', pid],
        ['userstories', 'filters_data'],
      ];
    case 'milestones':
      return [
        ['workspace', 'milestones', pid],
        ['projects', 'by-slug'],
        ['userstories', 'filters_data'],
      ];
    default:
      return [];
  }
}

export interface WorkspaceRuntimeProviderProps {
  config: RuntimeConfig;
  children: ReactNode;
}

export function WorkspaceRuntimeProvider({
  config,
  children,
}: WorkspaceRuntimeProviderProps) {
  const queryClient = useQueryClient();
  const {
    session,
    isAuthenticated,
    logout,
    updateTokens,
    updateUser,
    getLatestAuthToken,
    getLatestRefreshToken,
  } = useAuth();

  const sessionId = useMemo(() => getOrCreateSessionId(), []);

  const apiClient = useMemo(
    () =>
      createApiClient({
        config,
        sessionId,
        getAuthToken: getLatestAuthToken,
        getRefreshToken: getLatestRefreshToken,
        onTokensRefreshed: (tokens) => {
          updateTokens(tokens);
        },
        onAuthExpired: () => {
          logout();
        },
      }),
    [config, sessionId, getLatestAuthToken, getLatestRefreshToken, updateTokens, logout]
  );

  // Hydrate /users/me when upgrading a same-origin token session that lacked cached user metadata
  useEffect(() => {
    if (!isAuthenticated || session?.user) {
      return undefined;
    }
    let cancelled = false;
    void apiClient
      .get('users/me')
      .json<unknown>()
      .then((raw) => {
        if (cancelled) return;
        const parsed = UserSchema.safeParse(raw);
        if (!parsed.success) return;
        const u = parsed.data;
        updateUser({
          id: u.id,
          username: u.username,
          fullName: u.full_name_display ?? u.full_name ?? u.username,
          email: u.email,
          photo: u.photo ?? null,
          lang: u.lang,
        });
      })
      .catch(() => {
        // Non-fatal: individual queries will handle 401/refresh lifecycle.
      });
    return () => {
      cancelled = true;
    };
  }, [apiClient, isAuthenticated, session?.user, updateUser]);

  const eventsClient = useMemo(() => {
    if (!config.eventsUrl || !config.eventsUrl.trim()) {
      return null;
    }
    return new TaigaEventsClient({
      config,
      sessionId,
      getAuthToken: getLatestAuthToken,
    });
  }, [config, sessionId, getLatestAuthToken]);

  useEffect(() => {
    if (!eventsClient) {
      return undefined;
    }
    if (!isAuthenticated) {
      eventsClient.disconnect(1000, 'logged_out');
      return undefined;
    }

    const reconciler = new RealtimeCacheReconciler({
      queryClient,
      localSessionId: sessionId,
      resolveQueryKeys: resolveWorkspaceRealtimeKeys,
    });
    const unbind = bindRealtimeCacheReconciler(eventsClient, reconciler);
    eventsClient.connect();

    return () => {
      unbind();
      eventsClient.disconnect(1000, 'runtime_cleanup');
    };
  }, [eventsClient, isAuthenticated, queryClient, sessionId]);

  const value = useMemo<WorkspaceRuntimeContextValue>(
    () => ({
      apiClient,
      eventsClient,
      sessionId,
    }),
    [apiClient, eventsClient, sessionId]
  );

  return (
    <WorkspaceRuntimeContext.Provider value={value}>
      {children}
    </WorkspaceRuntimeContext.Provider>
  );
}

export function useWorkspaceApiClient(): KyInstance | undefined {
  return useContext(WorkspaceRuntimeContext)?.apiClient;
}

export function useRequiredWorkspaceApiClient(): KyInstance {
  const ctx = useContext(WorkspaceRuntimeContext);
  if (!ctx) {
    throw new Error('useRequiredWorkspaceApiClient must be used inside <WorkspaceRuntimeProvider>');
  }
  return ctx.apiClient;
}

export function useProjectRealtimeSubscription(projectId?: number | null): void {
  const eventsClient = useContext(WorkspaceRuntimeContext)?.eventsClient ?? null;
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!eventsClient || !isAuthenticated || typeof projectId !== 'number' || !Number.isFinite(projectId)) {
      return undefined;
    }
    eventsClient.connect();
    const unsubscribe = eventsClient.subscribeProject(projectId);
    return () => {
      unsubscribe();
    };
  }, [eventsClient, isAuthenticated, projectId]);
}
