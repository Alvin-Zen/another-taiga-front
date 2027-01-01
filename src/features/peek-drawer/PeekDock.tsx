import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Maximize2,
  X,
} from 'lucide-react';
import { Button, Icon } from '../../components/ui';
import { isEditableTarget, isNativeInteractiveControl } from '../command-palette';
import { type SupportedLocale, t } from '../../i18n';
import {
  PEEK_DOCK_DEFAULT_WIDTH,
  PEEK_DOCK_DESKTOP_BREAKPOINT,
  PEEK_DOCK_MIN_WIDTH,
  clampPeekWidth,
  getAdjacentPeekRef,
  getMaxPeekWidth,
  readStoredPeekWidth,
  writeStoredPeekWidth,
} from './peekDockWidth';
import './peek-dock.css';

export interface PeekDockProps {
  projectSlug: string;
  peekRef: number;
  /** Entity kind being previewed in the dock (defaults to `'us'`). */
  peekKind?: 'us' | 'epic' | 'issue';
  legacyUrl: string | null;
  locale: SupportedLocale;
  /** Visible story refs in current view order for `J`/`K` traversal (0ms instant swap). */
  visibleStoryRefs?: readonly number[];
  /** Optional explicit trigger element to restore focus to on close. */
  triggerElement?: HTMLElement | null;
  /** Optional callback to promote current peeked story to `/project/$slug/us/$ref`. */
  onPromoteToFullPage?: (storyRef: number) => void;
  /** Optional callback to switch the peeked story ref (used by `J`/`K` and Prev/Next buttons). */
  onNavigatePeek?: (nextStoryRef: number) => void;
  /** Called on close (`Space`, `Esc`, close button, or overlay backdrop click). */
  onClose: () => void;
  /** Optional custom detail content (e.g. `<StoryDetailPanel mode="peek" />`). */
  children?: ReactNode;
  /** Optional reading direction override (defaults to document `dir`). */
  dir?: 'ltr' | 'rtl';
  /** Optional controlled initial width override for tests. */
  initialWidth?: number;
}

function useIsNarrowViewport(breakpoint = PEEK_DOCK_DESKTOP_BREAKPOINT): boolean {
  const [isNarrow, setIsNarrow] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches;
    }
    return window.innerWidth > 0 && window.innerWidth < breakpoint;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
      const handleChange = () => setIsNarrow(mql.matches);
      handleChange();
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleChange);
        return () => mql.removeEventListener('change', handleChange);
      }
      mql.addListener(handleChange);
      return () => mql.removeListener(handleChange);
    }

    const handleResize = () => {
      setIsNarrow(window.innerWidth > 0 && window.innerWidth < breakpoint);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [breakpoint]);

  return isNarrow;
}

function getContainerWidth(el: HTMLElement | null): number {
  const parentWidth = el?.parentElement?.clientWidth;
  if (typeof parentWidth === 'number' && parentWidth > 0) return parentWidth;
  if (typeof window !== 'undefined' && window.innerWidth > 0) return window.innerWidth;
  return 1280;
}

function resolveDocumentDir(explicitDir?: 'ltr' | 'rtl'): 'ltr' | 'rtl' {
  if (explicitDir) return explicitDir;
  if (typeof document !== 'undefined' && document.documentElement.dir === 'rtl') {
    return 'rtl';
  }
  return 'ltr';
}

function findTriggerElement(
  ref: number,
  kind: 'us' | 'epic' | 'issue',
  excludeContainer?: HTMLElement | null
): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const attr =
    kind === 'epic' ? 'data-epic-ref' : kind === 'issue' ? 'data-issue-ref' : 'data-story-ref';
  const candidates = document.querySelectorAll<HTMLElement>(`[${attr}="${ref}"]`);
  for (const candidate of candidates) {
    if (excludeContainer && excludeContainer.contains(candidate)) {
      continue;
    }
    return candidate;
  }
  return null;
}

function isSpaceInteractiveTarget(target: EventTarget | null): boolean {
  if (isNativeInteractiveControl(target)) return true;
  if (!(target instanceof Element) || typeof target.closest !== 'function') return false;
  return Boolean(
    target.closest(
      '[role="option"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitemcheckbox"], [role="menuitemradio"]'
    )
  );
}

function isInsideExternalDialog(target: EventTarget | null, ownDock: HTMLElement | null): boolean {
  const candidates: (Element | null)[] = [];
  if (target instanceof Element) candidates.push(target);
  if (typeof document !== 'undefined' && document.activeElement instanceof Element) {
    candidates.push(document.activeElement);
  }
  for (const el of candidates) {
    if (!el || typeof el.closest !== 'function') continue;
    const dialog = el.closest('[role="dialog"], [role="alertdialog"]');
    if (dialog && dialog !== ownDock) {
      return true;
    }
  }
  return false;
}

/**
 * Push-Aside Resizable Peek Dock (`?peek=us-<ref>`, `DESIGN.md §5, §7.3`).
 * - Desktop (`>= 1024px`): pushes main stage aside without overlapping rightmost Kanban column.
 * - Resizable width clamped to `420px ~ 55%` via pointer drag or keyboard arrows, persisted to `localStorage`.
 * - Narrow viewports (`< 1024px`): automatically degrades to a modal overlay drawer (`overscroll-behavior: contain`).
 * - Keyboard: `J`/`K` switch cards instantly (`0ms`); `Space`/`Esc` close and restore focus to trigger element.
 */
export function PeekDock({
  projectSlug,
  peekRef,
  peekKind = 'us',
  legacyUrl,
  locale,
  visibleStoryRefs = [],
  triggerElement,
  onPromoteToFullPage,
  onNavigatePeek,
  onClose,
  children,
  dir,
  initialWidth,
}: PeekDockProps) {
  const isNarrow = useIsNarrowViewport();
  const dockRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const latestWidthRef = useRef<number>(initialWidth ?? readStoredPeekWidth(PEEK_DOCK_DEFAULT_WIDTH));
  const dragStateRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const [dockWidth, setDockWidth] = useState<number>(() =>
    initialWidth !== undefined ? initialWidth : readStoredPeekWidth(PEEK_DOCK_DEFAULT_WIDTH)
  );
  const [isResizing, setIsResizing] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  // Capture trigger element on initial mount for exact focus restoration on close
  useEffect(() => {
    if (triggerElement) {
      triggerRef.current = triggerElement;
      return;
    }
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      triggerRef.current = active;
    } else {
      triggerRef.current = findTriggerElement(peekRef, peekKind, dockRef.current);
    }
    // Intentionally capture once when dock mounts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep latest trigger updated if the user navigated to a different item with J/K
  useEffect(() => {
    const matchingCard = findTriggerElement(peekRef, peekKind, dockRef.current);
    if (matchingCard) {
      triggerRef.current = matchingCard;
    }
  }, [peekKind, peekRef]);

  const restoreFocusAndClose = useCallback(() => {
    const targetToRestore =
      (triggerRef.current && triggerRef.current.isConnected ? triggerRef.current : null) ??
      findTriggerElement(peekRef, peekKind, dockRef.current);
    onClose();
    if (targetToRestore) {
      queueMicrotask(() => {
        if (targetToRestore.isConnected) {
          targetToRestore.focus();
        }
      });
    }
  }, [onClose, peekKind, peekRef]);

  const currentIndex = visibleStoryRefs.indexOf(peekRef);
  const prevRef = getAdjacentPeekRef(visibleStoryRefs, peekRef, 'prev');
  const nextRef = getAdjacentPeekRef(visibleStoryRefs, peekRef, 'next');

  const handleNavigate = useCallback(
    (direction: 'next' | 'prev') => {
      if (!onNavigatePeek) return;
      const targetRef = getAdjacentPeekRef(visibleStoryRefs, peekRef, direction);
      if (targetRef === null) return;
      onNavigatePeek(targetRef);
      setAnnouncement(`#${targetRef}`);
    },
    [onNavigatePeek, peekRef, visibleStoryRefs]
  );

  // Global J / K / Space / Esc shortcuts while Peek Dock is open
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.defaultPrevented) return;
      if (isInsideExternalDialog(event.target, dockRef.current)) return;

      const key = event.key;

      if (key === 'Escape') {
        // Respect inner popovers/menus/dialogs that should close before the dock
        const activeEl = document.activeElement;
        if (activeEl instanceof HTMLElement) {
          const openPopup = activeEl.closest(
            '[data-radix-popper-content-wrapper], [role="listbox"], [role="menu"]'
          );
          if (openPopup) return;
        }
        event.preventDefault();
        restoreFocusAndClose();
        return;
      }

      if (isEditableTarget(event.target)) return;

      if (key === ' ') {
        if (isSpaceInteractiveTarget(event.target)) return;
        event.preventDefault();
        restoreFocusAndClose();
        return;
      }

      const lower = key.toLowerCase();
      if (lower === 'j') {
        if (onNavigatePeek && nextRef !== null) {
          event.preventDefault();
          handleNavigate('next');
        }
        return;
      }
      if (lower === 'k') {
        if (onNavigatePeek && prevRef !== null) {
          event.preventDefault();
          handleNavigate('prev');
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNavigate, nextRef, onNavigatePeek, prevRef, restoreFocusAndClose]);

  // Pointer drag resizing (0ms transition while dragging)
  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (isNarrow) return;
      if (typeof event.button === 'number' && event.button !== 0) return;
      event.preventDefault();

      const containerWidth = getContainerWidth(dockRef.current);
      const startWidth = clampPeekWidth(latestWidthRef.current, containerWidth);
      dragStateRef.current = {
        startX: event.clientX,
        startWidth,
      };
      setIsResizing(true);
      if (typeof event.pointerId === 'number') {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
    },
    [isNarrow]
  );

  useEffect(() => {
    if (!isResizing) return undefined;

    function handlePointerMove(event: PointerEvent) {
      const drag = dragStateRef.current;
      if (!drag) return;
      const effectiveDir = resolveDocumentDir(dir);
      const deltaX = drag.startX - event.clientX;
      const directedDelta = effectiveDir === 'rtl' ? -deltaX : deltaX;
      const containerWidth = getContainerWidth(dockRef.current);
      const nextWidth = clampPeekWidth(drag.startWidth + directedDelta, containerWidth);
      latestWidthRef.current = nextWidth;
      setDockWidth(nextWidth);
    }

    function handlePointerUp() {
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      setIsResizing(false);
      writeStoredPeekWidth(latestWidthRef.current);
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dir, isResizing]);

  // Keyboard resize on separator handle
  const handleSeparatorKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (isNarrow) return;
      const step = event.shiftKey ? 64 : 24;
      const effectiveDir = resolveDocumentDir(dir);
      const containerWidth = getContainerWidth(dockRef.current);
      let nextWidth: number | null = null;

      if (event.key === 'ArrowLeft') {
        const delta = effectiveDir === 'rtl' ? -step : step;
        nextWidth = clampPeekWidth(latestWidthRef.current + delta, containerWidth);
      } else if (event.key === 'ArrowRight') {
        const delta = effectiveDir === 'rtl' ? step : -step;
        nextWidth = clampPeekWidth(latestWidthRef.current + delta, containerWidth);
      } else if (event.key === 'Home') {
        nextWidth = PEEK_DOCK_MIN_WIDTH;
      } else if (event.key === 'End') {
        nextWidth = getMaxPeekWidth(containerWidth);
      }

      if (nextWidth !== null) {
        event.preventDefault();
        latestWidthRef.current = nextWidth;
        setDockWidth(nextWidth);
        writeStoredPeekWidth(nextWidth);
        setAnnouncement(`${nextWidth}px`);
      }
    },
    [dir, isNarrow]
  );

  const containerWidth = getContainerWidth(dockRef.current);
  const clampedWidth = clampPeekWidth(dockWidth, containerWidth);
  const maxAllowedWidth = getMaxPeekWidth(containerWidth);

  const dockStyle = isNarrow
    ? undefined
    : ({ '--peek-dock-w': `${clampedWidth}px` } as CSSProperties);

  const isZh = locale === 'zh';
  const isEpic = peekKind === 'epic';
  const isIssue = peekKind === 'issue';
  const promoteLabel = isZh ? '展开为完整页面' : 'Promote to Full Page';
  const prevLabel = isEpic
    ? isZh
      ? '上一条史诗 (K)'
      : 'Previous epic (K)'
    : isIssue
      ? isZh
        ? '上一条问题 (K)'
        : 'Previous issue (K)'
      : isZh
        ? '上一张卡片 (K)'
        : 'Previous story (K)';
  const nextLabel = isEpic
    ? isZh
      ? '下一条史诗 (J)'
      : 'Next epic (J)'
    : isIssue
      ? isZh
        ? '下一条问题 (J)'
        : 'Next issue (J)'
      : isZh
        ? '下一张卡片 (J)'
        : 'Next story (J)';
  const resizeLabel = isZh ? '调整侧边预览宽度' : 'Resize Peek Dock width';
  const fullPagePath = isIssue
    ? `/project/${projectSlug}/issue/${peekRef}`
    : `/project/${projectSlug}/us/${peekRef}`;
  const refPrefix = isEpic
    ? isZh
      ? '史诗 #'
      : 'Epic #'
    : isIssue
      ? isZh
        ? '问题 #'
        : 'Issue #'
      : '#';

  const dockContent = (
    <aside
      ref={dockRef}
      className="peek-dock"
      data-overlay={isNarrow ? 'true' : 'false'}
      data-resizing={isResizing ? 'true' : 'false'}
      data-peek-ref={peekRef}
      data-peek-kind={peekKind}
      style={dockStyle}
      role={isNarrow ? 'dialog' : 'complementary'}
      aria-modal={isNarrow ? true : undefined}
      aria-label={`${t(locale, 'stubPeekTitle')} ${refPrefix}${peekRef}`}
    >
      {!isNarrow && (
        <div
          className="peek-dock-resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeLabel}
          aria-valuemin={PEEK_DOCK_MIN_WIDTH}
          aria-valuemax={maxAllowedWidth}
          aria-valuenow={clampedWidth}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onKeyDown={handleSeparatorKeyDown}
        />
      )}

      <div className="peek-dock-inner">
        <header className="peek-dock-header">
          <div className="peek-dock-header-leading">
            <span className="peek-dock-ref tabular-nums">
              {projectSlug} · {refPrefix}{peekRef}
            </span>

            {visibleStoryRefs.length > 0 && (
              <div className="peek-dock-nav-group">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleNavigate('prev')}
                  disabled={!onNavigatePeek || prevRef === null}
                  aria-label={prevLabel}
                  title={prevLabel}
                >
                  <Icon icon={ChevronUp} size={14} textWeight={500} />
                </Button>
                <span className="peek-dock-pos tabular-nums">
                  {currentIndex >= 0 ? `${currentIndex + 1} / ${visibleStoryRefs.length}` : `— / ${visibleStoryRefs.length}`}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleNavigate('next')}
                  disabled={!onNavigatePeek || nextRef === null}
                  aria-label={nextLabel}
                  title={nextLabel}
                >
                  <Icon icon={ChevronDown} size={14} textWeight={500} />
                </Button>
              </div>
            )}
          </div>

          <div className="peek-dock-header-actions">
            {!isEpic &&
              (onPromoteToFullPage ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onPromoteToFullPage(peekRef)}
                  leadingIcon={<Icon icon={Maximize2} size={13} textWeight={500} />}
                  aria-label={promoteLabel}
                  title={promoteLabel}
                >
                  <span>{promoteLabel}</span>
                </Button>
              ) : (
                <a
                  href={fullPagePath}
                  className="ui-btn"
                  data-variant="ghost"
                  data-size="sm"
                  data-leading-icon="true"
                  aria-label={promoteLabel}
                  title={promoteLabel}
                >
                  <Icon icon={Maximize2} size={13} textWeight={500} />
                  <span>{promoteLabel}</span>
                </a>
              ))}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={restoreFocusAndClose}
              aria-label={t(locale, 'closePeek')}
              title={`${t(locale, 'closePeek')} (Esc)`}
            >
              <Icon icon={X} size={14} textWeight={500} />
            </Button>
          </div>
        </header>

        <div className="peek-dock-body scroll-contain">
          {children ?? (
            <div className="peek-dock-placeholder">
              <h2 className="peek-dock-placeholder-title tabular-nums">
                {isEpic ? (isZh ? '史诗' : 'Epic') : t(locale, 'stubStoryTitle')} #{peekRef}
              </h2>
              <div className="peek-dock-placeholder-meta tabular-nums">
                <span>
                  <code>?peek={peekKind}-{peekRef}</code>
                </span>
                <span>·</span>
                <span>{isNarrow ? 'Overlay Drawer' : `${clampedWidth}px Push-Aside`}</span>
              </div>
              {legacyUrl && (
                <div className="peek-dock-placeholder-actions">
                  <a
                    href={legacyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-btn"
                    data-variant="secondary"
                    data-size="sm"
                  >
                    <span>{t(locale, 'openLegacyTaiga')}</span>
                    <Icon icon={ExternalLink} size={13} textWeight={500} directional />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="peek-dock-sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
      </div>
    </aside>
  );

  if (isNarrow) {
    return (
      <>
        <div
          className="peek-dock-backdrop"
          aria-hidden="true"
          onClick={restoreFocusAndClose}
        />
        {dockContent}
      </>
    );
  }

  return dockContent;
}

export default PeekDock;
