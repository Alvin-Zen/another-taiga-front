import { expect, test } from '@playwright/test';

test.describe('API Protocol: concurrent 401 single-flight refresh & HTTP 400 OCC', () => {
  test('fires exactly 1 POST /api/v1/auth/refresh for 3 concurrent 401 calls and replays all', async ({
    page,
  }) => {
    let refreshCount = 0;

    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const pathname = new URL(req.url()).pathname;

      if (pathname.endsWith('/auth/refresh')) {
        refreshCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 60));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            auth_token: 'fresh-access-token',
            refresh: 'fresh-refresh-token',
          }),
        });
        return;
      }

      const authHeader = req.headers()['authorization'] ?? '';
      if (authHeader !== 'Bearer fresh-access-token') {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ detail: 'Token expired' }),
        });
        return;
      }

      if (pathname.endsWith('/projects/42')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ id: 42, name: 'Demo' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 1, subject: 'Replayed story' }),
      });
    });

    await page.goto('/?view=api-occ');
    await page.getByTestId('btn-401').click();

    await expect(page.getByTestId('api-occ-log')).toContainText('concurrent401_ok:3');
    await expect(page.getByTestId('api-occ-log')).toContainText('refreshed:fresh-access-token');
    expect(refreshCount).toBe(1);
  });

  test('silently auto-rebases disjoint-field HTTP 400 OCC and opens side-by-side Diff modal on same-field conflict', async ({
    page,
  }) => {
    let disjointPatchAttempts = 0;

    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const pathname = new URL(req.url()).pathname;
      const method = req.method().toUpperCase();

      // Disjoint-field story 501
      if (pathname.endsWith('/userstories/501') && method === 'PATCH') {
        disjointPatchAttempts += 1;
        const body = req.postDataJSON() as Record<string, unknown>;
        if (disjointPatchAttempts === 1) {
          expect(body.version).toBe(1);
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ version: ["Version doesn't match the current one"] }),
          });
          return;
        }
        expect(body.version).toBe(2);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 501,
            subject: body.subject,
            blocked_note: 'Remote blocker note',
            version: 3,
          }),
        });
        return;
      }

      if (pathname.endsWith('/userstories/501') && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 501,
            subject: 'Original title',
            blocked_note: 'Remote blocker note',
            version: 2,
          }),
        });
        return;
      }

      // Same-field conflicting story 502
      if (pathname.endsWith('/userstories/502') && method === 'PATCH') {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ version: ["Version doesn't match the current one"] }),
        });
        return;
      }

      if (pathname.endsWith('/userstories/502') && method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 502,
            subject: 'Remote conflicting subject',
            version: 4,
          }),
        });
        return;
      }

      await route.fulfill({ status: 404, body: '{}' });
    });

    await page.goto('/?view=api-occ');

    // 1. Disjoint field silent rebase
    await page.getByTestId('btn-occ-disjoint').click();
    await expect(page.getByTestId('api-occ-log')).toContainText(
      'disjoint_occ_rebased:true:3:Remote blocker note'
    );
    expect(disjointPatchAttempts).toBe(2);

    // 2. Same-field conflict opens visual side-by-side Diff modal
    await page.getByTestId('btn-occ-same').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Your local subject');
    await expect(dialog).toContainText('Remote conflicting subject');

    await dialog.locator('[data-choice="server"]').click();
    await dialog.getByRole('button', { name: 'Apply resolution' }).click();
    await expect(page.getByTestId('occ-resolved')).toContainText('Remote conflicting subject');
  });
});
