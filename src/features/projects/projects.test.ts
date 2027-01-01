import { describe, expect, it } from 'vitest';
import { UserStoryFiltersDataSchema } from '../filters/filtersDataApi';
import {
  parsePeekStoryRef,
  parseWorkspaceSearch,
  sanitizeNextPath,
} from '../filters/searchSchema';
import { buildLegacyTaigaUrl, buildProjectMetadataDictionary } from './projectsApi';
import { ProjectDetailSchema, type ProjectDetail } from './types';

describe('projects metadata cache & Legacy URL builder', () => {
  it('normalizes null optional arrays (e.g. swimlanes: null) from Taiga 6 by_slug responses', () => {
    const parsed = ProjectDetailSchema.parse({
      id: 3,
      name: 'another-taiga-front',
      slug: 'another-taiga-front',
      description: null,
      swimlanes: null,
      epic_statuses: null,
      task_statuses: null,
      milestones: null,
      roles: null,
      points: null,
      us_statuses: null,
      members: null,
    });
    expect(parsed.description).toBe('');
    expect(parsed.swimlanes).toBeUndefined();
    expect(parsed.epic_statuses).toBeUndefined();
    expect(parsed.milestones).toBeUndefined();
    expect(parsed.roles).toEqual([]);
    expect(parsed.points).toEqual([]);
    expect(parsed.us_statuses).toEqual([]);
    expect(parsed.members).toEqual([]);

    const filters = UserStoryFiltersDataSchema.parse({
      statuses: null,
      assigned_to: null,
      epics: null,
      swimlanes: null,
      milestones: null,
    });
    expect(filters.swimlanes).toEqual([]);
    expect(filters.epics).toEqual([]);
  });

  it('builds indexed metadata dictionary and computableRoles', () => {
    const project: ProjectDetail = {
      id: 3,
      name: 'another-taiga-front',
      slug: 'another-taiga-front',
      description: '',
      is_kanban_activated: true,
      is_backlog_activated: true,
      is_epics_activated: true,
      is_issues_activated: false,
      is_wiki_activated: false,
      roles: [
        { id: 10, name: 'Front', slug: 'front', computable: true },
        { id: 11, name: 'Stakeholder', slug: 'stakeholder', computable: false },
      ],
      points: [
        { id: 1, name: '?', value: null },
        { id: 2, name: '3', value: 3 },
      ],
      us_statuses: [{ id: 100, name: 'Ready', slug: 'ready' }],
      members: [{ id: 7, username: 'alice', full_name_display: 'Alice' }],
    };

    const dict = buildProjectMetadataDictionary(project);
    expect(dict.pointsById['2'].value).toBe(3);
    expect(dict.statusesById['100'].name).toBe('Ready');
    expect(dict.membersById['7'].full_name_display).toBe('Alice');
    expect(dict.computableRoles.map((r) => r.slug)).toEqual(['front']);
  });

  it('builds exact Legacy Taiga deep-link URL only when a distinct legacyUrl is configured', () => {
    expect(
      buildLegacyTaigaUrl('https://project.will-will.win/api/v1/', '/project/demo/kanban?status=1')
    ).toBeNull();
    expect(
      buildLegacyTaigaUrl(
        'https://project.will-will.win/api/v1/',
        '/project/demo/kanban?status=1',
        null
      )
    ).toBeNull();
    expect(
      buildLegacyTaigaUrl(
        'https://project.will-will.win/api/v1/',
        '/project/demo/kanban?status=1',
        '   '
      )
    ).toBeNull();
    // Same origin as current window without a distinct base path would self-loop
    expect(
      buildLegacyTaigaUrl(
        '/api/v1/',
        '/project/demo/kanban?status=1',
        window.location.origin
      )
    ).toBeNull();
    // Distinct external origin succeeds and preserves path + query
    expect(
      buildLegacyTaigaUrl(
        'https://project.will-will.win/api/v1/',
        '/project/demo/kanban?status=1',
        'https://legacy.example.com/'
      )
    ).toBe('https://legacy.example.com/project/demo/kanban?status=1');
    // Same origin with a distinct base path prefix is allowed
    expect(
      buildLegacyTaigaUrl(
        '/api/v1/',
        '/project/demo/kanban?status=1',
        `${window.location.origin}/legacy/`
      )
    ).toBe(`${window.location.origin}/legacy/project/demo/kanban?status=1`);
  });

  it('gracefully strips malformed search params via .catch()', () => {
    const parsed = parseWorkspaceSearch({
      peek: 'not-a-valid-ref',
      mode: 'unknown-mode',
      q: 'kanban',
    });
    expect(parsed.peek).toBeUndefined();
    expect(parsed.mode).toBeUndefined();
    expect(parsed.q).toBe('kanban');
    expect(parsePeekStoryRef('us-42')).toBe(42);
    expect(parsePeekStoryRef('invalid')).toBeNull();
    expect(sanitizeNextPath('https://evil.example')).toBe('/');
    expect(sanitizeNextPath('/project/demo/backlog')).toBe('/project/demo/backlog');
  });
});
