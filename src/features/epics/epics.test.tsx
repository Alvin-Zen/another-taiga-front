import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RUNTIME_CONFIG, I18nProvider } from '../../i18n';
import {
  buildRelatedUserStoriesPath,
  computeEpicProgress,
  computeThreeWayOccDiff,
  createEpicsHttpClient,
  EpicsWorkspace,
  type Epic,
  type EpicOccConflictError,
  type EpicsDataAdapter,
  type EpicsProject,
} from './index';

const PROJECT: EpicsProject = {
  id: 3,
  slug: 'core-platform',
  name: 'Core Platform',
  epicStatuses: [
    { id: 1, name: 'New', color: 'oklch(0.6 0.12 250)', isClosed: false, order: 1 },
    { id: 2, name: 'In progress', color: 'oklch(0.65 0.16 70)', isClosed: false, order: 2 },
    { id: 3, name: 'Done', color: 'oklch(0.58 0.14 155)', isClosed: true, order: 3 },
  ],
  members: [
    { id: 10, fullName: 'Lin Wei', username: 'linwei' },
    { id: 11, fullName: 'Nadia Haddad', username: 'nadia' },
  ],
  availableStories: [
    {
      id: 101,
      ref: 12,
      subject: 'Runtime config validation',
      status: 3,
      statusName: 'Done',
      statusColor: 'oklch(0.58 0.14 155)',
      isClosed: true,
    },
    {
      id: 102,
      ref: 13,
      subject: 'Virtual swimlane keyboard moves',
      status: 2,
      statusName: 'In progress',
      statusColor: 'oklch(0.65 0.16 70)',
      isClosed: false,
    },
    {
      id: 103,
      ref: 14,
      subject: 'Lossless Markdown attachments',
      status: 1,
      statusName: 'New',
      statusColor: 'oklch(0.6 0.12 250)',
      isClosed: false,
    },
    {
      id: 104,
      ref: 15,
      subject: 'RTL mirror stress verification across dialogs',
      status: 1,
      statusName: 'New',
      statusColor: 'oklch(0.6 0.12 250)',
      isClosed: false,
    },
  ],
};

const INITIAL_EPICS: Epic[] = [
  {
    id: 1,
    ref: 7,
    subject: 'Unified High-Density Agile Workspace Without Any Artificial Twenty Character Truncation',
    description: 'Full flexible title check.',
    color: 'oklch(0.55 0.18 255)',
    status: 2,
    assignedTo: 10,
    project: 3,
    version: 3,
    relatedStoryIds: [101, 102, 103],
  },
  {
    id: 2,
    ref: 8,
    subject: 'Internationalization & RTL',
    description: 'Arabic, Persian, Hebrew mirroring.',
    color: 'oklch(0.56 0.14 155)',
    status: 1,
    assignedTo: null,
    project: 3,
    version: 1,
    relatedStoryIds: [],
  },
];

describe('computeEpicProgress', () => {
  it('returns zeroed summary when no stories are linked', () => {
    expect(computeEpicProgress([])).toEqual({
      total: 0,
      closed: 0,
      open: 0,
      blocked: 0,
      percent: 0,
      segments: [],
    });
  });

  it('groups closed stories first and computes exact completion percentages', () => {
    const progress = computeEpicProgress(PROJECT.availableStories.slice(0, 3));
    expect(progress.total).toBe(3);
    expect(progress.closed).toBe(1);
    expect(progress.open).toBe(2);
    expect(progress.percent).toBe(33);
    expect(progress.segments[0].isClosed).toBe(true);
    expect(progress.segments.reduce((acc, seg) => acc + seg.count, 0)).toBe(3);
  });
});

describe('computeThreeWayOccDiff', () => {
  const base = INITIAL_EPICS[0];

  it('auto-rebases disjoint edits onto the latest server version', () => {
    const latest: Epic = { ...base, description: 'Updated remotely', version: 4 };
    const diff = computeThreeWayOccDiff(base, { status: 3 }, latest);
    expect(diff.disjoint).toBe(true);
    expect(diff.overlappingKeys).toEqual([]);
    expect(diff.rebasedPatch).toEqual({ status: 3 });
  });

  it('detects overlapping field conflicts', () => {
    const latest: Epic = { ...base, subject: 'Remote title', version: 4 };
    const diff = computeThreeWayOccDiff(base, { subject: 'Local title' }, latest);
    expect(diff.disjoint).toBe(false);
    expect(diff.overlappingKeys).toEqual(['subject']);
  });
});

describe('buildRelatedUserStoriesPath & http client', () => {
  it('uses public Taiga 6 related_userstories endpoints', async () => {
    expect(buildRelatedUserStoriesPath(1)).toBe('/api/v1/epics/1/related_userstories');
    expect(buildRelatedUserStoriesPath(1, 104)).toBe('/api/v1/epics/1/related_userstories/104');

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 9, epic: 1, user_story: 104 }), { status: 201 });
      }
      return new Response(null, { status: 204 });
    });

    const client = createEpicsHttpClient({
      baseApiUrl: 'https://project.will-will.win/api/v1/',
      fetchImpl: fetchMock,
    });

    await client.linkUserStory(1, 104);
    await client.unlinkUserStory(1, 104);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://project.will-will.win/api/v1/epics/1/related_userstories',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ epic: 1, user_story: 104 }),
      })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://project.will-will.win/api/v1/epics/1/related_userstories/104',
      expect.objectContaining({ method: 'DELETE' })
    );
  });
});

describe('EpicsWorkspace', () => {
  afterEach(() => {
    cleanup();
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  it('renders full flexible titles without 20-char truncation and supports density toggle', () => {
    render(
      <I18nProvider initialLanguage="en">
        <EpicsWorkspace project={PROJECT} initialEpics={INITIAL_EPICS} />
      </I18nProvider>
    );

    const titleEl = screen.getByTestId('epic-title-7');
    expect(titleEl.textContent).toBe(INITIAL_EPICS[0].subject);
    expect(titleEl.textContent!.length).toBeGreaterThan(20);

    const root = screen.getByRole('region', { name: 'Epics' });
    expect(root).toHaveAttribute('data-density', 'compact');

    fireEvent.click(screen.getByRole('button', { name: 'Comfortable' }));
    expect(root).toHaveAttribute('data-density', 'comfortable');

    expect(screen.getAllByTestId('epic-progress-count')[0]).toHaveTextContent('1/3');
  });

  it('expands related stories on Space, notifies Peek Dock, and links/unlinks stories', async () => {
    const onPeekChange = vi.fn();
    const linkUserStory = vi.fn().mockResolvedValue(undefined);
    const unlinkUserStory = vi.fn().mockResolvedValue(undefined);
    const adapter: EpicsDataAdapter = { onPeekChange, linkUserStory, unlinkUserStory };

    render(
      <I18nProvider initialLanguage="en">
        <EpicsWorkspace project={PROJECT} initialEpics={INITIAL_EPICS} adapter={adapter} />
      </I18nProvider>
    );

    fireEvent.keyDown(window, { key: ' ' });
    expect(onPeekChange).toHaveBeenCalledWith('epic-7');

    const panel = screen.getByTestId('epic-related-panel-1');
    expect(within(panel).getByText('Runtime config validation')).toBeInTheDocument();

    // Link story #15
    fireEvent.change(within(panel).getByLabelText('Link story'), { target: { value: '104' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Link story' }));

    await waitFor(() => {
      expect(linkUserStory).toHaveBeenCalledWith(1, 104);
    });
    expect(screen.getAllByTestId('epic-progress-count')[0]).toHaveTextContent('1/4');

    // Unlink story #12 (closed)
    fireEvent.click(within(panel).getByRole('button', { name: 'Unlink story #12' }));
    await waitFor(() => {
      expect(unlinkUserStory).toHaveBeenCalledWith(1, 101);
    });
    expect(screen.getAllByTestId('epic-progress-count')[0]).toHaveTextContent('0/3');
  });

  it('silently bypasses single-key shortcuts while typing inside search input', () => {
    const onPeekChange = vi.fn();
    render(
      <I18nProvider initialLanguage="en">
        <EpicsWorkspace
          project={PROJECT}
          initialEpics={INITIAL_EPICS}
          adapter={{ onPeekChange }}
        />
      </I18nProvider>
    );

    const search = screen.getByLabelText('Filter epics');
    search.focus();
    fireEvent.keyDown(search, { key: ' ' });
    fireEvent.keyDown(search, { key: 's' });
    fireEvent.keyDown(search, { key: 'c' });

    expect(onPeekChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('handles 3-way OCC conflicts via OccConflictDialog when editing an epic', async () => {
    const latestServer: Epic = {
      ...INITIAL_EPICS[0],
      subject: 'Server renamed epic title',
      version: 4,
    };

    const patchEpic = vi
      .fn<NonNullable<EpicsDataAdapter['patchEpic']>>()
      .mockImplementationOnce(async (epicId, localPatch, expectedVersion, baseSnapshot) => {
        const conflict: EpicOccConflictError = {
          kind: 'OCC_CONFLICT',
          epicId,
          localVersion: expectedVersion,
          serverVersion: latestServer.version,
          baseSnapshot,
          localPatch,
          latestServer,
          overlappingKeys: ['subject'],
        };
        throw conflict;
      })
      .mockImplementationOnce(async (_epicId, patch, expectedVersion) => ({
        ...latestServer,
        ...patch,
        version: expectedVersion + 1,
      }));

    render(
      <I18nProvider initialLanguage="en">
        <EpicsWorkspace
          project={PROJECT}
          initialEpics={INITIAL_EPICS}
          adapter={{ patchEpic }}
        />
      </I18nProvider>
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: `Edit #7 ${INITIAL_EPICS[0].subject}`,
      })
    );

    const subjectInput = screen.getByLabelText('Title');
    fireEvent.change(subjectInput, { target: { value: 'Local renamed epic title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.getByText('Resolve version conflict')).toBeInTheDocument();
    });
    expect(screen.getByText('Server renamed epic title')).toBeInTheDocument();
    expect(screen.getByText('Local renamed epic title')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Apply resolution' }));

    await waitFor(() => {
      expect(screen.getByTestId('epic-title-7')).toHaveTextContent('Local renamed epic title');
    });
  });

  it('supports zh-Hans rendering and mirrors directional chevron in dir="rtl"', () => {
    render(
      <I18nProvider config={DEFAULT_RUNTIME_CONFIG} initialLanguage="zh-Hans">
        <EpicsWorkspace project={PROJECT} initialEpics={INITIAL_EPICS} />
      </I18nProvider>
    );

    expect(screen.getByRole('heading', { name: '史诗' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新建史诗' })).toBeInTheDocument();
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');

    render(
      <I18nProvider config={DEFAULT_RUNTIME_CONFIG} initialLanguage="ar">
        <EpicsWorkspace project={PROJECT} initialEpics={INITIAL_EPICS} />
      </I18nProvider>
    );

    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(document.documentElement.getAttribute('lang')).toBe('ar');

    const expandBtns = screen.getAllByRole('button', { name: /Expand related stories for #7/i });
    const chevronSvg = expandBtns[0].querySelector('svg');
    expect(chevronSvg?.getAttribute('class')).toContain('rtl:-scale-x-100');
  });
});
