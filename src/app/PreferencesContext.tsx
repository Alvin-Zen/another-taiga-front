import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  setDensity as applyDensityToDom,
  switchThemeInstant,
  type DensityMode,
  type ThemeMode,
} from '../components/ui';

export const SIDEBAR_STORAGE_KEY = 'atf.shell.sidebarCollapsed';
export const DENSITY_STORAGE_KEY = 'atf.shell.density';
export const THEME_STORAGE_KEY = 'atf.shell.theme';

function readStorageItem(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorageItem(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function readInitialSidebarCollapsed(): boolean {
  return readStorageItem(SIDEBAR_STORAGE_KEY) === 'true';
}

function readInitialDensity(): DensityMode {
  return readStorageItem(DENSITY_STORAGE_KEY) === 'comfortable' ? 'comfortable' : 'compact';
}

function readInitialTheme(): ThemeMode {
  return readStorageItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
}

export interface PreferencesContextValue {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  density: DensityMode;
  setDensity: (density: DensityMode) => void;
  toggleDensity: () => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export interface PreferencesProviderProps {
  initialSidebarCollapsed?: boolean;
  initialDensity?: DensityMode;
  initialTheme?: ThemeMode;
  children: ReactNode;
}

export function PreferencesProvider({
  initialSidebarCollapsed,
  initialDensity,
  initialTheme,
  children,
}: PreferencesProviderProps) {
  const [sidebarCollapsed, setSidebarCollapsedState] = useState<boolean>(() =>
    initialSidebarCollapsed !== undefined
      ? initialSidebarCollapsed
      : readInitialSidebarCollapsed()
  );
  const [density, setDensityState] = useState<DensityMode>(() =>
    initialDensity !== undefined ? initialDensity : readInitialDensity()
  );
  const [theme, setThemeState] = useState<ThemeMode>(() =>
    initialTheme !== undefined ? initialTheme : readInitialTheme()
  );

  const sidebarCollapsedRef = useRef(sidebarCollapsed);
  const densityRef = useRef(density);
  const themeRef = useRef(theme);

  useEffect(() => {
    sidebarCollapsedRef.current = sidebarCollapsed;
  }, [sidebarCollapsed]);

  useEffect(() => {
    densityRef.current = density;
    applyDensityToDom(density);
  }, [density]);

  useEffect(() => {
    themeRef.current = theme;
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    sidebarCollapsedRef.current = collapsed;
    setSidebarCollapsedState(collapsed);
    writeStorageItem(SIDEBAR_STORAGE_KEY, String(collapsed));
  }, []);

  const toggleSidebar = useCallback(() => {
    const next = !sidebarCollapsedRef.current;
    sidebarCollapsedRef.current = next;
    setSidebarCollapsedState(next);
    writeStorageItem(SIDEBAR_STORAGE_KEY, String(next));
  }, []);

  const setDensity = useCallback((nextDensity: DensityMode) => {
    densityRef.current = nextDensity;
    setDensityState(nextDensity);
    writeStorageItem(DENSITY_STORAGE_KEY, nextDensity);
    applyDensityToDom(nextDensity);
  }, []);

  const toggleDensity = useCallback(() => {
    const next: DensityMode = densityRef.current === 'compact' ? 'comfortable' : 'compact';
    densityRef.current = next;
    setDensityState(next);
    writeStorageItem(DENSITY_STORAGE_KEY, next);
    applyDensityToDom(next);
  }, []);

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    themeRef.current = nextTheme;
    setThemeState(nextTheme);
    writeStorageItem(THEME_STORAGE_KEY, nextTheme);
    switchThemeInstant(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = themeRef.current === 'light' ? 'dark' : 'light';
    themeRef.current = next;
    setThemeState(next);
    writeStorageItem(THEME_STORAGE_KEY, next);
    switchThemeInstant(next);
  }, []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebar,
      density,
      setDensity,
      toggleDensity,
      theme,
      setTheme,
      toggleTheme,
    }),
    [
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebar,
      density,
      setDensity,
      toggleDensity,
      theme,
      setTheme,
      toggleTheme,
    ]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used inside <PreferencesProvider>');
  }
  return context;
}
