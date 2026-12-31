import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RuntimeConfigSchema } from '../config/runtimeConfig';
import { AuthProvider } from '../features/auth';
import {
  ActiveStoryTargetProvider,
  AppShell,
  createAppRouter,
  DENSITY_STORAGE_KEY,
  PreferencesProvider,
  SIDEBAR_STORAGE_KEY,
  useActiveStoryTarget,
} from './index';

const baseConfig = RuntimeConfigSchema.parse({
  api: 'https://project.will-will.win/api/v1/',
  eventsUrl: 'wss://project.will-will.win/events',
  defaultLanguage: 'en',
  loginFormType: 'normal',
});

describe('AppShell', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.dataset.density = 'compact';
    document.documentElement.dataset.theme = 'light';
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('toggles sidebar 220px/48px with "[" key and persists to localStorage', () => {
    render(
      <PreferencesProvider>
        <AppShell
          locale="en"
          projectSlug="demo"
          projectName="Demo Project"
          activeView="kanban"
          legacyUrl="https://project.will-will.win/project/demo/kanban"
        >
          <div>Board stage</div>
        </AppShell>
      </PreferencesProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(nav).toHaveAttribute('data-collapsed', 'false');

    fireEvent.keyDown(window, { key: '[' });
    expect(nav).toHaveAttribute('data-collapsed', 'true');
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('true');

    fireEvent.keyDown(window, { key: '[' });
    expect(nav).toHaveAttribute('data-collapsed', 'false');
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('false');
  });

  it('silently bypasses "[" key inside input, textarea, and .cm-editor', () => {
    render(
      <PreferencesProvider>
        <AppShell
          locale="en"
          projectSlug="demo"
          projectName="Demo Project"
          activeView="kanban"
          legacyUrl="https://project.will-will.win/project/demo/kanban"
        >
          <input aria-label="Search input" />
          <textarea aria-label="Notes area" />
          <div className="cm-editor">
            <div data-testid="cm-content">Editor</div>
          </div>
        </AppShell>
      </PreferencesProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(nav).toHaveAttribute('data-collapsed', 'false');

    fireEvent.keyDown(screen.getByLabelText('Search input'), { key: '[' });
    expect(nav).toHaveAttribute('data-collapsed', 'false');

    fireEvent.keyDown(screen.getByLabelText('Notes area'), { key: '[' });
    expect(nav).toHaveAttribute('data-collapsed', 'false');

    fireEvent.keyDown(screen.getByTestId('cm-content'), { key: '[' });
    expect(nav).toHaveAttribute('data-collapsed', 'false');
  });

  it('switches dual density Compact (32px) <-> Comfortable (40px) and renders Legacy escape door', () => {
    const onNavigateView = vi.fn();
    render(
      <PreferencesProvider>
        <AppShell
          locale="en"
          projectSlug="demo"
          projectName="Demo Project"
          activeView="kanban"
          legacyUrl="https://project.will-will.win/project/demo/kanban"
          filterSlot={<div data-testid="filter-slot">Filter pill</div>}
          onNavigateView={onNavigateView}
        >
          <div>Main</div>
        </AppShell>
      </PreferencesProvider>
    );

    expect(screen.getByTestId('filter-slot')).toBeInTheDocument();
    const viewSwitcher = screen.getByRole('navigation', { name: 'View switcher' });
    expect(within(viewSwitcher).getByRole('button', { name: 'Kanban' })).toHaveAttribute(
      'aria-current',
      'page'
    );

    const densityBtn = screen.getByRole('button', { name: 'Toggle row density' });
    expect(densityBtn).toHaveTextContent('Compact (32px)');
    expect(document.documentElement.dataset.density).toBe('compact');

    fireEvent.click(densityBtn);
    expect(densityBtn).toHaveTextContent('Comfortable (40px)');
    expect(document.documentElement.dataset.density).toBe('comfortable');
    expect(window.localStorage.getItem(DENSITY_STORAGE_KEY)).toBe('comfortable');

    const legacyLink = screen.getByRole('link', { name: /Open in Legacy Taiga/i });
    expect(legacyLink).toHaveAttribute('href', 'https://project.will-will.win/project/demo/kanban');
    expect(legacyLink).toHaveAttribute('target', '_blank');

    fireEvent.click(within(viewSwitcher).getByRole('button', { name: 'Backlog' }));
    expect(onNavigateView).toHaveBeenCalledWith('backlog');
  });

  it('toggles light/dark theme immediately', () => {
    render(
      <PreferencesProvider>
        <AppShell
          locale="en"
          projectSlug="demo"
          activeView="kanban"
          legacyUrl="https://project.will-will.win/project/demo/kanban"
        >
          <div>Main</div>
        </AppShell>
      </PreferencesProvider>
    );

    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('resolves ActiveStoryTargetContext with hover > cursor priority and tracks anchor element', () => {
    function Probe() {
      const { target, anchorEl, setCursorStory, setHoveredStory, clearHoveredStory } =
        useActiveStoryTarget();
      return (
        <div>
          <span data-testid="active-ref">{target ? `${target.source}:${target.ref}` : 'none'}</span>
          <span data-testid="active-anchor">{anchorEl?.id ?? 'none'}</span>
          <button
            type="button"
            id="card-10"
            onClick={(e) => setCursorStory(10, e.currentTarget)}
          >
            Cursor 10
          </button>
          <button
            type="button"
            id="card-20"
            onClick={(e) => setHoveredStory(20, e.currentTarget)}
          >
            Hover 20
          </button>
          <button type="button" onClick={() => clearHoveredStory(20)}>
            Clear hover
          </button>
        </div>
      );
    }

    render(
      <ActiveStoryTargetProvider>
        <Probe />
      </ActiveStoryTargetProvider>
    );

    expect(screen.getByTestId('active-ref')).toHaveTextContent('none');

    fireEvent.click(screen.getByText('Cursor 10'));
    expect(screen.getByTestId('active-ref')).toHaveTextContent('cursor:10');
    expect(screen.getByTestId('active-anchor')).toHaveTextContent('card-10');

    fireEvent.click(screen.getByText('Hover 20'));
    expect(screen.getByTestId('active-ref')).toHaveTextContent('hover:20');
    expect(screen.getByTestId('active-anchor')).toHaveTextContent('card-20');

    fireEvent.click(screen.getByText('Clear hover'));
    expect(screen.getByTestId('active-ref')).toHaveTextContent('cursor:10');
    expect(screen.getByTestId('active-anchor')).toHaveTextContent('card-10');
  });

  it('renders Legacy redirect card on deferred routes (/admin/*, /wiki/*, /issues/*)', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const history = createMemoryHistory({
      initialEntries: ['/project/demo/admin/members'],
    });
    const router = createAppRouter({ config: baseConfig, history });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider apiBaseUrl={baseConfig.api} initialSession={null}>
          <PreferencesProvider>
            <ActiveStoryTargetProvider>
              <RouterProvider router={router} />
            </ActiveStoryTargetProvider>
          </PreferencesProvider>
        </AuthProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Available in Legacy Taiga')).toBeInTheDocument();
    });
    expect(screen.getByText('/project/demo/admin/members')).toBeInTheDocument();
  });
});
