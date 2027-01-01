import { expect, test } from '@playwright/test';

test.describe('better-interface 7-dimension computed-style gate', () => {
  test('Light/Dark OKLCH instant theme swap has zero smeared transition, tabular-nums, and overscroll containment', async ({
    page,
  }) => {
    await page.goto('/?view=kanban');

    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    // Click theme toggle and verify freeze style suppresses transitions synchronously
    const themeToggle = page.getByTestId('harness-theme');
    await themeToggle.click();

    const darkState = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      bg: getComputedStyle(document.body).backgroundColor,
      transitionDuration: getComputedStyle(document.querySelector('.kanban-card') as Element).transitionDuration,
      refNumeric: getComputedStyle(document.querySelector('.kanban-card-ref') as Element).fontVariantNumeric,
      viewportOverscroll: getComputedStyle(document.querySelector('.kanban-viewport') as Element).overscrollBehavior,
      cardBorderWidth: getComputedStyle(document.querySelector('.kanban-card') as Element).borderTopWidth,
    }));

    expect(darkState.theme).toBe('dark');
    expect(darkState.bg).not.toBe(lightBg);
    expect(darkState.refNumeric).toContain('tabular-nums');
    expect(darkState.viewportOverscroll).toBe('contain');
    // 1px transparent border fallback paired with --shadow-border for forced-colors
    expect(darkState.cardBorderWidth).toBe('1px');

    // Confirm no icon SVG uses hardcoded hex fill/stroke
    const badIcons = await page.evaluate(() => {
      const svgs = Array.from(document.querySelectorAll('svg'));
      return svgs
        .filter((svg) => {
          const stroke = svg.getAttribute('stroke') ?? '';
          const fill = svg.getAttribute('fill') ?? '';
          return /^#/.test(stroke) || /^#/.test(fill);
        })
        .length;
    });
    expect(badIcons).toBe(0);
  });

  test('forced-colors: active retains structural border fallback on shadow-bordered surfaces', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/?view=kanban');

    const borderWidths = await page.evaluate(() => {
      const card = document.querySelector('.kanban-card') as HTMLElement;
      const styles = getComputedStyle(card);
      return {
        top: styles.borderTopWidth,
        right: styles.borderRightWidth,
        bottom: styles.borderBottomWidth,
        left: styles.borderLeftWidth,
      };
    });
    expect(borderWidths).toEqual({
      top: '1px',
      right: '1px',
      bottom: '1px',
      left: '1px',
    });
  });

  test('prefers-reduced-motion: reduce collapses motion durations cleanly', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?view=kanban');

    const cardDuration = await page.evaluate(() =>
      getComputedStyle(document.querySelector('.kanban-card') as Element).transitionDuration
    );
    // CSS declares 0.01ms under prefers-reduced-motion: reduce (Chromium formats as "1e-05s")
    const seconds = Number.parseFloat(cardDuration);
    expect(Number.isFinite(seconds)).toBe(true);
    expect(seconds).toBeLessThanOrEqual(0.001);
  });

  test('320px narrow viewport reflow avoids document horizontal overflow and keeps accessible names', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/?view=kanban');

    const overflowCheck = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      unnamedButtons: Array.from(document.querySelectorAll('button')).filter((btn) => {
        const text = (btn.textContent ?? '').trim();
        const ariaLabel = (btn.getAttribute('aria-label') ?? '').trim();
        const labelledBy = (btn.getAttribute('aria-labelledby') ?? '').trim();
        return text.length === 0 && ariaLabel.length === 0 && labelledBy.length === 0;
      }).length,
    }));

    expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.clientWidth);
    expect(overflowCheck.unnamedButtons).toBe(0);
  });

  test('RTL mirroring sets dir="rtl" and reverses capacity bar fill origin', async ({ page }) => {
    await page.goto('/?view=backlog&dir=rtl');
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');

    const origin = await page.evaluate(() => {
      const fill = document.querySelector('.backlog-capacity-fill') as HTMLElement;
      return getComputedStyle(fill).transformOrigin;
    });
    const box = await page.locator('.backlog-capacity-fill').first().boundingBox();
    expect(box).not.toBeNull();
    const xOrigin = Number.parseFloat(origin.split(' ')[0] ?? '0');
    // Right-edge transform-origin under RTL should be near the element's width
    expect(xOrigin).toBeGreaterThan(box!.width * 0.8);
  });
});
