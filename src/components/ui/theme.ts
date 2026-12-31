export type ThemeMode = 'light' | 'dark';
export type DensityMode = 'compact' | 'comfortable';

const THEME_FREEZE_ATTR = 'data-theme-freeze';

/**
 * Instantly switches theme without cross-page color smearing (DESIGN.md §5).
 * Temporarily disables CSS transitions, updates `data-theme`, forces a
 * synchronous reflow, and removes the freeze style on the next two frames.
 */
export function switchThemeInstant(nextTheme: ThemeMode): void {
  const style = document.createElement('style');
  style.setAttribute(THEME_FREEZE_ATTR, 'true');
  style.append(document.createTextNode('*,*::before,*::after{transition:none !important}'));
  document.head.append(style);

  document.documentElement.dataset.theme = nextTheme;
  // Force synchronous style flush so all color changes commit while transitions are frozen.
  void document.body.offsetHeight;

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      style.remove();
    });
  });
}

export function setDensity(density: DensityMode): void {
  document.documentElement.dataset.density = density;
}

export function readTheme(): ThemeMode {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function readDensity(): DensityMode {
  return document.documentElement.dataset.density === 'comfortable' ? 'comfortable' : 'compact';
}
