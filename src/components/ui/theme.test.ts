import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDensity, readTheme, setDensity, switchThemeInstant } from './theme';

const stylesDir = path.resolve(__dirname, '../../styles');
const stripCssComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tokensCss = stripCssComments(fs.readFileSync(path.join(stylesDir, 'tokens.css'), 'utf8'));
const radiiCss = stripCssComments(fs.readFileSync(path.join(stylesDir, 'radii.css'), 'utf8'));
const baseCss = stripCssComments(fs.readFileSync(path.join(stylesDir, 'base.css'), 'utf8'));

describe('theme & density helpers', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.density;
    document.head.querySelectorAll('style[data-theme-freeze]').forEach((el) => el.remove());
    vi.restoreAllMocks();
  });

  it('freezes transitions, updates data-theme, flushes layout, and unfreezes after double rAF', () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });

    const offsetHeightSpy = vi
      .spyOn(document.body, 'offsetHeight', 'get')
      .mockReturnValue(640);

    switchThemeInstant('dark');

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(readTheme()).toBe('dark');
    expect(offsetHeightSpy).toHaveBeenCalledTimes(1);

    const freezeStyle = document.head.querySelector('style[data-theme-freeze="true"]');
    expect(freezeStyle).not.toBeNull();
    expect(freezeStyle?.textContent).toContain('transition:none !important');

    // First frame keeps freeze active until second rAF completes.
    expect(rafCallbacks.length).toBe(1);
    rafCallbacks[0](16);
    expect(document.head.querySelector('style[data-theme-freeze="true"]')).not.toBeNull();

    // Second frame removes the freeze style.
    expect(rafCallbacks.length).toBe(2);
    rafCallbacks[1](32);
    expect(document.head.querySelector('style[data-theme-freeze="true"]')).toBeNull();
  });

  it('toggles dual-density data attribute between compact and comfortable', () => {
    expect(readDensity()).toBe('compact');
    setDensity('comfortable');
    expect(document.documentElement.dataset.density).toBe('comfortable');
    expect(readDensity()).toBe('comfortable');
    setDensity('compact');
    expect(document.documentElement.dataset.density).toBe('compact');
  });
});

describe('DESIGN.md §2–§5 CSS token & motion contracts', () => {
  it('defines shell dimensions and dual-density row/card/control tokens', () => {
    expect(tokensCss).toContain('--topbar-h: 44px;');
    expect(tokensCss).toContain('--sidebar-w-expanded: 220px;');
    expect(tokensCss).toContain('--sidebar-w-collapsed: 48px;');

    const compactBlock = tokensCss.match(/\[data-density='compact'\]\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(compactBlock).toContain('--row-h: 32px;');
    expect(compactBlock).toContain('--card-pad: 8px;');
    expect(compactBlock).toContain('--card-gap: 6px;');
    expect(compactBlock).toContain('--control-h: 28px;');
    expect(compactBlock).toContain('--avatar-size: 20px;');

    const comfortableBlock =
      tokensCss.match(/\[data-density='comfortable'\]\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(comfortableBlock).toContain('--row-h: 40px;');
    expect(comfortableBlock).toContain('--card-pad: 12px;');
    expect(comfortableBlock).toContain('--card-gap: 8px;');
    expect(comfortableBlock).toContain('--control-h: 32px;');
    expect(comfortableBlock).toContain('--avatar-size: 24px;');
  });

  it('uses OKLCH tokens with 3-layer light / 1-layer dark shadow-border and forced-colors fallback', () => {
    expect(tokensCss).toContain('oklch(');
    expect(tokensCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(tokensCss).not.toContain('prefers-color-scheme');

    const lightBlock = tokensCss.match(/\[data-theme='light'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
    const lightShadow = lightBlock.match(/--shadow-border:\s*([\s\S]*?);/)?.[1] ?? '';
    expect(lightShadow.split(',').length).toBe(3);

    const darkBlock = tokensCss.match(/\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
    const darkShadow = darkBlock.match(/--shadow-border:\s*([\s\S]*?);/)?.[1] ?? '';
    expect(darkShadow.split(',').length).toBe(1);

    expect(baseCss).toMatch(/\.surface-bordered\s*\{[^}]*border:\s*1px solid transparent;/);
    expect(baseCss).toMatch(/\.surface-bordered\s*\{[^}]*box-shadow:\s*var\(--shadow-border\);/);
  });

  it('derives concentric radii via calc() and defines global tabular-nums and tap highlight', () => {
    expect(radiiCss).toContain('calc(var(--radius-control) + var(--padding-card-sm))');
    expect(radiiCss).toContain('calc(var(--radius-control) + var(--padding-card-md))');
    expect(radiiCss).toContain('calc(var(--radius-control) + var(--padding-card-lg))');
    expect(radiiCss).toContain('calc(var(--radius-control) + var(--card-pad');

    expect(baseCss).toContain('-webkit-tap-highlight-color: transparent;');
    expect(baseCss).toContain('font-variant-numeric: tabular-nums;');
    expect(baseCss).toContain('outline: 1px solid var(--image-outline-color);');
    expect(baseCss).toContain('outline-offset: -1px;');
  });

  it('enforces 0ms instant open, 150ms ease-out exit, 0.96 active press, overscroll contain, and reduced motion', () => {
    expect(tokensCss).toContain('--duration-instant: 0ms;');
    expect(tokensCss).toContain('--duration-overlay-exit: 150ms;');
    expect(tokensCss).toContain('--duration-press: 150ms;');
    expect(tokensCss).toContain('--ease-drawer: cubic-bezier(0.2, 0, 0, 1);');

    // Trigger-bound transform-origin
    expect(baseCss).toContain('var(--radix-popover-content-transform-origin)');
    expect(baseCss).toContain('var(--radix-dropdown-menu-content-transform-origin)');
    expect(baseCss).toContain('var(--radix-select-content-transform-origin)');
    expect(baseCss).not.toContain('origin-center');

    // 0ms open / 150ms close
    expect(baseCss).toMatch(
      /\.ui-popover-content\[data-state='open'\]\s*,\s*\.ui-dropdown-content\[data-state='open'\]\s*,\s*\.ui-select-content\[data-state='open'\]\s*\{[^}]*transition-duration:\s*var\(--duration-instant\);/
    );
    expect(baseCss).toMatch(
      /\.ui-popover-content\[data-state='closed'\]\s*,\s*\.ui-dropdown-content\[data-state='closed'\]\s*,\s*\.ui-select-content\[data-state='closed'\]\s*\{[^}]*transition-duration:\s*var\(--duration-overlay-exit\);/
    );

    // 0.96 press only on :not(:disabled):not([data-static='true']):active
    expect(baseCss).toMatch(
      /\.ui-btn:not\(:disabled\):not\(\[data-static='true'\]\):active\s*\{[^}]*transform:\s*scale\(0\.96\);/
    );

    // Scroll containment & reduced motion
    expect(baseCss).toContain('overscroll-behavior: contain;');
    expect(baseCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(baseCss).not.toMatch(/transition\s*:\s*all/i);
    expect(baseCss).not.toContain(`transition-${'all'}`);
  });
});
