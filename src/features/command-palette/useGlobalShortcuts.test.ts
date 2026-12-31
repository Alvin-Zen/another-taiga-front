import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeNextCursorRef,
  isEditableTarget,
  resolveActiveStoryTarget,
  switchThemeInstant,
  useGlobalShortcuts,
} from './index';

function dispatchKey(
  target: EventTarget,
  key: string,
  init: KeyboardEventInit = {}
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe('activeStoryTarget helpers', () => {
  it('resolves hover target over cursor target', () => {
    expect(resolveActiveStoryTarget(42, 10)).toEqual({ ref: 42, source: 'hover' });
    expect(resolveActiveStoryTarget(null, 10)).toEqual({ ref: 10, source: 'cursor' });
    expect(resolveActiveStoryTarget(null, null)).toBeNull();
  });

  it('computes next and previous cursor refs with clamping', () => {
    const refs = [11, 22, 33];
    expect(computeNextCursorRef(refs, null, 'next')).toBe(11);
    expect(computeNextCursorRef(refs, null, 'prev')).toBe(33);
    expect(computeNextCursorRef(refs, 11, 'next')).toBe(22);
    expect(computeNextCursorRef(refs, 33, 'next')).toBe(33);
    expect(computeNextCursorRef(refs, 22, 'prev')).toBe(11);
    expect(computeNextCursorRef(refs, 11, 'prev')).toBe(11);
    expect(computeNextCursorRef(refs, 999, 'next')).toBe(11);
    expect(computeNextCursorRef([], 11, 'next')).toBeNull();
  });

  it('identifies editable targets including .cm-editor and [cmdk-input]', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const editableChild = document.createElement('span');
    editable.appendChild(editableChild);
    const cmdkInput = document.createElement('input');
    cmdkInput.setAttribute('cmdk-input', '');
    const combobox = document.createElement('div');
    combobox.setAttribute('role', 'combobox');
    const cmEditor = document.createElement('div');
    cmEditor.className = 'cm-editor';
    const cmLine = document.createElement('div');
    cmLine.className = 'cm-line';
    cmEditor.appendChild(cmLine);
    const plainDiv = document.createElement('div');

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(editable)).toBe(true);
    expect(isEditableTarget(editableChild)).toBe(true);
    expect(isEditableTarget(cmdkInput)).toBe(true);
    expect(isEditableTarget(combobox)).toBe(true);
    expect(isEditableTarget(cmEditor)).toBe(true);
    expect(isEditableTarget(cmLine)).toBe(true);
    expect(isEditableTarget(plainDiv)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('useGlobalShortcuts', () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    delete document.documentElement.dataset.theme;
  });

  it('handles Cmd/Ctrl+K even inside input and .cm-editor', () => {
    const onTogglePalette = vi.fn();
    renderHook(() =>
      useGlobalShortcuts({
        onTogglePalette,
      })
    );

    const input = document.createElement('input');
    document.body.appendChild(input);

    const cmEditor = document.createElement('div');
    cmEditor.className = 'cm-editor';
    document.body.appendChild(cmEditor);

    const evCtrl = dispatchKey(input, 'k', { ctrlKey: true });
    expect(evCtrl.defaultPrevented).toBe(true);
    expect(onTogglePalette).toHaveBeenCalledTimes(1);

    const evMeta = dispatchKey(cmEditor, 'K', { metaKey: true });
    expect(evMeta.defaultPrevented).toBe(true);
    expect(onTogglePalette).toHaveBeenCalledTimes(2);
  });

  it('dispatches all global shortcuts and J/K cursor movement', () => {
    const onToggleSidebar = vi.fn();
    const onCreateStory = vi.fn();
    const onFocusFilter = vi.fn();
    const onToggleHelp = vi.fn();
    const onEscape = vi.fn();
    const onCursorChange = vi.fn();

    renderHook(() =>
      useGlobalShortcuts({
        visibleRefs: [101, 102, 103],
        cursorRef: 102,
        onToggleSidebar,
        onCreateStory,
        onFocusFilter,
        onToggleHelp,
        onEscape,
        onCursorChange,
      })
    );

    dispatchKey(document.body, '[');
    expect(onToggleSidebar).toHaveBeenCalledTimes(1);

    dispatchKey(document.body, 'c');
    dispatchKey(document.body, 'C');
    expect(onCreateStory).toHaveBeenCalledTimes(2);

    dispatchKey(document.body, 'f');
    dispatchKey(document.body, '/');
    expect(onFocusFilter).toHaveBeenCalledTimes(2);

    dispatchKey(document.body, '?', { shiftKey: true });
    expect(onToggleHelp).toHaveBeenCalledTimes(1);

    dispatchKey(document.body, 'j');
    expect(onCursorChange).toHaveBeenCalledWith(103);

    dispatchKey(document.body, 'k');
    expect(onCursorChange).toHaveBeenCalledWith(101);

    dispatchKey(document.body, 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('dispatches row-level S/A/P/M/E, Space, and Enter against ActiveStoryTarget with hover priority', () => {
    const onTogglePeek = vi.fn();
    const onOpenDetail = vi.fn();
    const onQuickEdit = vi.fn();

    const card = document.createElement('div');
    card.setAttribute('data-story-ref', '77');
    document.body.appendChild(card);

    const { result } = renderHook(() =>
      useGlobalShortcuts({
        visibleRefs: [10, 77],
        cursorRef: 10,
        onTogglePeek,
        onOpenDetail,
        onQuickEdit,
      })
    );

    // Before hover: cursor ref 10
    expect(result.current.activeStoryTarget).toEqual({ ref: 10, source: 'cursor' });
    dispatchKey(document.body, 's');
    expect(onQuickEdit).toHaveBeenLastCalledWith('status', { ref: 10, source: 'cursor' });

    // Hover story 77: hover takes priority over cursor 10
    act(() => {
      fireEvent.pointerOver(card);
    });
    expect(result.current.activeStoryTarget).toEqual({ ref: 77, source: 'hover' });

    dispatchKey(document.body, ' ');
    expect(onTogglePeek).toHaveBeenCalledWith({ ref: 77, source: 'hover' });

    dispatchKey(document.body, 'Enter');
    expect(onOpenDetail).toHaveBeenCalledWith({ ref: 77, source: 'hover' });

    dispatchKey(document.body, 'a');
    expect(onQuickEdit).toHaveBeenLastCalledWith('assignee', { ref: 77, source: 'hover' });

    dispatchKey(document.body, 'p');
    expect(onQuickEdit).toHaveBeenLastCalledWith('points', { ref: 77, source: 'hover' });

    dispatchKey(document.body, 'm');
    expect(onQuickEdit).toHaveBeenLastCalledWith('sprint', { ref: 77, source: 'hover' });

    dispatchKey(document.body, 'e');
    expect(onQuickEdit).toHaveBeenLastCalledWith('epic', { ref: 77, source: 'hover' });

    // Leaving hover falls back to cursor 10
    act(() => {
      fireEvent.pointerOut(card, { relatedTarget: document.body });
    });
    expect(result.current.activeStoryTarget).toEqual({ ref: 10, source: 'cursor' });
  });

  it('silently bypasses single-key shortcuts inside inputs, textareas, selects, contenteditable, cmdk-input, and .cm-editor', () => {
    const spies = {
      onToggleSidebar: vi.fn(),
      onCreateStory: vi.fn(),
      onFocusFilter: vi.fn(),
      onCursorChange: vi.fn(),
      onTogglePeek: vi.fn(),
      onOpenDetail: vi.fn(),
      onQuickEdit: vi.fn(),
      onToggleHelp: vi.fn(),
    };

    renderHook(() =>
      useGlobalShortcuts({
        visibleRefs: [1, 2],
        cursorRef: 1,
        ...spies,
      })
    );

    const editableNodes: HTMLElement[] = [];

    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const cmdkInput = document.createElement('input');
    cmdkInput.setAttribute('cmdk-input', '');
    const cmEditor = document.createElement('div');
    cmEditor.className = 'cm-editor';
    const cmInner = document.createElement('div');
    cmInner.className = 'cm-content';
    cmEditor.appendChild(cmInner);

    document.body.append(input, textarea, select, editable, cmdkInput, cmEditor);
    editableNodes.push(input, textarea, select, editable, cmdkInput, cmInner);

    const keys = ['[', 'c', 'f', '/', 'j', 'k', ' ', 'Enter', 's', 'a', 'p', 'm', 'e', '?'];
    for (const node of editableNodes) {
      for (const key of keys) {
        dispatchKey(node, key);
      }
    }

    // Modifier chords on body must also bypass
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      for (const key of keys) {
        dispatchKey(document.body, key, mod);
      }
    }

    // IME composition must bypass
    dispatchKey(document.body, 's', { isComposing: true });

    for (const spy of Object.values(spies)) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it('does not hijack Space/Enter on native buttons or links', () => {
    const onTogglePeek = vi.fn();
    const onOpenDetail = vi.fn();
    renderHook(() =>
      useGlobalShortcuts({
        visibleRefs: [10],
        cursorRef: 10,
        onTogglePeek,
        onOpenDetail,
      })
    );

    const button = document.createElement('button');
    document.body.appendChild(button);
    dispatchKey(button, ' ');
    dispatchKey(button, 'Enter');

    const link = document.createElement('a');
    link.setAttribute('href', '#test');
    document.body.appendChild(link);
    dispatchKey(link, 'Enter');

    expect(onTogglePeek).not.toHaveBeenCalled();
    expect(onOpenDetail).not.toHaveBeenCalled();
  });

  it('suppresses background shortcuts when palette or help dialog is open', () => {
    const onCreateStory = vi.fn();
    const onEscape = vi.fn();
    renderHook(() =>
      useGlobalShortcuts({
        isPaletteOpen: true,
        onCreateStory,
        onEscape,
      })
    );

    dispatchKey(document.body, 'c');
    dispatchKey(document.body, 'Escape');
    expect(onCreateStory).not.toHaveBeenCalled();
    expect(onEscape).not.toHaveBeenCalled();
  });

  it('ignores Escape and single-key shortcuts when event.defaultPrevented is already true', () => {
    const onEscape = vi.fn();
    const onCreateStory = vi.fn();
    const onQuickEdit = vi.fn();
    const onTogglePalette = vi.fn();

    renderHook(() =>
      useGlobalShortcuts({
        visibleRefs: [10],
        cursorRef: 10,
        onEscape,
        onCreateStory,
        onQuickEdit,
        onTogglePalette,
      })
    );

    const inner = document.createElement('div');
    document.body.appendChild(inner);

    const consume = (event: Event) => {
      event.preventDefault();
    };
    inner.addEventListener('keydown', consume);

    const escapeEvent = dispatchKey(inner, 'Escape');
    expect(escapeEvent.defaultPrevented).toBe(true);
    dispatchKey(inner, 'c');
    dispatchKey(inner, 's');

    expect(onEscape).not.toHaveBeenCalled();
    expect(onCreateStory).not.toHaveBeenCalled();
    expect(onQuickEdit).not.toHaveBeenCalled();

    // Cmd/Ctrl+K remains globally accessible even if an inner handler prevented default
    dispatchKey(inner, 'k', { ctrlKey: true });
    expect(onTogglePalette).toHaveBeenCalledTimes(1);
  });

  it('suppresses Escape and single-key shortcuts when focus is inside dialog, alertdialog, menu, or listbox roles', () => {
    const onEscape = vi.fn();
    const onCreateStory = vi.fn();
    const onQuickEdit = vi.fn();
    const onToggleHelp = vi.fn();

    renderHook(() =>
      useGlobalShortcuts({
        visibleRefs: [10],
        cursorRef: 10,
        onEscape,
        onCreateStory,
        onQuickEdit,
        onToggleHelp,
      })
    );

    for (const role of ['dialog', 'alertdialog', 'menu', 'listbox']) {
      const container = document.createElement('div');
      container.setAttribute('role', role);
      const child = document.createElement('span');
      container.appendChild(child);
      document.body.appendChild(container);

      dispatchKey(child, 'Escape');
      dispatchKey(child, 'c');
      dispatchKey(child, 's');
      dispatchKey(child, '?', { shiftKey: true });
    }

    expect(onEscape).not.toHaveBeenCalled();
    expect(onCreateStory).not.toHaveBeenCalled();
    expect(onQuickEdit).not.toHaveBeenCalled();
    expect(onToggleHelp).not.toHaveBeenCalled();
  });
});

describe('switchThemeInstant', () => {
  afterEach(() => {
    delete document.documentElement.dataset.theme;
  });

  it('sets data-theme atomically', () => {
    switchThemeInstant('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    switchThemeInstant('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
