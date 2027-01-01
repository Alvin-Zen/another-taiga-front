import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import ky from 'ky';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { RuntimeConfigSchema } from '../../config/runtimeConfig';
import { clearStoredAuth, readStoredAuth } from '../auth/authStorage';
import { buildLegacyTaigaUrl, buildProjectMetadataDictionary, ProjectDetailSchema } from '../projects';
import {
  bulkUpdateBacklogOrder,
  bulkUpdateKanbanOrder,
  mapToBacklogData,
  mapToEpicsData,
  mapToKanbanData,
  patchKanbanStoryQuick,
  WorkspaceUserStoryDtoSchema,
} from './workspaceApi';
import { OccConflictError } from '../story-detail';

const sampleProject = ProjectDetailSchema.parse({
  id: 3,
  slug: 'another-taiga-front',
  name: 'another-taiga-front',
  is_kanban_activated: true,
  is_backlog_activated: true,
  is_epics_activated: true,
  roles: [
    { id: 13, name: 'Front', slug: 'front', computable: true, order: 1 },
    { id: 14, name: 'Observer', slug: 'observer', computable: false, order: 2 },
  ],
  points: [
    { id: 25, name: '?', value: null, order: 1 },
    { id: 28, name: '3', value: 3, order: 2 },
  ],
  us_statuses: [
    { id: 17, name: '新建', slug: 'new', color: '#70728f', order: 1, is_closed: false },
    { id: 18, name: '进行中', slug: 'in-progress', color: '#e47c40', order: 2, is_closed: false },
    { id: 21, name: '归档', slug: 'archived', color: '#999999', order: 99, is_closed: true, is_archived: true },
  ],
  epic_statuses: [
    { id: 31, name: '进行中', slug: 'in-progress', color: '#3b82f6', order: 1, is_closed: false },
  ],
  task_statuses: [
    { id: 41, name: 'New', slug: 'new', is_closed: false },
    { id: 42, name: 'Closed', slug: 'closed', is_closed: true },
  ],
  swimlanes: [],
  milestones: [{ id: 7, name: 'Phase 0', slug: 'phase-0', closed: false }],
  members: [
    { id: 6, username: 'ethan_zen9527', full_name_display: 'Ethan Zen', photo: null },
  ],
});

const sampleStories = [
  WorkspaceUserStoryDtoSchema.parse({
    id: 478,
    ref: 4,
    project: 3,
    subject: '/conf.json 零重编译容器加载器',
    description: 'Exact markdown\n- item 1',
    status: 18,
    swimlane: null,
    milestone: 7,
    kanban_order: 1,
    backlog_order: 10,
    sprint_order: 1,
    assigned_to: 6,
    points: { '13': 28, '14': 28 },
    total_points: null,
    epics: [{ id: 17, ref: 1, subject: 'Phase 0 Foundation', color: '#AC51D3' }],
    tags: [['docker', null]],
    is_blocked: false,
    blocked_note: '',
    version: 7,
  }),
];

describe('workspace production integration & Taiga 6 wire adapters', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('upgrades same-origin Taiga 6 localStorage token/refresh/userInfo seamlessly and clears on logout', () => {
    window.localStorage.setItem('token', JSON.stringify('eyJ.same-origin.jwt'));
    window.localStorage.setItem('refresh', JSON.stringify('eyJ.same-origin.refresh'));
    window.localStorage.setItem(
      'userInfo',
      JSON.stringify({
        id: 6,
        username: 'ethan_zen9527',
        full_name_display: 'Ethan Zen',
        email: 'ethan@example.com',
        lang: 'zh-hans',
      })
    );

    const session = readStoredAuth();
    expect(session).toEqual({
      authToken: 'eyJ.same-origin.jwt',
      refreshToken: 'eyJ.same-origin.refresh',
      user: {
        id: 6,
        username: 'ethan_zen9527',
        fullName: 'Ethan Zen',
        email: 'ethan@example.com',
        photo: null,
        lang: 'zh-hans',
      },
    });

    clearStoredAuth();
    expect(readStoredAuth()).toBeNull();
    expect(window.localStorage.getItem('token')).toBeNull();
  });

  it('supports explicit legacyUrl override in buildLegacyTaigaUrl', () => {
    expect(
      buildLegacyTaigaUrl(
        'https://project.will-will.win/api/v1/',
        '/project/demo/admin/project-profile',
        'https://legacy-taiga.example.com/'
      )
    ).toBe('https://legacy-taiga.example.com/project/demo/admin/project-profile');
  });

  it('maps Kanban, Backlog, and Epics data accurately from ProjectDetail and UserStory DTOs', () => {
    const meta = buildProjectMetadataDictionary(sampleProject);
    const kanban = mapToKanbanData(meta, sampleStories, [], []);
    // Archived status (21) is filtered out when unused; computable points sum to 3 (ignoring non-computable role 14)
    expect(kanban.statuses.map((s) => s.id)).toEqual([17, 18]);
    expect(kanban.stories[0]?.totalPoints).toBe(3);
    expect(kanban.epics[0]?.subject).toBe('Phase 0 Foundation');

    const backlog = mapToBacklogData(meta, sampleStories, [], []);
    expect(backlog.stories[0]?.milestone).toBe(7);
    expect(backlog.milestones[0]?.name).toBe('Phase 0');

    const epics = mapToEpicsData(
      meta,
      [
        {
          id: 17,
          ref: 1,
          subject: 'Phase 0 Foundation',
          description: '',
          color: '#AC51D3',
          status: 31,
          assignedTo: 6,
          project: 3,
          version: 2,
          relatedStoryIds: [],
        },
      ],
      sampleStories
    );
    expect(epics.epics[0]?.relatedStoryIds).toEqual([478]);
  });

  it('omits null swimlane_id and null milestone_id on Taiga 6 bulk order endpoints', async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    const client = ky.create({
      prefix: 'https://taiga.local/api/v1',
      fetch: async (input, init) => {
        const req = input instanceof Request ? input : new Request(input, init);
        const body = req.method === 'POST' ? await req.clone().json() : null;
        calls.push({ url: req.url, method: req.method, body });
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    await bulkUpdateKanbanOrder(client, {
      projectId: 3,
      statusId: 18,
      swimlaneId: null,
      bulkStories: [478],
      clientEpoch: 1,
    });

    await bulkUpdateBacklogOrder(client, 3, null, [
      { us_id: 490, order: 20 },
      { us_id: 478, order: 10 },
    ]);

    expect(calls[0]?.body).toEqual({
      project_id: 3,
      status_id: 18,
      bulk_userstories: [478],
    });
    expect(calls[1]?.body).toEqual({
      project_id: 3,
      bulk_userstories: [478, 490],
    });
  });

  it('auto-rebases disjoint quick-patch OCC conflicts and rejects overlapping same-field OCC conflicts', async () => {
    const meta = buildProjectMetadataDictionary(sampleProject);
    const kanban = mapToKanbanData(meta, sampleStories, [], []);
    const card = kanban.stories[0]!;

    // Case 1: Diverging same-field conflict (teammate moved status 18 -> 21 while we set 17)
    const conflictClient = ky.create({
      prefix: 'https://taiga.local/api/v1',
      fetch: async (input, init) => {
        const req = input instanceof Request ? input : new Request(input, init);
        if (req.method === 'PATCH') {
          return new Response(JSON.stringify({ version: ['Version mismatch'] }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ ...sampleStories[0], status: 21, version: 8 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    await expect(
      patchKanbanStoryQuick(conflictClient, meta, card, sampleStories[0], { statusId: 17 })
    ).rejects.toBeInstanceOf(OccConflictError);

    // Case 2: Disjoint-field conflict (teammate edited subject at v8; we change statusId)
    let patchCalls = 0;
    const rebaseClient = ky.create({
      prefix: 'https://taiga.local/api/v1',
      fetch: async (input, init) => {
        const req = input instanceof Request ? input : new Request(input, init);
        if (req.method === 'PATCH') {
          patchCalls += 1;
          if (patchCalls === 1) {
            return new Response(JSON.stringify({ version: ['Version mismatch'] }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response(
            JSON.stringify({ ...sampleStories[0], subject: 'Updated title', status: 17, version: 9 }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ ...sampleStories[0], subject: 'Updated title', version: 8 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    });

    await expect(
      patchKanbanStoryQuick(rebaseClient, meta, card, sampleStories[0], { statusId: 17 })
    ).resolves.toBeUndefined();
    expect(patchCalls).toBe(2);
  });

  it('mounts real KanbanBoard, PeekDock StoryDetailPanel (closing cleanly on Space), BacklogWorkspace, and EpicsWorkspace across routes', async () => {
    window.localStorage.setItem(
      'atf.auth.session',
      JSON.stringify({
        authToken: 'live-jwt',
        refreshToken: 'live-refresh',
        user: { id: 6, username: 'ethan_zen9527', fullName: 'Ethan Zen' },
      })
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const p = url.pathname;
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      if (p.endsWith('/projects')) {
        return json([
          {
            id: 3,
            slug: 'another-taiga-front',
            name: 'another-taiga-front',
            description: 'Modern Taiga 6 frontend',
          },
        ]);
      }
      if (p.endsWith('/projects/by_slug')) {
        return json(sampleProject);
      }
      if (p.endsWith('/userstories/filters_data')) {
        return json({ statuses: [], assigned_to: [], epics: [], swimlanes: [], milestones: [] });
      }
      if (p.endsWith('/userstories/by_ref')) {
        return json(sampleStories[0]);
      }
      if (p.endsWith('/userstories')) {
        return json(sampleStories);
      }
      if (p.endsWith('/milestones')) {
        return json([
          {
            id: 7,
            name: 'Phase 0',
            slug: 'phase-0',
            estimated_start: '2027-01-01',
            estimated_finish: '2027-01-21',
            closed: false,
            order: 1,
          },
        ]);
      }
      if (p.endsWith('/epics')) {
        return json([
          {
            id: 17,
            ref: 1,
            subject: 'Phase 0 Foundation',
            color: '#AC51D3',
            status: 31,
            assigned_to: 6,
            project: 3,
            version: 2,
          },
        ]);
      }
      if (p.includes('/tasks') || p.includes('/attachments') || p.includes('/history/')) {
        return json([]);
      }
      return json([]);
    });

    const config = RuntimeConfigSchema.parse({
      api: 'https://project.will-will.win/api/v1/',
      eventsUrl: null,
      defaultLanguage: 'zh-hans',
    });
    const history = createMemoryHistory({
      initialEntries: ['/project/another-taiga-front/kanban?peek=us-4'],
    });

    render(<App config={config} history={history} />);

    // Real Kanban card & real StoryDetailPanel inside Push-Aside PeekDock
    await waitFor(() => {
      expect(screen.getAllByText('/conf.json 零重编译容器加载器').length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByRole('complementary', { name: '侧边预览窗格 #4' })).toBeInTheDocument();

    // Verify global <I18nProvider> delivers zh-Hans copy across shell, Kanban, and StoryDetail
    expect(screen.getByRole('navigation', { name: '视图切换' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '看板' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '移动卡片 #4' })).toBeInTheDocument();
    expect(screen.getByText('拖拽卡片到此处')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '描述' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '编辑' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '分屏' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '预览' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '任务（0）' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '添加任务' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '评论（0）' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '发布评论' })).toBeInTheDocument();
    expect(screen.getByLabelText('状态')).toBeInTheDocument();
    expect(screen.getByLabelText('指派人')).toBeInTheDocument();
    expect(screen.getByLabelText('冲刺')).toBeInTheDocument();
    expect(screen.getByLabelText('泳道')).toBeInTheDocument();
    expect(screen.getByText('各角色点数')).toBeInTheDocument();
    expect(screen.getByText('标签')).toBeInTheDocument();
    expect(screen.getByText('标记故事为阻塞')).toBeInTheDocument();

    // Pressing Space while PeekDock is open closes it once without KanbanBoard re-opening it
    fireEvent.keyDown(window, { key: ' ' });
    await waitFor(() => {
      expect(
        screen.queryByRole('complementary', { name: '侧边预览窗格 #4' })
      ).not.toBeInTheDocument();
    });

    // Shortcut help dialog triggered via `?` renders zh-Hans headings and item labels
    fireEvent.keyDown(window, { key: '?' });
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: '键盘快捷键' })).toBeInTheDocument();
    });
    expect(screen.getByText('全局')).toBeInTheDocument();
    expect(screen.getByText('导航与预览侧栏')).toBeInTheDocument();
    expect(screen.getByText('当前条目快捷编辑')).toBeInTheDocument();
    expect(screen.getByText('打开命令面板')).toBeInTheDocument();
    expect(screen.getByText('移动到冲刺（里程碑）')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭键盘快捷键' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '键盘快捷键' })).not.toBeInTheDocument();
    });

    // Switch to Backlog via topbar view tab
    fireEvent.click(screen.getAllByRole('button', { name: '待办池' })[0]!);
    await waitFor(() => {
      expect(history.location.pathname).toBe('/project/another-taiga-front/backlog');
    });
    await waitFor(() => {
      expect(screen.getAllByText('Phase 0').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getByRole('button', { name: '单列表' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '分栏规划' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新建冲刺' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新建故事' })).toBeInTheDocument();

    // Open New Sprint dialog & confirm zh-Hans copy
    fireEvent.click(screen.getByRole('button', { name: '新建冲刺' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: '新建冲刺' })).toBeInTheDocument();
    });
    expect(screen.getByLabelText('冲刺名称')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '新建冲刺' })).not.toBeInTheDocument();
    });

    // Open New Stories dialog & confirm zh-Hans copy
    fireEvent.click(screen.getByRole('button', { name: '新建故事' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: '新建用户故事' })).toBeInTheDocument();
    });
    expect(screen.getByRole('tab', { name: '批量创建' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '新建用户故事' })).not.toBeInTheDocument();
    });

    // Switch to Epics
    fireEvent.click(screen.getAllByRole('button', { name: '史诗' })[0]!);
    await waitFor(() => {
      expect(history.location.pathname).toBe('/project/another-taiga-front/epics');
    });
    await waitFor(() => {
      expect(screen.getByText('Phase 0 Foundation')).toBeInTheDocument();
    });

    // User story topbar filter bar should be hidden on /epics; epic-level filter stays visible
    expect(screen.queryByPlaceholderText('筛选用户故事…')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('按 #编号 或标题筛选')).toBeInTheDocument();

    // Clicking the epic title button labeled "打开 ... 的预览侧栏" opens the Epic Peek Dock and syncs ?peek=epic-1
    fireEvent.click(
      screen.getByRole('button', { name: '打开 #1 Phase 0 Foundation 的预览侧栏' })
    );
    await waitFor(() => {
      expect(history.location.search).toContain('peek=epic-1');
      expect(
        screen.getByRole('complementary', { name: '侧边预览窗格 史诗 #1' })
      ).toBeInTheDocument();
    });

    // Clicking the related user story inside Epic Peek Dock switches to story peek ?peek=us-4
    const epicDock = screen.getByRole('complementary', { name: '侧边预览窗格 史诗 #1' });
    fireEvent.click(epicDock.querySelector('button[aria-label="预览故事 #4"]')!);
    await waitFor(() => {
      expect(history.location.search).toContain('peek=us-4');
      expect(screen.getByRole('complementary', { name: '侧边预览窗格 #4' })).toBeInTheDocument();
    });

    // Pressing Escape closes the Peek Dock and clears ?peek=
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByRole('complementary', { name: '侧边预览窗格 #4' })
      ).not.toBeInTheDocument();
    });
  });
});
