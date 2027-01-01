import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  InlineFilterBar,
  UserStoryFiltersDataSchema,
  filterStoriesBySearch,
  parseWorkspaceSearch,
  type UserStoryFiltersData,
} from './index';

const MOCK_FILTERS_DATA: UserStoryFiltersData = {
  statuses: [
    { id: 1, name: 'New', color: '#70728f', count: 4 },
    { id: 2, name: 'In progress', color: '#e47c40', count: 3 },
  ],
  assigned_to: [
    { id: null, full_name: 'Unassigned', count: 2 },
    { id: 7, full_name: 'Alice Chen', count: 5 },
  ],
  epics: [
    { id: 12, name: 'Auth Revamp', color: '#5c6bc0', count: 3 },
  ],
  swimlanes: [
    { id: 3, name: 'Platform', count: 6 },
  ],
  milestones: [
    { id: 9, name: 'Sprint 4', count: 5 },
  ],
};

describe('filters_data schema & URL cold-reload parsing', () => {
  it('parses Taiga 6 filters_data payload and tolerates missing optional fields', () => {
    const parsed = UserStoryFiltersDataSchema.parse({
      statuses: [{ id: 1, name: 'New', count: 4 }],
    });
    expect(parsed.statuses).toHaveLength(1);
    expect(parsed.assigned_to).toEqual([]);
    expect(parsed.epics).toEqual([]);
    expect(parsed.swimlanes).toEqual([]);
    expect(parsed.milestones).toEqual([]);
  });

  it('tolerates null text fields and epic subject fallback from real Taiga 6 payloads', () => {
    const parsed = UserStoryFiltersDataSchema.parse({
      assigned_to: [{ id: null, full_name: null, count: 3 }],
      epics: [
        { id: 12, ref: 5, name: null, subject: 'Realtime WS', count: 2 },
        { id: null, ref: null, name: null, subject: null, count: 1 },
      ],
      swimlanes: [{ id: null, name: null, count: 4 }],
      milestones: [{ id: null, name: null, count: 2 }],
    });
    expect(parsed.assigned_to[0]?.full_name).toBe('Unassigned');
    expect(parsed.epics[0]?.name).toBe('Realtime WS');
    expect(parsed.epics[1]?.name).toBe('No epic');
    expect(parsed.swimlanes[0]?.name).toBe('Default');
    expect(parsed.milestones[0]?.name).toBe('No sprint');
  });

  it('recovers gracefully from malformed URL query parameters', () => {
    const parsed = parseWorkspaceSearch({
      peek: 'not-a-valid-ref',
      status: '2',
      assignee: '7',
      mode: 'invalid-mode',
      q: 'dock',
    });
    expect(parsed.peek).toBeUndefined();
    expect(parsed.mode).toBeUndefined();
    expect(parsed.status).toBe('2');
    expect(parsed.assignee).toBe('7');
    expect(parsed.q).toBe('dock');
  });

  it('filters stories accurately across all query dimensions', () => {
    const stories = [
      {
        ref: 1,
        subject: 'Build Push-Aside Peek Dock',
        statusId: 2,
        assignedToId: 7,
        epicId: 12,
        swimlaneId: 3,
        milestoneId: 9,
      },
      {
        ref: 2,
        subject: 'Unassigned backlog task',
        statusId: 1,
        assignedToId: null,
        epicId: null,
        swimlaneId: null,
        milestoneId: null,
      },
    ];

    expect(filterStoriesBySearch(stories, { q: 'peek' }).map((s) => s.ref)).toEqual([1]);
    expect(filterStoriesBySearch(stories, { status: '2' }).map((s) => s.ref)).toEqual([1]);
    expect(filterStoriesBySearch(stories, { assignee: 'null' }).map((s) => s.ref)).toEqual([2]);
    expect(filterStoriesBySearch(stories, { epic: '12' }).map((s) => s.ref)).toEqual([1]);
    expect(filterStoriesBySearch(stories, { swimlane: 'null' }).map((s) => s.ref)).toEqual([2]);
    expect(filterStoriesBySearch(stories, { milestone: '9' }).map((s) => s.ref)).toEqual([1]);
  });
});

describe('InlineFilterBar bidirectional URL sync', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders filter capsules with tabular-nums counts and updates URL search params', () => {
    const onChangeSearch = vi.fn();

    render(
      <InlineFilterBar
        locale="en"
        search={{ q: 'auth', status: '2', peek: 'us-42' }}
        filtersData={MOCK_FILTERS_DATA}
        onChangeSearch={onChangeSearch}
      />
    );

    // Search input reflects URL q param
    const searchInput = screen.getByRole('searchbox', { name: /Filter stories/i });
    expect(searchInput).toHaveValue('auth');

    // Status capsule displays selected label & tabular-nums count
    const statusBtn = screen.getByRole('button', { name: /Status: In progress/i });
    expect(statusBtn).toHaveAttribute('data-active', 'true');
    expect(statusBtn).toHaveTextContent('3');

    // Open Assignee dropdown (0ms instant open) and pick Alice Chen
    fireEvent.click(screen.getByRole('button', { name: /^Assignee$/i }));
    fireEvent.click(screen.getByRole('option', { name: /Alice Chen/i }));
    expect(onChangeSearch).toHaveBeenCalledWith({ assignee: '7' });

    // Clear button counts only filter params (q + status = 2, excluding peek)
    const clearBtn = screen.getByRole('button', { name: /Clear \(2\)/i });
    fireEvent.click(clearBtn);
    expect(onChangeSearch).toHaveBeenCalledWith({
      q: undefined,
      status: undefined,
      assignee: undefined,
      epic: undefined,
      swimlane: undefined,
      milestone: undefined,
    });
  });
});
