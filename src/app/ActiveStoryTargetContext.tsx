import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  resolveActiveStoryTarget,
  type ActiveStoryTarget,
} from '../features/command-palette';

export interface ActiveStoryFocusState {
  hoveredRef: number | null;
  hoveredAnchor: HTMLElement | null;
  cursorRef: number | null;
  cursorAnchor: HTMLElement | null;
}

export interface ActiveStoryTargetContextValue {
  hoveredRef: number | null;
  cursorRef: number | null;
  /** Resolved active story ref with priority: hover > J/K cursor. */
  target: ActiveStoryTarget | null;
  /** DOM element anchored to the currently resolved active story target. */
  anchorEl: HTMLElement | null;
  setHoveredStory: (ref: number | null, anchorEl?: HTMLElement | null) => void;
  clearHoveredStory: (ref?: number) => void;
  setCursorStory: (ref: number | null, anchorEl?: HTMLElement | null) => void;
  resetActiveStory: () => void;
}

const INITIAL_STATE: ActiveStoryFocusState = {
  hoveredRef: null,
  hoveredAnchor: null,
  cursorRef: null,
  cursorAnchor: null,
};

const ActiveStoryTargetContext = createContext<ActiveStoryTargetContextValue | null>(null);

export interface ActiveStoryTargetProviderProps {
  children: ReactNode;
}

/**
 * Lightweight shared row-focus context tracking the currently hovered or J/K-focused
 * User Story `ref` and anchor element so single-key quick-edits (`S/A/P/M/E/Space`)
 * stay synchronized across Kanban, Backlog, and Peek Dock.
 */
export function ActiveStoryTargetProvider({ children }: ActiveStoryTargetProviderProps) {
  const [state, setState] = useState<ActiveStoryFocusState>(INITIAL_STATE);

  const setHoveredStory = useCallback((ref: number | null, anchorEl: HTMLElement | null = null) => {
    setState((prev) => ({
      ...prev,
      hoveredRef: ref,
      hoveredAnchor: ref === null ? null : anchorEl,
    }));
  }, []);

  const clearHoveredStory = useCallback((ref?: number) => {
    setState((prev) => {
      if (ref !== undefined && prev.hoveredRef !== ref) {
        return prev;
      }
      if (prev.hoveredRef === null && prev.hoveredAnchor === null) {
        return prev;
      }
      return {
        ...prev,
        hoveredRef: null,
        hoveredAnchor: null,
      };
    });
  }, []);

  const setCursorStory = useCallback((ref: number | null, anchorEl: HTMLElement | null = null) => {
    setState((prev) => ({
      ...prev,
      cursorRef: ref,
      cursorAnchor: ref === null ? null : anchorEl,
    }));
  }, []);

  const resetActiveStory = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  const target = useMemo(
    () => resolveActiveStoryTarget(state.hoveredRef, state.cursorRef),
    [state.hoveredRef, state.cursorRef]
  );

  const anchorEl = useMemo(() => {
    if (!target) return null;
    return target.source === 'hover' ? state.hoveredAnchor : state.cursorAnchor;
  }, [target, state.hoveredAnchor, state.cursorAnchor]);

  const value = useMemo<ActiveStoryTargetContextValue>(
    () => ({
      hoveredRef: state.hoveredRef,
      cursorRef: state.cursorRef,
      target,
      anchorEl,
      setHoveredStory,
      clearHoveredStory,
      setCursorStory,
      resetActiveStory,
    }),
    [
      state.hoveredRef,
      state.cursorRef,
      target,
      anchorEl,
      setHoveredStory,
      clearHoveredStory,
      setCursorStory,
      resetActiveStory,
    ]
  );

  return (
    <ActiveStoryTargetContext.Provider value={value}>
      {children}
    </ActiveStoryTargetContext.Provider>
  );
}

export function useActiveStoryTarget(): ActiveStoryTargetContextValue {
  const context = useContext(ActiveStoryTargetContext);
  if (!context) {
    throw new Error('useActiveStoryTarget must be used inside <ActiveStoryTargetProvider>');
  }
  return context;
}
