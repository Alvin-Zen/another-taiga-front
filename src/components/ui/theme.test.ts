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

  it('uses RTL-safe dialog centering, mirrored drawer exit transforms, and visible menu focus rings', () => {
    // Symmetric physical centering avoids double-offset clipping in [dir="rtl"].
    const dialogRule = baseCss.match(/\.ui-dialog-content\s*\{([^}]+)\}/)?.[1] ?? '';
    expect(dialogRule).toContain('top: 50%;');
    expect(dialogRule).toContain('left: 50%;');
    expect(dialogRule).not.toContain('inset-inline-start: 50%;');

    // Drawer exit translates mirror properly under [dir="rtl"] and remain disabled for reduced motion.
    expect(baseCss).toMatch(
      /\[dir='rtl'\]\s+\.ui-drawer-content\[data-side='end'\]\[data-state='closed'\]\s*\{[^}]*transform:\s*translateX\(-100%\);/
    );
    expect(baseCss).toMatch(
      /\[dir='rtl'\]\s+\.ui-drawer-content\[data-side='start'\]\[data-state='closed'\]\s*\{[^}]*transform:\s*translateX\(100%\);/
    );
    expect(baseCss).toMatch(
      /\[dir='rtl'\]\s+\.ui-drawer-content\[data-side='end'\]\[data-state='closed'\][^}]*transform:\s*none;/
    );

    // Keyboard focus indicator and forced-colors fallback for menu items.
    expect(baseCss).toMatch(
      /\.ui-menu-item:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--focus-ring\);/
    );
    expect(baseCss).toMatch(
      /@media\s*\(forced-colors:\s*active\)[\s\S]*?\.ui-menu-item\[data-highlighted\][\s\S]*?outline:\s*2px solid Highlight;/
    );
  });

  it('meets WCAG 2.2 AA contrast ratios across light and dark semantic token pairs', () => {
    const parseOklch = (str: string) => {
      const m = str.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/);
      if (!m) throw new Error(`Invalid OKLCH token: ${str}`);
      return { L: Number(m[1]), C: Number(m[2]), H: Number(m[3]), a: m[4] !== undefined ? Number(m[4]) : 1 };
    };
    const oklchToLinearRgb = ({ L, C, H }: { L: number; C: number; H: number }) => {
      const rad = (H * Math.PI) / 180;
      const a = C * Math.cos(rad);
      const b = C * Math.sin(rad);
      const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
      const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
      const s_ = L - 0.0894841775 * a - 1.291485548 * b;
      const l = l_ ** 3;
      const m = m_ ** 3;
      const s = s_ ** 3;
      return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
      ].map((v) => Math.min(1, Math.max(0, v)));
    };
    const linToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = (lin: number[]) => 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    const contrastRatio = (fgStr: string, bgStr: string) => {
      const fg = parseOklch(fgStr);
      const bg = parseOklch(bgStr);
      const bgLin = oklchToLinearRgb(bg);
      const fgSrgb = oklchToLinearRgb(fg).map(linToSrgb);
      const bgSrgb = bgLin.map(linToSrgb);
      const fgLin = fgSrgb.map((c, i) => srgbToLin(c * fg.a + bgSrgb[i] * (1 - fg.a)));
      const l1 = luminance(fgLin);
      const l2 = luminance(bgLin);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const extractVars = (block: string) => {
      const vars: Record<string, string> = {};
      for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
        vars[m[1]] = m[2].trim();
      }
      return vars;
    };
    const resolveVar = (vars: Record<string, string>, name: string) => {
      let value = vars[name];
      while (value && value.startsWith('var(')) {
        const ref = value.match(/var\((--[\w-]+)\)/)?.[1];
        if (!ref) break;
        value = vars[ref];
      }
      return value;
    };

    const rootVars = extractVars(tokensCss.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? '');
    const lightVars = {
      ...rootVars,
      ...extractVars(tokensCss.match(/\[data-theme='light'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''),
    };
    const darkVars = {
      ...rootVars,
      ...extractVars(tokensCss.match(/\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''),
    };

    const pairs: Array<[string, string, number]> = [
      ['--text-primary', '--surface-canvas', 4.5],
      ['--text-primary', '--surface-card', 4.5],
      ['--text-primary', '--surface-popover', 4.5],
      ['--text-secondary', '--surface-canvas', 4.5],
      ['--text-secondary', '--surface-card', 4.5],
      ['--text-secondary', '--surface-popover', 4.5],
      ['--text-muted', '--surface-canvas', 4.5],
      ['--text-muted', '--surface-card', 4.5],
      ['--text-muted', '--surface-popover', 4.5],
      ['--text-muted', '--surface-subtle', 4.5],
      ['--text-on-accent', '--color-accent-solid', 4.5],
      ['--text-on-accent', '--color-accent-hover', 4.5],
      ['--text-on-danger', '--color-danger-solid', 4.5],
      ['--text-on-danger', '--color-danger-hover', 4.5],
      ['--color-accent-text', '--color-accent-soft', 4.5],
      ['--color-success-text', '--color-success-soft', 4.5],
      ['--color-warning-text', '--color-warning-soft', 4.5],
      ['--color-danger-text', '--color-danger-soft', 4.5],
      ['--color-info-text', '--color-info-soft', 4.5],
      ['--diff-local-text', '--diff-local-bg', 4.5],
      ['--diff-server-text', '--diff-server-bg', 4.5],
      ['--border-input', '--surface-canvas', 3.0],
      ['--border-input', '--surface-card', 3.0],
      ['--border-input', '--surface-popover', 3.0],
      ['--focus-ring', '--surface-canvas', 3.0],
      ['--focus-ring', '--surface-card', 3.0],
      ['--focus-ring', '--surface-popover', 3.0],
      ['--focus-ring', '--surface-hover', 3.0],
    ];

    for (const [mode, vars] of [
      ['light', lightVars],
      ['dark', darkVars],
    ] as const) {
      for (const [fg, bg, min] of pairs) {
        const ratio = contrastRatio(resolveVar(vars, fg), resolveVar(vars, bg));
        expect(ratio, `${mode}: ${fg} on ${bg} (${ratio.toFixed(2)}:1 < ${min}:1)`).toBeGreaterThanOrEqual(min);
      }
    }
  });

  it('scopes backlog --bl-* tokens to portaled dialogs and quick pickers in light and dark themes', () => {
    const backlogCss = stripCssComments(
      fs.readFileSync(path.resolve(__dirname, '../../features/backlog/backlog.css'), 'utf8')
    );

    const lightTokenBlock = backlogCss.match(
      /\.backlog-root\s*,\s*\.backlog-dialog-content\s*,\s*\.backlog-picker\s*\{([^}]+)\}/
    )?.[1];
    expect(lightTokenBlock).toBeTruthy();
    expect(lightTokenBlock).toContain('--bl-surface-popover:');
    expect(lightTokenBlock).toContain('--bl-shadow-border:');
    expect(lightTokenBlock).toContain('--bl-radius-dialog:');
    expect(lightTokenBlock).toContain('--bl-accent:');
    expect(lightTokenBlock).toContain('--bl-control-h:');

    const darkTokenBlock = backlogCss.match(
      /\[data-theme='dark'\]\s+\.backlog-dialog-content[\s\S]*?\[data-theme='dark'\]\s+\.backlog-picker[^{]*\{([^}]+)\}/
    )?.[1];
    expect(darkTokenBlock).toBeTruthy();
    expect(darkTokenBlock).toContain('--bl-surface-popover:');
    expect(darkTokenBlock).toContain('--bl-shadow-border:');
  });
});
