import { expect, test } from '@playwright/test';
import { TRICKY_LEGACY_MARKDOWN } from './harness/fixtures';

test.describe('Lossless CodeMirror 6 round-trip & taiga-events realtime WS', () => {
  test('CodeMirror 6 preserves exact Markdown bytes on open -> save (no description mutation)', async ({
    page,
  }) => {
    const patchPayloads: Record<string, unknown>[] = [];

    await page.route('**/api/v1/userstories/501', async (route) => {
      if (route.request().method().toUpperCase() === 'PATCH') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        patchPayloads.push(body);
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 501,
            ref: 42,
            project: 42,
            project_extra_info: { slug: 'demo-project' },
            subject: body.subject ?? 'Lossless CodeMirror 6 editing and OCC 3-way diff',
            description: body.description ?? TRICKY_LEGACY_MARKDOWN,
            status: 102,
            assigned_to: 7,
            milestone: 301,
            swimlane: 201,
            points: { '1': 13, '2': 12 },
            tags: ['clean-room', 'wave-6'],
            is_blocked: false,
            blocked_note: '',
            version: 6,
          }),
        });
        return;
      }
      await route.fulfill({ status: 404, body: '{}' });
    });

    await page.goto('/?view=story-detail');
    // Non-empty descriptions default to Preview mode (US-#26)
    await expect(page.getByTestId('story-markdown-preview')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Preview' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Verify list markers, blockquote border, nested list, and comment Markdown
    const preview = page.getByTestId('story-markdown-preview');
    const ulStyle = await preview.locator('.sd-prose > ul').first().evaluate((el) => getComputedStyle(el).listStyleType);
    expect(ulStyle).toBe('disc');
    const olStyle = await preview.locator('.sd-prose > ol').first().evaluate((el) => getComputedStyle(el).listStyleType);
    expect(olStyle).toBe('decimal');
    const nestedItems = preview.locator('.sd-prose ol > li > ul > li');
    await expect(nestedItems).toHaveCount(2);
    const bqBorder = await preview.locator('.sd-prose blockquote').first().evaluate((el) => getComputedStyle(el).borderInlineStartWidth);
    expect(bqBorder).toBe('3px');
    await expect(page.locator('.sd-comment-body code')).toHaveText('ccddf402');
    await expect(page.locator('.sd-comment-body a')).toHaveAttribute(
      'href',
      'https://github.com/Alvin-Zen/another-taiga-front'
    );

    // Switch to Write mode to verify untampered raw bytes are inside CodeMirror
    await page.getByRole('button', { name: 'Write' }).click();
    await expect(page.locator('.cm-editor')).toBeVisible();

    const cmText = await page.locator('.cm-content').textContent();
    expect(cmText).toContain('Legacy   Spec   Heading');
    expect(cmText).toContain('<div class="legacy-note">Keep <b>raw</b> HTML untouched.</div>');

    // Edit ONLY the title and click Save changes — description MUST NOT be included in PATCH
    const titleInput = page.locator('.sd-title-input');
    await titleInput.fill('Updated story title only');
    await page.getByRole('button', { name: 'Save changes' }).click();

    await expect.poll(() => patchPayloads.length).toBe(1);
    expect(patchPayloads[0].subject).toBe('Updated story title only');
    expect(Object.prototype.hasOwnProperty.call(patchPayloads[0], 'description')).toBe(false);
  });

  test('taiga-events WS handles auth, ref-counted subscribe, self-echo drop, stale version drop & drag deferral', async ({
    page,
  }) => {
    const receivedFrames: Array<Record<string, unknown>> = [];
    let sendToClient: ((payload: Record<string, unknown>) => void) | null = null;

    await page.routeWebSocket('ws://127.0.0.1:4173/events', (ws) => {
      sendToClient = (payload) => ws.send(JSON.stringify(payload));
      ws.onMessage((raw) => {
        const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
        receivedFrames.push(parsed);
        if (parsed.cmd === 'ping') {
          ws.send(JSON.stringify({ cmd: 'pong' }));
        }
      });
    });

    await page.goto('/?view=realtime');
    await expect(page.getByTestId('rt-state')).toHaveText('OPEN');

    // Confirm auth frame + exactly one subscribe frame despite 2 consumers (refcount 0->1 only)
    await expect.poll(() => receivedFrames.some((f) => f.cmd === 'auth')).toBe(true);
    const subFrames = receivedFrames.filter((f) => f.cmd === 'subscribe');
    expect(subFrames.length).toBe(1);
    expect(subFrames[0].routing_key).toBe('changes.project.42.userstories');

    const localSessionId = (await page.getByTestId('rt-session').textContent())?.trim() ?? '';
    expect(localSessionId.length).toBeGreaterThan(8);

    // 1. Self-echo frame must be dropped
    sendToClient!({
      routing_key: 'changes.project.42.userstories',
      data: {
        type: 'userstories',
        event_type: 'change',
        project: 42,
        pk: 101,
        version: 9,
        session_id: localSessionId,
      },
    });
    await expect(page.getByTestId('rt-dropped')).toContainText('self_echo:101');
    expect(await page.getByTestId('rt-invalidations').textContent()).toBe('0');

    // 2. Stale version (<= cached version 5) must be dropped
    sendToClient!({
      routing_key: 'changes.project.42.userstories',
      data: {
        type: 'userstories',
        event_type: 'change',
        project: 42,
        pk: 101,
        version: 5,
        session_id: 'other-tab-session',
      },
    });
    await expect(page.getByTestId('rt-dropped')).toContainText('stale_version:101');
    expect(await page.getByTestId('rt-invalidations').textContent()).toBe('0');

    // 3. Drag deferral: incoming newer frame is queued during drag and flushed after dragend
    await page.getByTestId('btn-drag-start').click();
    sendToClient!({
      routing_key: 'changes.project.42.userstories',
      data: {
        type: 'userstories',
        event_type: 'change',
        project: 42,
        pk: 101,
        version: 6,
        session_id: 'other-tab-session',
      },
    });
    await expect(page.getByTestId('rt-deferred')).not.toHaveText('none');
    expect(await page.getByTestId('rt-invalidations').textContent()).toBe('0');

    await page.getByTestId('btn-drag-end').click();
    await expect(page.getByTestId('rt-flushed')).not.toHaveText('none');
    await expect.poll(async () => Number(await page.getByTestId('rt-invalidations').textContent())).toBeGreaterThan(0);
  });
});
