import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PEEK_DOCK_MIN_WIDTH,
  PEEK_DOCK_STORAGE_KEY,
  PeekDock,
  clampPeekWidth,
  getAdjacentPeekRef,
  getMaxPeekWidth,
} from './index';

function mockViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => {
      const matchMax = /max-width:\s*(\d+)px/.exec(query);
      const maxWidth = matchMax ? Number.parseInt(matchMax[1], 10) : Infinity;
      return {
        matches: width <= maxWidth,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    },
  });
}

describe('peekDockWidth helpers', () => {
  it('clamps width strictly between 420px and 55% of container width', () => {
    expect(getMaxPeekWidth(1400)).toBe(770);
    expect(clampPeekWidth(200, 1400)).toBe(PEEK_DOCK_MIN_WIDTH);
    expect(clampPeekWidth(900, 1400)).toBe(770);
    expect(clampPeekWidth(540, 1400)).toBe(540);
    // Floor at 420 even if container is narrow
    expect(getMaxPeekWidth(600)).toBe(PEEK_DOCK_MIN_WIDTH);
  });

  it('computes adjacent story refs for J/K traversal', () => {
    const refs = [10, 20, 30];
    expect(getAdjacentPeekRef(refs, 10, 'next')).toBe(20);
    expect(getAdjacentPeekRef(refs, 30, 'next')).toBeNull();
    expect(getAdjacentPeekRef(refs, 20, 'prev')).toBe(10);
    expect(getAdjacentPeekRef(refs, 10, 'prev')).toBeNull();
    expect(getAdjacentPeekRef(refs, 99, 'next')).toBe(10);
    expect(getAdjacentPeekRef([], 10, 'next')).toBeNull();
  });
});

describe('PeekDock integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockViewportWidth(1440);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders Push-Aside split dock on desktop (>= 1024px) with keyboard resize & persistence', () => {
    render(
      <div style={{ display: 'flex', width: 1400 }}>
        <main style={{ flex: '1 1 0%', minWidth: 0 }}>Board</main>
        <PeekDock
          projectSlug="demo"
          peekRef={42}
          legacyUrl="https://project.will-will.win/project/demo/us/42"
          locale="en"
          visibleStoryRefs={[41, 42, 43]}
          onClose={vi.fn()}
          initialWidth={480}
        />
      </div>
    );

    const aside = screen.getByRole('complementary', { name: /Peek Dock #42/i });
    expect(aside).toHaveAttribute('data-overlay', 'false');
    expect(aside).toHaveStyle({ '--peek-dock-w': '480px' });

    const separator = screen.getByRole('separator', { name: /Resize Peek Dock width/i });
    expect(separator).toHaveAttribute('aria-orientation', 'vertical');
    expect(separator).toHaveAttribute('aria-valuemin', '420');

    // Keyboard ArrowLeft widens the right-docked panel in LTR
    fireEvent.keyDown(separator, { key: 'ArrowLeft' });
    expect(separator).toHaveAttribute('aria-valuenow', '504');
    expect(window.localStorage.getItem(PEEK_DOCK_STORAGE_KEY)).toBe('504');

    // Shift+ArrowRight narrows by 64px, clamped at 420
    fireEvent.keyDown(separator, { key: 'ArrowRight', shiftKey: true });
    expect(separator).toHaveAttribute('aria-valuenow', '440');

    fireEvent.keyDown(separator, { key: 'Home' });
    expect(separator).toHaveAttribute('aria-valuenow', '420');
  });

  it('toggles data-resizing="true" during pointer drag for 0ms lag and persists on pointerup', () => {
    render(
      <PeekDock
        projectSlug="demo"
        peekRef={42}
        legacyUrl="https://project.will-will.win/project/demo/us/42"
        locale="en"
        onClose={vi.fn()}
        initialWidth={480}
      />
    );

    const aside = screen.getByRole('complementary');
    const separator = screen.getByRole('separator');

    act(() => {
      separator.dispatchEvent(
        new MouseEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 900,
        })
      );
    });
    expect(aside).toHaveAttribute('data-resizing', 'true');

    // Drag left by 80px -> width increases from 480 to 560
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 820 }));
    });
    expect(separator).toHaveAttribute('aria-valuenow', '560');

    act(() => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 820 }));
    });
    expect(aside).toHaveAttribute('data-resizing', 'false');
    expect(window.localStorage.getItem(PEEK_DOCK_STORAGE_KEY)).toBe('560');
  });

  it('degrades to modal overlay drawer on narrow viewports (< 1024px)', () => {
    mockViewportWidth(768);
    render(
      <PeekDock
        projectSlug="demo"
        peekRef={7}
        legacyUrl="https://project.will-will.win/project/demo/us/7"
        locale="en"
        onClose={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog', { name: /Peek Dock #7/i });
    expect(dialog).toHaveAttribute('data-overlay', 'true');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  });

  it('supports J/K instant traversal, Promote to Full Page, and Space/Esc focus restoration', async () => {
    const onNavigatePeek = vi.fn();
    const onPromoteToFullPage = vi.fn();
    const onClose = vi.fn();

    render(
      <div>
        <button type="button" data-story-ref="42">
          Card #42
        </button>
        <PeekDock
          projectSlug="demo"
          peekRef={42}
          legacyUrl="https://project.will-will.win/project/demo/us/42"
          locale="en"
          visibleStoryRefs={[41, 42, 43]}
          onNavigatePeek={onNavigatePeek}
          onPromoteToFullPage={onPromoteToFullPage}
          onClose={onClose}
        />
      </div>
    );

    const triggerBtn = screen.getByRole('button', { name: 'Card #42' });

    fireEvent.keyDown(window, { key: 'j' });
    expect(onNavigatePeek).toHaveBeenCalledWith(43);

    fireEvent.keyDown(window, { key: 'k' });
    expect(onNavigatePeek).toHaveBeenCalledWith(41);

    fireEvent.click(screen.getByRole('button', { name: /Promote to Full Page/i }));
    expect(onPromoteToFullPage).toHaveBeenCalledWith(42);

    // Space closes and restores focus to trigger card
    fireEvent.keyDown(window, { key: ' ' });
    expect(onClose).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(document.activeElement).toBe(triggerBtn);

    // Esc also closes and restores focus
    triggerBtn.blur();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    expect(document.activeElement).toBe(triggerBtn);
  });

  it('silently bypasses J/K/Space shortcuts when focused inside an input', () => {
    const onNavigatePeek = vi.fn();
    const onClose = vi.fn();

    render(
      <PeekDock
        projectSlug="demo"
        peekRef={42}
        legacyUrl="https://project.will-will.win/project/demo/us/42"
        locale="en"
        visibleStoryRefs={[41, 42, 43]}
        onNavigatePeek={onNavigatePeek}
        onClose={onClose}
      >
        <input aria-label="Story title" defaultValue="Test" />
      </PeekDock>
    );

    const input = screen.getByRole('textbox', { name: 'Story title' });
    input.focus();
    fireEvent.keyDown(input, { key: 'j' });
    fireEvent.keyDown(input, { key: 'k' });
    fireEvent.keyDown(input, { key: ' ' });

    expect(onNavigatePeek).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not close on Space when focused on native buttons, links, or interactive ARIA roles', () => {
    const onClose = vi.fn();

    render(
      <PeekDock
        projectSlug="demo"
        peekRef={42}
        legacyUrl="https://project.will-will.win/project/demo/us/42"
        locale="en"
        visibleStoryRefs={[41, 42, 43]}
        onNavigatePeek={vi.fn()}
        onPromoteToFullPage={vi.fn()}
        onClose={onClose}
      >
        <div>
          <button type="button">Inner action</button>
          <a href="#details">Details link</a>
          <div role="menuitem" tabIndex={0}>
            Menu item
          </div>
          <div role="option" tabIndex={0} aria-selected="false">
            Option item
          </div>
          <div role="tab" tabIndex={0} aria-selected="true">
            Tab item
          </div>
        </div>
      </PeekDock>
    );

    const targets = [
      screen.getByRole('button', { name: /Promote to Full Page/i }),
      screen.getByRole('button', { name: /Previous story/i }),
      screen.getByRole('button', { name: 'Inner action' }),
      screen.getByRole('link', { name: 'Details link' }),
      screen.getByRole('menuitem', { name: 'Menu item' }),
      screen.getByRole('option', { name: 'Option item' }),
      screen.getByRole('tab', { name: 'Tab item' }),
    ];

    for (const target of targets) {
      target.focus();
      fireEvent.keyDown(target, { key: ' ' });
    }

    expect(onClose).not.toHaveBeenCalled();
  });

  it('bypasses Escape/J/K/Space during IME composition and inside external dialogs/alertdialogs', () => {
    const onNavigatePeek = vi.fn();
    const onClose = vi.fn();

    render(
      <div>
        <div role="dialog" aria-label="Command palette">
          <button type="button">Palette action</button>
        </div>
        <div role="alertdialog" aria-label="OCC conflict">
          <button type="button">Resolve conflict</button>
        </div>
        <PeekDock
          projectSlug="demo"
          peekRef={42}
          legacyUrl="https://project.will-will.win/project/demo/us/42"
          locale="en"
          visibleStoryRefs={[41, 42, 43]}
          onNavigatePeek={onNavigatePeek}
          onClose={onClose}
        />
      </div>
    );

    // IME composing ignores all dock shortcuts
    for (const key of ['Escape', 'j', 'k', ' ']) {
      fireEvent.keyDown(window, { key, isComposing: true });
    }

    // External dialog / alertdialog traps all dock shortcuts
    const paletteBtn = screen.getByRole('button', { name: 'Palette action' });
    paletteBtn.focus();
    for (const key of ['Escape', 'j', 'k', ' ']) {
      fireEvent.keyDown(paletteBtn, { key });
    }

    const occBtn = screen.getByRole('button', { name: 'Resolve conflict' });
    occBtn.focus();
    for (const key of ['Escape', 'j', 'k', ' ']) {
      fireEvent.keyDown(occBtn, { key });
    }

    expect(onNavigatePeek).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('still allows Escape/J/K/Space inside narrow-mode PeekDock own role="dialog"', () => {
    mockViewportWidth(768);
    const onNavigatePeek = vi.fn();
    const onClose = vi.fn();

    render(
      <PeekDock
        projectSlug="demo"
        peekRef={42}
        legacyUrl="https://project.will-will.win/project/demo/us/42"
        locale="en"
        visibleStoryRefs={[41, 42, 43]}
        onNavigatePeek={onNavigatePeek}
        onClose={onClose}
      >
        <div data-testid="dock-body-text" tabIndex={-1}>
          Body content
        </div>
      </PeekDock>
    );

    const bodyText = screen.getByTestId('dock-body-text');
    bodyText.focus();
    fireEvent.keyDown(bodyText, { key: 'j' });
    expect(onNavigatePeek).toHaveBeenCalledWith(43);

    fireEvent.keyDown(bodyText, { key: ' ' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(bodyText, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('skips [data-story-ref] nodes inside the Dock itself when restoring focus on close', async () => {
    const onClose = vi.fn();

    render(
      <div>
        <PeekDock
          projectSlug="demo"
          peekRef={42}
          legacyUrl="https://project.will-will.win/project/demo/us/42"
          locale="en"
          onClose={onClose}
        >
          <article data-story-ref="42" tabIndex={-1} data-testid="inner-story-panel">
            Inner detail panel
          </article>
        </PeekDock>
        <button type="button" data-story-ref="42" data-testid="board-card">
          Board card #42
        </button>
      </div>
    );

    const boardCard = screen.getByTestId('board-card');
    const innerPanel = screen.getByTestId('inner-story-panel');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(document.activeElement).toBe(boardCard);
    expect(document.activeElement).not.toBe(innerPanel);
  });
});
