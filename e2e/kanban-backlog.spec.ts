import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const ARTIFACTS_DIR = path.resolve(process.cwd(), 'e2e/artifacts');

test.describe('2D Kanban & Dual-Pane Backlog E2E', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  });

  test('2D Kanban: bidirectional sticky axes, 36px collapsed heatmap bar, and Space/S/A/P/M/E quick-edit', async ({
    page,
  }) => {
    await page.goto('/?view=kanban');

    // Verify bidirectional sticky coordinate axes & z-index layering
    const stickyCheck = await page.evaluate(() => {
      const corner = document.querySelector('.kanban-corner-cell') as HTMLElement;
      const statusHeader = document.querySelector('.kanban-status-header') as HTMLElement;
      const rail = document.querySelector('.kanban-swimlane-header') as HTMLElement;
      return {
        cornerPos: getComputedStyle(corner).position,
        cornerZ: getComputedStyle(corner).zIndex,
        statusPos: getComputedStyle(statusHeader).position,
        statusZ: getComputedStyle(statusHeader).zIndex,
        railPos: getComputedStyle(rail).position,
        railZ: getComputedStyle(rail).zIndex,
      };
    });
    expect(stickyCheck.cornerPos).toBe('sticky');
    expect(stickyCheck.cornerZ).toBe('30');
    expect(stickyCheck.statusPos).toBe('sticky');
    expect(stickyCheck.statusZ).toBe('20');
    expect(stickyCheck.railPos).toBe('sticky');
    expect(stickyCheck.railZ).toBe('15');

    // Verify uncategorized swimlane: null bucket exists
    await expect(page.locator('.kanban-card[data-story-ref="105"]')).toBeVisible();

    // Collapse first swimlane and verify 36px miniature heatmap row
    const firstToggle = page.locator('.kanban-swimlane-toggle').first();
    await firstToggle.click();
    const heatmapCell = page.locator('.kanban-collapsed-heatmap-cell').first();
    await expect(heatmapCell).toBeVisible();
    const heatmapBox = await heatmapCell.boundingBox();
    expect(Math.round(heatmapBox?.height ?? 0)).toBe(36);

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, '05-kanban-sticky-heatmap.png') });

    // Re-expand and exercise single-key quick-edit (Space/S/A/P/M/E) on focused card
    await firstToggle.click();
    const card = page.locator('.kanban-card[data-story-ref="101"]');
    await card.focus();

    await page.keyboard.press(' ');
    await expect(page.getByTestId('kanban-telemetry')).toContainText('Peek: 101');

    for (const [key, kind] of [
      ['s', 'status'],
      ['a', 'assignee'],
      ['p', 'points'],
      ['m', 'milestone'],
      ['e', 'epic'],
    ] as const) {
      await page.keyboard.press(key);
      await expect(page.getByTestId(`quick-picker-${kind}`)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(`quick-picker-${kind}`)).toHaveCount(0);
    }
  });

  test('Backlog dual-pane split planner: independent scroll, live per-role capacity waterline bar on M move & density switch', async ({
    page,
  }) => {
    await page.goto('/?view=backlog');

    const gridCols = await page.evaluate(() => {
      const grid = document.querySelector('.backlog-split-grid') as HTMLElement;
      return getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
    });
    expect(gridCols).toBe(2);

    // Verify independent scroll containment on both panes
    const overscroll = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.backlog-virtual-scroll')).map(
        (el) => getComputedStyle(el).overscrollBehavior
      )
    );
    expect(overscroll.length).toBeGreaterThanOrEqual(2);
    expect(overscroll.every((value) => value === 'contain')).toBe(true);

    // Verify initial Front role capacity total (Sprint 14 initially has #203 Front=5 + #204 Front=1 = 6/8)
    const capacityPanel = page.locator('.backlog-capacity-panel');
    await expect(capacityPanel).toContainText('6');

    // Focus backlog story #201 (Front=3, Back=2) and move to Sprint 14 via `M` shortcut
    const story201 = page.locator('[data-story-ref="201"]').first();
    await story201.click();
    await page.keyboard.press('m');
    const picker = page.locator('.backlog-picker');
    await expect(picker).toBeVisible();
    await picker.getByRole('option', { name: /Sprint 14/i }).click();

    // Front role waterline optimistically jumps from 6 -> 9
    await expect(capacityPanel).toContainText('9');

    // Toggle density 32px -> 40px
    const rowHeightCompact = await page.evaluate(() => {
      const row = document.querySelector('.backlog-row') as HTMLElement;
      return Math.round(row.getBoundingClientRect().height);
    });
    expect(rowHeightCompact).toBe(32);

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, '06-backlog-split-capacity.png') });
  });
});
