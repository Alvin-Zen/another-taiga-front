import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RUNTIME_CONFIG, I18nProvider } from '../../i18n';
import {
  buildRelatedUserStoriesPath,
  computeEpicProgress,
  computeThreeWayOccDiff,
  createEpicsHttpClient,
  EpicsWorkspace,
  isEpicOccConflictError,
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

  it('preserves relatedStoryIds on patchEpic 200 and throws structured OCC_CONFLICT on HTTP 400 version error', async () => {
    const baseSnapshot = INITIAL_EPICS[0];

    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: baseSnapshot.id,
          ref: baseSnapshot.ref,
          subject: 'Updated title',
          description: baseSnapshot.description,
          color: baseSnapshot.color,
          status: baseSnapshot.status,
          assigned_to: baseSnapshot.assignedTo,
          project: baseSnapshot.project,
          version: 4,
          is_blocked: false,
        }),
        { status: 200 }
      )
    );

    const okClient = createEpicsHttpClient({
      baseApiUrl: 'https://project.will-will.win/api/v1/',
      fetchImpl: okFetch,
    });

    const updated = await okClient.patchEpic(
      baseSnapshot.id,
      { subject: 'Updated title' },
      baseSnapshot.version,
      baseSnapshot
    );
    expect(updated.version).toBe(4);
    expect(updated.relatedStoryIds).toEqual(baseSnapshot.relatedStoryIds);

    const conflictFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: ['Version does not match'] }), { status: 400 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: baseSnapshot.id,
            ref: baseSnapshot.ref,
            subject: 'Remote conflicting title',
            description: baseSnapshot.description,
            color: baseSnapshot.color,
            status: baseSnapshot.status,
            assigned_to: baseSnapshot.assignedTo,
            project: baseSnapshot.project,
            version: 5,
            is_blocked: false,
          }),
          { status: 200 }
        )
      );

    const conflictClient = createEpicsHttpClient({
      baseApiUrl: 'https://project.will-will.win/api/v1/',
      fetchImpl: conflictFetch,
    });

    let caught: unknown;
    try {
      await conflictClient.patchEpic(
        baseSnapshot.id,
        { subject: 'Local conflicting title' },
        baseSnapshot.version,
        baseSnapshot
      );
    } catch (error) {
      caught = error;
    }

    expect(isEpicOccConflictError(caught)).toBe(true);
    const occError = caught as EpicOccConflictError;
    expect(occError.localVersion).toBe(3);
    expect(occError.serverVersion).toBe(5);
    expect(occError.overlappingKeys).toEqual(['subject']);
    expect(occError.latestServer.subject).toBe('Remote conflicting title');
    expect(occError.latestServer.relatedStoryIds).toEqual(baseSnapshot.relatedStoryIds);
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

  it('respects native button Space activation, isComposing, defaultPrevented, and overlay bypass', () => {
    const onPeekChange = vi.fn();
    render(
      <I18nProvider initialLanguage="en">
        <EpicsWorkspace
          project={PROJECT}
          initialEpics={INITIAL_EPICS}
          adapter={{ onPeekChange }}
        />
        <div role="dialog" aria-label="External dialog">
          <button type="button">Dialog action</button>
        </div>
        <div role="listbox" aria-label="External listbox">
          <button type="button" role="option" aria-selected="false">
            Listbox option
          </button>
        </div>
      </I18nProvider>
    );

    const comfortableBtn = screen.getByRole('button', { name: 'Comfortable' });
    comfortableBtn.focus();
    const spaceOnButton = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    comfortableBtn.dispatchEvent(spaceOnButton);
    expect(spaceOnButton.defaultPrevented).toBe(false);
    expect(onPeekChange).not.toHaveBeenCalled();

    const composingEvt = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    window.dispatchEvent(composingEvt);
    expect(composingEvt.defaultPrevented).toBe(false);
    expect(onPeekChange).not.toHaveBeenCalled();

    const preventedEsc = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    preventedEsc.preventDefault();
    window.dispatchEvent(preventedEsc);
    expect(onPeekChange).not.toHaveBeenCalled();

    const dialogBtn = screen.getByRole('button', { name: 'Dialog action' });
    fireEvent.keyDown(dialogBtn, { key: ' ' });
    fireEvent.keyDown(dialogBtn, { key: 'c' });
    fireEvent.keyDown(dialogBtn, { key: 's' });
    expect(onPeekChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Create epic' })).not.toBeInTheDocument();

    const optionBtn = screen.getByRole('option', { name: 'Listbox option' });
    fireEvent.keyDown(optionBtn, { key: 'j' });
    fireEvent.keyDown(optionBtn, { key: ' ' });
    fireEvent.keyDown(optionBtn, { key: 'Escape' });
    expect(onPeekChange).not.toHaveBeenCalled();
  });

  it('opens peek directly when clicking epic title even when row is collapsed', () => {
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

    const titleBtn = screen.getByRole('button', {
      name: `Open peek panel for #7 ${INITIAL_EPICS[0].subject}`,
    });
    fireEvent.click(titleBtn);
    expect(onPeekChange).toHaveBeenCalledTimes(1);
    expect(onPeekChange).toHaveBeenLastCalledWith('epic-7');
    expect(screen.queryByTestId('epic-related-panel-1')).not.toBeInTheDocument();
  });

  it('keeps setExpandedIds pure under StrictMode and avoids contradictory onPeekChange on title click', () => {
    const onPeekChange = vi.fn();
    render(
      <StrictMode>
        <I18nProvider initialLanguage="en">
          <EpicsWorkspace
            project={PROJECT}
            initialEpics={INITIAL_EPICS}
            adapter={{ onPeekChange }}
          />
        </I18nProvider>
      </StrictMode>
    );

    fireEvent.keyDown(window, { key: ' ' });
    expect(onPeekChange).toHaveBeenCalledTimes(1);
    expect(onPeekChange).toHaveBeenLastCalledWith('epic-7');

    onPeekChange.mockClear();
    const titleBtn = screen.getByRole('button', {
      name: `Open peek panel for #7 ${INITIAL_EPICS[0].subject}`,
    });
    fireEvent.click(titleBtn);
    expect(onPeekChange).toHaveBeenCalledTimes(1);
    expect(onPeekChange).toHaveBeenLastCalledWith('epic-7');
  });

  it('exposes valid ARIA table/rowgroup/cell and picker listbox structure', async () => {
    render(
      <I18nProvider initialLanguage="en">
        <EpicsWorkspace project={PROJECT} initialEpics={INITIAL_EPICS} />
      </I18nProvider>
    );

    const table = screen.getByRole('table', { name: 'Epics' });
    const rowgroups = within(table).getAllByRole('rowgroup');
    expect(rowgroups.length).toBeGreaterThanOrEqual(2);

    const firstDataRow = within(rowgroups[1]).getByRole('row');
    expect(firstDataRow).not.toHaveAttribute('aria-expanded');
    expect(within(firstDataRow).getAllByRole('cell')).toHaveLength(3);

    // Expand related panel and verify it stays a valid row/cell inside rowgroup
    fireEvent.keyDown(window, { key: ' ' });
    expect(within(rowgroups[1]).getAllByRole('row')).toHaveLength(2);
    const panel = screen.getByTestId('epic-related-panel-1');
    expect(panel).toHaveAttribute('role', 'cell');

    // Open status picker and verify listbox only contains option children
    fireEvent.click(
      screen.getByRole('button', {
        name: `Change status for #7 ${INITIAL_EPICS[0].subject}`,
      })
    );
    const listbox = await screen.findByRole('listbox', { name: 'Set status' });
    expect(listbox.querySelector('input')).toBeNull();
    for (const child of Array.from(listbox.children)) {
      expect(child.getAttribute('role')).toBe('option');
    }
  });

  it('defensively preserves relatedStoryIds when patchEpic returns empty relatedStoryIds', async () => {
    const patchEpic = vi
      .fn<NonNullable<EpicsDataAdapter['patchEpic']>>()
      .mockImplementation(async (_epicId, patch, expectedVersion, baseSnapshot) => ({
        ...baseSnapshot,
        ...patch,
        version: expectedVersion + 1,
        relatedStoryIds: [],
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

    expect(screen.getAllByTestId('epic-progress-count')[0]).toHaveTextContent('1/3');

    fireEvent.click(
      screen.getByRole('button', {
        name: `Edit #7 ${INITIAL_EPICS[0].subject}`,
      })
    );
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Renamed epic' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(screen.getByTestId('epic-title-7')).toHaveTextContent('Renamed epic');
    });
    expect(screen.getAllByTestId('epic-progress-count')[0]).toHaveTextContent('1/3');
  });
});
