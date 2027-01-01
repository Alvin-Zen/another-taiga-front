import { describe, expect, it } from 'vitest';
import {
  AuthTokensSchema,
  EpicSchema,
  FiltersDataSchema,
  MilestoneSchema,
  ProjectBySlugSchema,
  TaskSchema,
  UserSchema,
  UserStorySchema,
  buildPointsValueMap,
} from './index';

describe('API Zod DTO schemas', () => {
  it('parses AuthTokens and User payloads', () => {
    expect(
      AuthTokensSchema.parse({ auth_token: 'abc', refresh: 'def' })
    ).toEqual({ auth_token: 'abc', refresh: 'def' });

    expect(
      UserSchema.parse({
        id: 1,
        username: 'alice',
        full_name_display: 'Alice Smith',
        photo: null,
        is_active: true,
      }).username
    ).toBe('alice');
  });

  it('parses ProjectBySlug with array points and dict points including computable roles', () => {
    const baseProject = {
      id: 3,
      name: 'Alpha',
      slug: 'alpha',
      roles: [
        { id: 10, name: 'Developer', slug: 'developer', computable: true },
        { id: 11, name: 'Observer', slug: 'observer', computable: false },
      ],
      us_statuses: [
        { id: 20, name: 'New', slug: 'new', is_closed: false, color: '#70728f' },
      ],
      swimlanes: [{ id: 30, name: 'Default' }],
      members: [{ id: 1, username: 'alice', full_name_display: 'Alice' }],
      tags_colors: { backend: '#ff0000', docs: null },
    };

    const arrayParsed = ProjectBySlugSchema.parse({
      ...baseProject,
      points: [
        { id: 100, name: '?', value: null },
        { id: 101, name: '2', value: 2 },
      ],
    });
    expect(arrayParsed.roles[0].computable).toBe(true);
    expect(buildPointsValueMap(arrayParsed.points)).toEqual({
      '100': null,
      '101': 2,
    });

    const dictParsed = ProjectBySlugSchema.parse({
      ...baseProject,
      points: {
        '100': { id: 100, name: '?', value: null },
        '101': 2,
      },
    });
    expect(buildPointsValueMap(dictParsed.points)).toEqual({
      '100': null,
      '101': 2,
    });

    expect(() =>
      ProjectBySlugSchema.parse({
        ...baseProject,
        roles: [{ id: 10, name: 'Missing computable', slug: 'dev' }],
        points: [],
      })
    ).toThrow();
  });

  it('parses UserStory (points dict + total_points), Task, Milestone, Epic, and FiltersData', () => {
    const story = UserStorySchema.parse({
      id: 42,
      ref: 5,
      subject: 'Transport layer',
      version: 3,
      points: { '10': 101, '11': null },
      total_points: 2,
      tags: [['api', '#00aaff']],
    });
    expect(story.points['10']).toBe(101);
    expect(story.total_points).toBe(2);

    const task = TaskSchema.parse({
      id: 99,
      ref: 12,
      subject: 'Add unit tests',
      version: 1,
      user_story: 42,
    });
    expect(task.user_story).toBe(42);

    const milestone = MilestoneSchema.parse({
      id: 7,
      name: 'Sprint 1',
      slug: 'sprint-1',
      closed: false,
      total_points: 13,
      user_stories: [story],
    });
    expect(milestone.user_stories).toHaveLength(1);

    const epic = EpicSchema.parse({
      id: 50,
      ref: 1,
      subject: 'Foundation',
      version: 2,
      color: '#123456',
    });
    expect(epic.ref).toBe(1);

    const filters = FiltersDataSchema.parse({
      statuses: [{ id: 20, name: 'New', count: 5 }],
      tags: [['api', 3]],
      assigned_users: [{ id: null, name: 'Unassigned', count: 2 }],
    });
    expect(filters.statuses).toHaveLength(1);
  });
});
