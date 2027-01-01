import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  DEFAULT_E2E_IMAGE_TAG,
  MAX_COMPRESSED_IMAGE_BYTES,
  ensureDockerImageBuilt,
  execInContainer,
  getCompressedImageSizeBytes,
  startContainer,
  type StartedContainer,
} from './helpers/dockerContainer';
import { installTaigaShellMocks } from './helpers/taigaMockRoutes';

const ARTIFACTS_DIR = path.resolve(process.cwd(), 'e2e/artifacts');

test.describe('Real rootless nginx:alpine container & AppShell E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    ensureDockerImageBuilt(DEFAULT_E2E_IMAGE_TAG);
    const compressedBytes = getCompressedImageSizeBytes(DEFAULT_E2E_IMAGE_TAG);
    expect(compressedBytes).toBeLessThan(MAX_COMPRESSED_IMAGE_BYTES);
  });

  test('Mode B (TAIGA_* envsubst), strict headers, and missing /conf.json 404 diagnostic screen', async ({
    page,
  }) => {
    let container: StartedContainer | undefined;
    try {
      container = await startContainer({
        env: {
          TAIGA_API_URL: 'https://taiga-sim.local/api/v1/',
          TAIGA_EVENTS_URL: 'wss://taiga-sim.local/events',
          TAIGA_DEFAULT_LANGUAGE: 'en',
          TAIGA_LOGIN_FORM_TYPE: 'normal',
          TAIGA_MAX_UPLOAD_FILE_SIZE: '10485760',
        },
      });

      const confRes = await fetch(`${container.baseUrl}/conf.json`);
      expect(confRes.status).toBe(200);
      expect(confRes.headers.get('content-type')).toContain('application/json');
      expect(confRes.headers.get('cache-control')).toContain('no-store');
      const confJson = (await confRes.json()) as Record<string, unknown>;
      expect(confJson.api).toBe('https://taiga-sim.local/api/v1/');
      expect(confJson.eventsUrl).toBe('wss://taiga-sim.local/events');

      // Delete conf.json inside the running container and verify HTTP 404 (not 200 text/html)
      execInContainer(container.id, ['rm', '-f', '/usr/share/nginx/html/conf.json']);
      const missingRes = await fetch(`${container.baseUrl}/conf.json`);
      expect(missingRes.status).toBe(404);

      await page.goto(container.baseUrl);
      const alert = page.locator('[role="alert"]');
      await expect(alert).toBeVisible();
      await expect(alert).toContainText('HTTP 404');
      await expect(alert).toContainText('/conf.json');
      await page.screenshot({ path: path.join(ARTIFACTS_DIR, '01-conf-404-diagnostic.png') });
    } finally {
      container?.stop();
    }
  });

  test('Mode A (:ro bind-mount under --read-only rootfs), login, 100dvh shell, [ collapse, dual-density, PeekDock & legacy door', async ({
    page,
  }) => {
    let container: StartedContainer | undefined;
    try {
      container = await startContainer({
        readOnlyRootFs: true,
        env: {
          TAIGA_API_URL: 'https://should-be-ignored.local/api/v1/',
        },
        confJson: {
          api: '/api/v1/',
          eventsUrl: null,
          defaultLanguage: 'en',
          publicRegisterEnabled: false,
          loginFormType: 'normal',
        },
      });

      const confRes = await fetch(`${container.baseUrl}/conf.json`);
      const conf = (await confRes.json()) as { api: string };
      expect(conf.api).toBe('/api/v1/');

      await installTaigaShellMocks(page);

      // Login flow against protocol-simulated /api/v1/auth
      await page.goto(`${container.baseUrl}/`);
      await page.waitForURL('**/login**');
      await page.screenshot({ path: path.join(ARTIFACTS_DIR, '02-login-light.png') });

      await page.getByLabel('Username or email').fill('alice');
      await page.getByLabel('Password').fill('secret-pass');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL('**/project/demo-project/kanban');

      // 100dvh single-screen shell & zero horizontal overflow
      const shellMetrics = await page.evaluate(() => {
        const root = document.querySelector('.shell-root') as HTMLElement | null;
        const topbar = document.querySelector('.shell-topbar') as HTMLElement | null;
        const sidebar = document.querySelector('.shell-sidebar') as HTMLElement | null;
        return {
          rootHeight: root?.getBoundingClientRect().height ?? 0,
          viewportHeight: window.innerHeight,
          docScrollWidth: document.documentElement.scrollWidth,
          docClientWidth: document.documentElement.clientWidth,
          topbarHeight: topbar?.getBoundingClientRect().height ?? 0,
          sidebarWidth: sidebar?.getBoundingClientRect().width ?? 0,
        };
      });
      expect(Math.abs(shellMetrics.rootHeight - shellMetrics.viewportHeight)).toBeLessThanOrEqual(2);
      expect(shellMetrics.docScrollWidth).toBeLessThanOrEqual(shellMetrics.docClientWidth);
      expect(Math.round(shellMetrics.topbarHeight)).toBe(44);
      expect(Math.round(shellMetrics.sidebarWidth)).toBe(220);

      // `[` key collapses left rail 220px -> 48px and back
      await page.keyboard.press('[');
      await expect(page.locator('.shell-sidebar')).toHaveAttribute('data-collapsed', 'true');
      await expect.poll(async () =>
        Math.round((await page.locator('.shell-sidebar').boundingBox())?.width ?? 0)
      ).toBe(48);

      await page.keyboard.press('[');
      await expect(page.locator('.shell-sidebar')).toHaveAttribute('data-collapsed', 'false');
      await expect.poll(async () =>
        Math.round((await page.locator('.shell-sidebar').boundingBox())?.width ?? 0)
      ).toBe(220);

      // Dual-density toggle (32px <-> 40px)
      expect(await page.evaluate(() => document.documentElement.dataset.density)).toBe('compact');
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--row-h').trim())
      ).toBe('32px');
      await page.getByRole('button', { name: 'Toggle row density' }).click();
      expect(await page.evaluate(() => document.documentElement.dataset.density)).toBe('comfortable');
      expect(
        await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--row-h').trim())
      ).toBe('40px');
      await page.getByRole('button', { name: 'Toggle row density' }).click();

      // Legacy escape door preserves current path
      const legacyHref = await page.locator('.shell-legacy-link').getAttribute('href');
      expect(legacyHref).toContain('/project/demo-project/kanban');

      // Desktop Push-Aside resizable PeekDock (?peek=us-42) + real KanbanBoard + real StoryDetailPanel
      await expect(page.getByText('Zero-rebuild /conf.json container runtime contract').first()).toBeVisible();
      await page.goto(`${container.baseUrl}/project/demo-project/kanban?peek=us-42`);
      const dock = page.locator('.peek-dock');
      await expect(dock).toBeVisible();
      await expect(dock).not.toHaveAttribute('data-overlay', 'true');
      await expect(dock.getByText('Zero-rebuild /conf.json container runtime contract')).toBeVisible();

      const mainBox = await page.locator('.shell-main').boundingBox();
      const dockBox = await dock.boundingBox();
      expect(mainBox).not.toBeNull();
      expect(dockBox).not.toBeNull();
      expect(dockBox!.width).toBeGreaterThanOrEqual(420);
      expect(dockBox!.width).toBeLessThanOrEqual(1440 * 0.55 + 1);
      // Push-Aside: main stage ends at or before dock starts (zero overlap)
      expect(mainBox!.x + mainBox!.width).toBeLessThanOrEqual(dockBox!.x + 2);

      // Keyboard resize via separator handle
      const separator = page.getByRole('separator');
      await separator.focus();
      const widthBefore = (await dock.boundingBox())!.width;
      await page.keyboard.press('ArrowLeft');
      await expect.poll(async () => (await dock.boundingBox())!.width).toBeGreaterThan(widthBefore);

      await page.screenshot({ path: path.join(ARTIFACTS_DIR, '03-shell-peekdock-desktop.png') });

      // Theme instant toggle to dark mode
      await page.getByRole('button', { name: /Switch to dark theme/i }).click();
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
      await page.screenshot({ path: path.join(ARTIFACTS_DIR, '04-shell-peekdock-dark.png') });

      // Narrow viewport (< 1024px) overlay fallback
      await page.setViewportSize({ width: 768, height: 900 });
      await expect(dock).toHaveAttribute('data-overlay', 'true');
    } finally {
      container?.stop();
    }
  });

  test('RTL container startup sets document dir="rtl" and mirrors shell logically', async ({
    page,
  }) => {
    let container: StartedContainer | undefined;
    try {
      container = await startContainer({
        env: {
          TAIGA_API_URL: '/api/v1/',
          TAIGA_DEFAULT_LANGUAGE: 'ar',
        },
      });
      await installTaigaShellMocks(page);
      await page.goto(`${container.baseUrl}/login`);
      expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
      expect(await page.evaluate(() => document.documentElement.lang)).toBe('ar');
    } finally {
      container?.stop();
    }
  });
});
