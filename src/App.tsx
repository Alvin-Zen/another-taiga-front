import { useMemo } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, type RouterHistory } from '@tanstack/react-router';
import {
  ActiveStoryTargetProvider,
  createAppRouter,
  PreferencesProvider,
} from './app';
import type { RuntimeConfig } from './config/runtimeConfig';
import { AuthProvider } from './features/auth';
import { WorkspaceRuntimeProvider } from './features/workspace';
import './styles/base.css';

export interface AppProps {
  config: RuntimeConfig;
  history?: RouterHistory;
}

/**
 * Root application shell mounted only after `/conf.json` passes Zod validation.
 */
export function App({ config, history }: AppProps) {
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
    []
  );

  const router = useMemo(() => createAppRouter({ config, history }), [config, history]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider apiBaseUrl={config.api}>
        <WorkspaceRuntimeProvider config={config}>
          <PreferencesProvider>
            <ActiveStoryTargetProvider>
              <RouterProvider router={router} />
            </ActiveStoryTargetProvider>
          </PreferencesProvider>
        </WorkspaceRuntimeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
