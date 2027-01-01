import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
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
  isHydratingUser: boolean;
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
  const eventsClientRef = useRef<TaigaEventsClient | null>(null);
  const prevAuthenticatedRef = useRef<boolean>(isAuthenticated);
  const prevUserIdRef = useRef<number | null>(session?.user?.id ?? null);
  const [userHydrationSettledForToken, setUserHydrationSettledForToken] = useState<string | null>(
    null
  );

  // Multi-user session hygiene: wipe cached private queries on logout or user identity change
  useEffect(() => {
    const wasAuth = prevAuthenticatedRef.current;
    const prevUserId = prevUserIdRef.current;
    const nextUserId = session?.user?.id ?? null;

    const loggedOut = wasAuth && !isAuthenticated;
    const switchedUser =
      prevUserId !== null && nextUserId !== null && prevUserId !== nextUserId;

    if (loggedOut || switchedUser) {
      void queryClient.cancelQueries();
      queryClient.clear();
    }

    prevAuthenticatedRef.current = isAuthenticated;
    prevUserIdRef.current = nextUserId;
  }, [isAuthenticated, queryClient, session?.user?.id]);

  const apiClient = useMemo(
    () =>
      createApiClient({
        config,
        sessionId,
        getAuthToken: getLatestAuthToken,
        getRefreshToken: getLatestRefreshToken,
        onTokensRefreshed: (tokens) => {
          updateTokens(tokens);
          eventsClientRef.current?.refreshAuth();
        },
        onAuthExpired: () => {
          void queryClient.cancelQueries();
          queryClient.clear();
          logout();
        },
      }),
    [config, sessionId, getLatestAuthToken, getLatestRefreshToken, updateTokens, queryClient, logout]
  );

  const activeToken = session?.authToken ?? null;
  const needsUserHydration = Boolean(isAuthenticated && activeToken && !session?.user);
  const isHydratingUser =
    needsUserHydration && userHydrationSettledForToken !== activeToken;

  // Hydrate /users/me when upgrading a same-origin token session that lacked cached user metadata
  useEffect(() => {
    if (!isAuthenticated || !activeToken || session?.user) {
      return undefined;
    }
    let cancelled = false;
    void apiClient
      .get('users/me')
      .json<unknown>()
      .then((raw) => {
        if (cancelled) return;
        const parsed = UserSchema.safeParse(raw);
        if (parsed.success) {
          const u = parsed.data;
          updateUser({
            id: u.id,
            username: u.username,
            fullName: u.full_name_display ?? u.full_name ?? u.username,
            email: u.email,
            photo: u.photo ?? null,
            lang: u.lang,
          });
        }
      })
      .catch(() => {
        // Non-fatal: mark hydration settled so workspace queries proceed with fallback.
      })
      .finally(() => {
        if (!cancelled) {
          setUserHydrationSettledForToken(activeToken);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeToken, apiClient, isAuthenticated, session?.user, updateUser]);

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
    eventsClientRef.current = eventsClient;
  }, [eventsClient]);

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
      isHydratingUser,
    }),
    [apiClient, eventsClient, sessionId, isHydratingUser]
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

export function useIsHydratingWorkspaceUser(): boolean {
  return useContext(WorkspaceRuntimeContext)?.isHydratingUser ?? false;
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
