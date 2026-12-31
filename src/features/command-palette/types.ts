export type WorkspaceView = 'kanban' | 'backlog' | 'epics';

export type DensityMode = 'compact' | 'comfortable';

export type ThemeMode = 'light' | 'dark';

export type QuickEditAction = 'status' | 'assignee' | 'points' | 'sprint' | 'epic';

export type ActiveStorySource = 'hover' | 'cursor';

export interface ActiveStoryTarget {
  ref: number;
  source: ActiveStorySource;
}

export interface CommandStoryItem {
  id?: number;
  ref: number;
  subject: string;
  statusName?: string;
  points?: number | string | null;
  epicName?: string;
}

export interface CommandProjectItem {
  id: number;
  slug: string;
  name: string;
}

export interface CommandFilterPreset {
  id: string;
  label: string;
  description?: string;
  keywords?: string[];
}

export interface ShortcutDefinition {
  id: string;
  keys: readonly string[];
  displayKeys: string;
  label: string;
  group: 'global' | 'navigation' | 'quick-edit';
  requiresActiveStory?: boolean;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stories?: readonly CommandStoryItem[];
  projects?: readonly CommandProjectItem[];
  currentProjectSlug?: string;
  currentView?: WorkspaceView;
  isSplitPlanning?: boolean;
  density?: DensityMode;
  theme?: ThemeMode;
  legacyUrl?: string | null;
  filterPresets?: readonly CommandFilterPreset[];
  onSelectStory?: (story: CommandStoryItem) => void;
  onSwitchView?: (view: WorkspaceView) => void;
  onToggleSplitPlanning?: () => void;
  onSwitchProject?: (project: CommandProjectItem) => void;
  onChangeDensity?: (density: DensityMode) => void;
  onToggleTheme?: (nextTheme: ThemeMode) => void;
  onApplyFilter?: (preset: CommandFilterPreset) => void;
  onOpenLegacy?: (url: string) => void;
  onCreateStory?: () => void;
  onOpenShortcutsHelp?: () => void;
}

export interface ShortcutHelpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcuts?: readonly ShortcutDefinition[];
}

export interface UseGlobalShortcutsOptions {
  enabled?: boolean;
  visibleRefs?: readonly number[];
  cursorRef?: number | null;
  isPaletteOpen?: boolean;
  isHelpOpen?: boolean;
  isPeekOpen?: boolean;
  onOpenPalette?: () => void;
  onTogglePalette?: () => void;
  onToggleSidebar?: () => void;
  onCreateStory?: () => void;
  onFocusFilter?: () => void;
  onCursorChange?: (nextRef: number | null) => void;
  onTogglePeek?: (target: ActiveStoryTarget) => void;
  onOpenDetail?: (target: ActiveStoryTarget) => void;
  onQuickEdit?: (action: QuickEditAction, target: ActiveStoryTarget) => void;
  onToggleHelp?: () => void;
  onEscape?: () => void;
}

export interface UseGlobalShortcutsResult {
  hoveredRef: number | null;
  activeStoryTarget: ActiveStoryTarget | null;
}
