import type { Page, Route } from '@playwright/test';

export const MOCK_PROJECT_ID = 42;
export const MOCK_PROJECT_SLUG = 'demo-project';
export const MOCK_PROJECT_NAME = 'Demo Taiga Workspace';

export const MOCK_AUTH_RESPONSE = {
  id: 7,
  username: 'alice',
  full_name: 'Alice Chen',
  full_name_display: 'Alice Chen',
  email: 'alice@example.com',
  photo: null,
  auth_token: 'mock-access-token-initial',
  refresh: 'mock-refresh-token-initial',
};

export const MOCK_PROJECT_SUMMARY = {
  id: MOCK_PROJECT_ID,
  slug: MOCK_PROJECT_SLUG,
  name: MOCK_PROJECT_NAME,
  description: 'Protocol-simulated Taiga 6 workspace for E2E verification.',
  is_private: false,
  i_am_member: true,
  i_am_admin: true,
  i_am_owner: false,
};

export const MOCK_PROJECT_DETAIL = {
  id: MOCK_PROJECT_ID,
  slug: MOCK_PROJECT_SLUG,
  name: MOCK_PROJECT_NAME,
  description: 'Protocol-simulated Taiga 6 workspace for E2E verification.',
  members: [
    { id: 7, username: 'alice', full_name: 'Alice Chen', full_name_display: 'Alice Chen', photo: null },
    { id: 8, username: 'bob', full_name: 'Bob Patel', full_name_display: 'Bob Patel', photo: null },
  ],
  roles: [
    { id: 1, name: 'Front', slug: 'front', order: 1, computable: true },
    { id: 2, name: 'Back', slug: 'back', order: 2, computable: true },
    { id: 3, name: 'Design', slug: 'design', order: 3, computable: false },
  ],
  points: [
    { id: 10, name: '?', value: null, order: 1 },
    { id: 11, name: '1', value: 1, order: 2 },
    { id: 12, name: '2', value: 2, order: 3 },
    { id: 13, name: '3', value: 3, order: 4 },
    { id: 14, name: '5', value: 5, order: 5 },
    { id: 15, name: '8', value: 8, order: 6 },
  ],
  us_statuses: [
    { id: 101, name: 'New', slug: 'new', color: '#64748b', order: 1, is_closed: false, wip_limit: null },
    { id: 102, name: 'Ready', slug: 'ready', color: '#3b82f6', order: 2, is_closed: false, wip_limit: 2 },
    { id: 103, name: 'In Progress', slug: 'in-progress', color: '#f59e0b', order: 3, is_closed: false, wip_limit: 2 },
    { id: 104, name: 'Done', slug: 'done', color: '#10b981', order: 4, is_closed: true, wip_limit: null },
  ],
  swimlanes: [
    { id: 201, name: 'Platform Core', order: 1 },
    { id: 202, name: 'Design System', order: 2 },
  ],
  milestones: [
    { id: 301, name: 'Sprint 14', slug: 'sprint-14', closed: false },
    { id: 302, name: 'Sprint 15', slug: 'sprint-15', closed: false },
  ],
};

export const MOCK_FILTERS_DATA = {
  statuses: [
    { id: 101, name: 'New', color: '#64748b', count: 2 },
    { id: 102, name: 'Ready', color: '#3b82f6', count: 3 },
    { id: 103, name: 'In Progress', color: '#f59e0b', count: 2 },
  ],
  assigned_to: [
    { id: 7, full_name: 'Alice Chen', username: 'alice', count: 4 },
    { id: 8, full_name: 'Bob Patel', username: 'bob', count: 2 },
    { id: null, full_name: 'Unassigned', username: 'unassigned', count: 1 },
  ],
  epics: [
    { id: 401, ref: 1, subject: 'Drop-in Shell', color: '#6366f1', count: 3 },
    { id: 402, ref: 2, subject: 'Realtime Sync', color: '#0ea5e9', count: 2 },
  ],
  milestones: [
    { id: 301, name: 'Sprint 14', count: 4 },
    { id: 302, name: 'Sprint 15', count: 1 },
  ],
  swimlanes: [
    { id: 201, name: 'Platform Core', count: 4 },
    { id: 202, name: 'Design System', count: 2 },
    { id: null, name: 'Unassigned', count: 1 },
  ],
};

function fulfillJson(route: Route, body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers':
        'x-paginated, x-paginated-by, x-pagination-count, x-pagination-current, x-pagination-next, x-pagination-prev',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

export async function installTaigaShellMocks(page: Page): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method().toUpperCase();

    if (method === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Session-Id, x-disable-pagination',
        },
      });
      return;
    }

    if (pathname.endsWith('/auth') && method === 'POST') {
      await fulfillJson(route, MOCK_AUTH_RESPONSE);
      return;
    }

    if (pathname.endsWith('/projects') && method === 'GET') {
      await fulfillJson(route, [MOCK_PROJECT_SUMMARY]);
      return;
    }

    if (pathname.endsWith('/projects/by_slug') && method === 'GET') {
      await fulfillJson(route, MOCK_PROJECT_DETAIL);
      return;
    }

    if (pathname.endsWith('/userstories/filters_data') && method === 'GET') {
      await fulfillJson(route, MOCK_FILTERS_DATA);
      return;
    }

    if (pathname.endsWith('/userstories') && method === 'GET') {
      await fulfillJson(route, [], 200, {
        'x-paginated': 'true',
        'x-paginated-by': '30',
        'x-pagination-count': '0',
        'x-pagination-current': '1',
      });
      return;
    }

    await fulfillJson(route, { detail: `Unhandled mock route: ${method} ${pathname}` }, 404);
  });
}
