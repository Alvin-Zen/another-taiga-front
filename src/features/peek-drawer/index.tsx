export { PeekDock, type PeekDockProps } from './PeekDock';
export {
  PEEK_DOCK_DEFAULT_WIDTH,
  PEEK_DOCK_DESKTOP_BREAKPOINT,
  PEEK_DOCK_MAX_RATIO,
  PEEK_DOCK_MIN_WIDTH,
  PEEK_DOCK_STORAGE_KEY,
  clampPeekWidth,
  getAdjacentPeekRef,
  getMaxPeekWidth,
  readStoredPeekWidth,
  writeStoredPeekWidth,
} from './peekDockWidth';

// Backward-compatible export for AppShell / existing callers.
export { PeekDock as PeekDrawerStub, type PeekDockProps as PeekDrawerStubProps } from './PeekDock';
export { PeekDock as default } from './PeekDock';
