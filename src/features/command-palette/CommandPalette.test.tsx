import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n';
import { CommandPalette, ShortcutHelpDialog } from './index';

afterEach(() => {
  cleanup();
});

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

describe('CommandPalette', () => {
  const stories = [
    { id: 1, ref: 42, subject: 'Implement Kanban swimlane header', statusName: 'In Progress', points: 5 },
    { id: 2, ref: 108, subject: 'Fix OCC conflict dialog layout', statusName: 'New', points: 3 },
  ];

  const projects = [
    { id: 1, slug: 'core-app', name: 'Core App' },
    { id: 2, slug: 'design-sys', name: 'Design System' },
  ];

  const filterPresets = [
    { id: 'assigned-me', label: 'Assigned to me', description: 'Quick filter' },
  ];

  it('opens immediately with data-state="open" and searches stories by #ref and title', async () => {
    const onOpenChange = vi.fn();
    const onSelectStory = vi.fn();

    render(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        stories={stories}
        projects={projects}
        currentProjectSlug="core-app"
        currentView="kanban"
        filterPresets={filterPresets}
        onSelectStory={onSelectStory}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Command Palette' });
    expect(dialog).toHaveAttribute('data-state', 'open');

    const input = screen.getByRole('combobox', { name: 'Search commands and stories' });
    expect(input).toHaveFocus();

    // Fuzzy search by #ref
    fireEvent.change(input, { target: { value: '#108' } });
    const match = await screen.findByText('Fix OCC conflict dialog layout');
    expect(match).toBeInTheDocument();
    expect(screen.queryByText('Implement Kanban swimlane header')).not.toBeInTheDocument();

    fireEvent.click(match);
    expect(onSelectStory).toHaveBeenCalledWith(stories[1]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('supports switching views, split planning, density, theme, projects, filters, and Legacy Taiga', () => {
    const onOpenChange = vi.fn();
    const onSwitchView = vi.fn();
    const onToggleSplitPlanning = vi.fn();
    const onSwitchProject = vi.fn();
    const onChangeDensity = vi.fn();
    const onToggleTheme = vi.fn();
    const onApplyFilter = vi.fn();
    const onOpenLegacy = vi.fn();

    render(
      <CommandPalette
        open
        onOpenChange={onOpenChange}
        stories={stories}
        projects={projects}
        currentProjectSlug="core-app"
        currentView="kanban"
        isSplitPlanning={false}
        density="compact"
        theme="light"
        legacyUrl="https://project.will-will.win/project/core-app/kanban"
        filterPresets={filterPresets}
        onSwitchView={onSwitchView}
        onToggleSplitPlanning={onToggleSplitPlanning}
        onSwitchProject={onSwitchProject}
        onChangeDensity={onChangeDensity}
        onToggleTheme={onToggleTheme}
        onApplyFilter={onApplyFilter}
        onOpenLegacy={onOpenLegacy}
      />
    );

    fireEvent.click(screen.getByText('Switch to Backlog'));
    expect(onSwitchView).toHaveBeenCalledWith('backlog');

    fireEvent.click(screen.getByText('Switch to split sprint planning'));
    expect(onToggleSplitPlanning).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Design System'));
    expect(onSwitchProject).toHaveBeenCalledWith(projects[1]);

    fireEvent.click(screen.getByText('Assigned to me'));
    expect(onApplyFilter).toHaveBeenCalledWith(filterPresets[0]);

    fireEvent.click(screen.getByText('Switch density to Comfortable (40px)'));
    expect(onChangeDensity).toHaveBeenCalledWith('comfortable');

    fireEvent.click(screen.getByText('Switch theme to Dark'));
    expect(onToggleTheme).toHaveBeenCalledWith('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    fireEvent.click(screen.getByText('Open in Legacy Taiga'));
    expect(onOpenLegacy).toHaveBeenCalledWith(
      'https://project.will-will.win/project/core-app/kanban'
    );
  });

  it('restores focus to the previously focused element on close', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Focus Anchor';
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <CommandPalette open onOpenChange={vi.fn()} stories={stories} />
    );

    const input = screen.getByRole('combobox', { name: 'Search commands and stories' });
    expect(input).toHaveFocus();

    rerender(<CommandPalette open={false} onOpenChange={vi.fn()} stories={stories} />);

    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });

    trigger.remove();
  });

  it('enforces 0ms open / 150ms ease-out exit and craft invariants in CSS', () => {
    const cssPath = path.resolve(__dirname, 'command-palette.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    expect(css).toMatch(/\.cp-dialog-shell\[data-state='open'\][\s\S]*?animation:\s*none/);
    expect(css).toMatch(/\.cp-dialog-shell\[data-state='closed'\][\s\S]*?150ms\s+ease-out/);
    expect(css).toContain('overscroll-behavior: contain');
    expect(css).toContain('border: 1px solid transparent');
    expect(css).toContain('@media (hover: hover)');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).not.toMatch(/transition:\s*all\b/i);
    expect(css).not.toContain('100' + 'vw');

    // Reduced-motion contract: open states must fade in, closed states must fade out
    const reducedBlockMatch = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/);
    expect(reducedBlockMatch).not.toBeNull();
    const reducedBlock = reducedBlockMatch![1];
    expect(reducedBlock).toMatch(
      /\.cp-help-shell\[data-state='open'\]\s*\{[^}]*animation-name:\s*cp-reduced-fade-in\s*;/
    );
    expect(reducedBlock).toMatch(
      /\.cp-overlay\[data-state='closed'\][\s\S]*?\.cp-dialog-shell\[data-state='closed'\][\s\S]*?\.cp-help-shell\[data-state='closed'\][\s\S]*?animation-name:\s*cp-reduced-fade-out\s*;/
    );
    expect(reducedBlock).toMatch(
      /@keyframes\s+cp-reduced-fade-in\s*\{\s*from\s*\{\s*opacity:\s*0;\s*\}\s*to\s*\{\s*opacity:\s*1;\s*\}\s*\}/
    );
    expect(reducedBlock).toMatch(
      /@keyframes\s+cp-reduced-fade-out\s*\{\s*from\s*\{\s*opacity:\s*1;\s*\}\s*to\s*\{\s*opacity:\s*0;\s*\}\s*\}/
    );
    expect(reducedBlock).not.toMatch(
      /\.cp-help-shell\[data-state='open'\][^}]*cp-reduced-fade-out/
    );

    // RTL centering contract: do not mix logical inset-inline-start: 50% with physical translateX(-50%)
    expect(css).not.toContain('inset-inline-start: 50%');
    expect(css).not.toContain('translateX(-50%)');
    expect(css).not.toContain('translate(-50%, -50%)');
  });
});

describe('ShortcutHelpDialog', () => {
  it('renders global, navigation, and row quick-edit shortcut groups and closes cleanly', () => {
    const onOpenChange = vi.fn();
    render(<ShortcutHelpDialog open onOpenChange={onOpenChange} />);

    expect(screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeInTheDocument();
    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('Navigation & Peek Dock')).toBeInTheDocument();
    expect(screen.getByText('Row Quick Edit')).toBeInTheDocument();

    expect(screen.getByText('Open command palette')).toBeInTheDocument();
    expect(screen.getByText('Collapse / expand sidebar')).toBeInTheDocument();
    expect(screen.getByText('Toggle Push-Aside Peek Dock')).toBeInTheDocument();
    expect(screen.getByText('Move to sprint (Milestone)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close keyboard shortcuts' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders localized zh-Hans group headings and shortcut labels inside I18nProvider', () => {
    const onOpenChange = vi.fn();
    render(
      <I18nProvider initialLanguage="zh-Hans">
        <ShortcutHelpDialog open onOpenChange={onOpenChange} />
      </I18nProvider>
    );

    expect(screen.getByRole('dialog', { name: '键盘快捷键' })).toBeInTheDocument();
    expect(screen.getByText('全局')).toBeInTheDocument();
    expect(screen.getByText('导航与预览侧栏')).toBeInTheDocument();
    expect(screen.getByText('当前条目快捷编辑')).toBeInTheDocument();
    expect(screen.getByText('打开命令面板')).toBeInTheDocument();
    expect(screen.getByText('折叠 / 展开侧栏')).toBeInTheDocument();
    expect(screen.getByText('切换侧边预览窗格')).toBeInTheDocument();
    expect(screen.getByText('移动到冲刺（里程碑）')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '关闭键盘快捷键' })).toBeInTheDocument();
  });
});
