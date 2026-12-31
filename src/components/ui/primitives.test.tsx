import { fireEvent, render, screen, within } from '@testing-library/react';
import { ArrowRight, Star } from 'lucide-react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Avatar } from './Avatar';
import { Button } from './Button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './Dialog';
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from './Drawer';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './DropdownMenu';
import { Icon } from './Icon';
import { OccConflictDialog } from './OccConflictDialog';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './Select';

beforeAll(() => {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

describe('<Button />', () => {
  it('marks icon sides for 2px optical padding reduction and supports static opt-out', () => {
    const { rerender } = render(
      <Button leadingIcon={<Icon icon={Star} size={14} />}>Save</Button>
    );
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveClass('ui-btn');
    expect(btn).toHaveAttribute('data-leading-icon', 'true');
    expect(btn).not.toHaveAttribute('data-trailing-icon');
    expect(btn).not.toHaveAttribute('data-static');

    rerender(
      <Button trailingIcon={<Icon icon={ArrowRight} size={14} directional />} static>
        Next
      </Button>
    );
    const nextBtn = screen.getByRole('button', { name: 'Next' });
    expect(nextBtn).toHaveAttribute('data-trailing-icon', 'true');
    expect(nextBtn).toHaveAttribute('data-static', 'true');
  });
});

describe('<Icon />', () => {
  it('uses currentColor, absoluteStrokeWidth scaling, active fill toggle, and RTL mirror', () => {
    const { container, rerender } = render(
      <Icon icon={ArrowRight} size={16} textWeight={400} directional />
    );
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('fill', 'none');
    expect(svg).toHaveClass('rtl:-scale-x-100', 'shrink-0');
    // Lucide applies absoluteStrokeWidth by scaling strokeWidth against the 24px viewBox: (1.5 * 24) / 16 = 2.25
    expect(Number(svg?.getAttribute('stroke-width'))).toBeCloseTo(2.25, 2);

    rerender(<Icon icon={Star} size={24} textWeight={700} active />);
    const activeSvg = container.querySelector('svg');
    expect(activeSvg).toHaveAttribute('fill', 'currentColor');
    expect(Number(activeSvg?.getAttribute('stroke-width'))).toBeCloseTo(2.5, 2);
    expect(activeSvg).not.toHaveClass('rtl:-scale-x-100');
  });
});

describe('<Avatar />', () => {
  it('renders inset media outline and falls back to initials when image fails', () => {
    const { container } = render(
      <Avatar name="Ada Lovelace" src="https://example.invalid/avatar.png" />
    );
    const avatar = container.querySelector('[data-avatar="true"]') as HTMLElement;
    expect(avatar).toHaveClass('media-outline', 'shrink-0');

    const img = screen.getByRole('img', { name: 'Ada Lovelace' });
    fireEvent.error(img);
    expect(screen.getByRole('img', { name: 'Ada Lovelace' })).toHaveTextContent('AL');
  });
});

describe('zero-latency floating overlays', () => {
  it('renders PopoverContent with zero-latency marker and scroll containment', () => {
    render(
      <Popover defaultOpen>
        <PopoverTrigger asChild>
          <Button>Filter</Button>
        </PopoverTrigger>
        <PopoverContent portal={false}>Popover body</PopoverContent>
      </Popover>
    );
    const content = screen.getByText('Popover body');
    expect(content).toHaveAttribute('data-zero-latency', 'true');
    expect(content).toHaveAttribute('data-state', 'open');
    expect(content).toHaveClass('ui-popover-content', 'scroll-contain');
  });

  it('renders DropdownMenuContent with zero-latency marker and scroll containment', () => {
    render(
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger asChild>
          <Button>Actions</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent portal={false}>
          <DropdownMenuItem>Duplicate</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('data-zero-latency', 'true');
    expect(menu).toHaveAttribute('data-state', 'open');
    expect(menu).toHaveClass('ui-dropdown-content', 'scroll-contain');
  });

  it('renders SelectContent with zero-latency marker and scroll containment', () => {
    render(
      <Select defaultOpen defaultValue="new">
        <SelectTrigger aria-label="Status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent portal={false}>
          <SelectItem value="new">New</SelectItem>
          <SelectItem value="done">Done</SelectItem>
        </SelectContent>
      </Select>
    );
    const listbox = screen.getByRole('listbox');
    expect(listbox).toHaveAttribute('data-zero-latency', 'true');
    expect(listbox).toHaveClass('ui-select-content', 'scroll-contain');
  });
});

describe('<Dialog /> and <Drawer />', () => {
  it('renders Dialog with bounce=0 and scroll-contain body', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit story</DialogTitle>
            <DialogDescription>Update fields safely.</DialogDescription>
          </DialogHeader>
          <DialogBody data-testid="dialog-body">Details</DialogBody>
        </DialogContent>
      </Dialog>
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit story' });
    expect(dialog).toHaveAttribute('data-bounce', '0');
    expect(dialog).toHaveClass('ui-dialog-content');
    expect(screen.getByTestId('dialog-body')).toHaveClass('scroll-contain');
    const closeBtn = within(dialog).getByRole('button', { name: 'Close' });
    expect(closeBtn).toHaveClass('top-3', 'end-3');
    expect(closeBtn).not.toHaveClass('inset-block-start-3', 'inset-inline-end-3');
  });

  it('renders Drawer with bounce=0, logical side, and scroll-contain body', () => {
    render(
      <Drawer open>
        <DrawerContent side="end">
          <DrawerHeader>
            <DrawerTitle>Story #42</DrawerTitle>
            <DrawerDescription>Peek view</DrawerDescription>
          </DrawerHeader>
          <DrawerBody data-testid="drawer-body">Content</DrawerBody>
        </DrawerContent>
      </Drawer>
    );
    const drawer = screen.getByRole('dialog', { name: 'Story #42' });
    expect(drawer).toHaveAttribute('data-bounce', '0');
    expect(drawer).toHaveAttribute('data-side', 'end');
    expect(drawer).toHaveClass('ui-drawer-content');
    expect(screen.getByTestId('drawer-body')).toHaveClass('scroll-contain');
    const closeBtn = within(drawer).getByRole('button', { name: 'Close' });
    expect(closeBtn).toHaveClass('top-3', 'end-3');
    expect(closeBtn).not.toHaveClass('inset-block-start-3', 'inset-inline-end-3');
  });
});

describe('<OccConflictDialog />', () => {
  it('renders side-by-side diff, supports per-field selection, copies draft, and resolves', () => {
    const onResolve = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <OccConflictDialog
        open
        onOpenChange={onOpenChange}
        resourceLabel="US #42"
        localVersion={3}
        serverVersion={4}
        conflicts={[
          {
            key: 'subject',
            label: 'Title',
            localValue: 'Local title',
            serverValue: 'Server title',
          },
          {
            key: 'description',
            label: 'Description',
            localValue: 'Local body',
            serverValue: 'Server body',
          },
        ]}
        onResolve={onResolve}
      />
    );

    expect(screen.getByText('Resolve version conflict')).toBeInTheDocument();
    expect(screen.getByText(/local v3 vs server v4/)).toHaveClass('tabular-nums');

    const titleSection = document.querySelector('[data-conflict-field="subject"]') as HTMLElement;
    const serverBtn = within(titleSection).getByRole('button', { name: /Use server/i });
    fireEvent.click(serverBtn);
    expect(serverBtn).toHaveAttribute('aria-pressed', 'true');

    const copyButtons = screen.getAllByRole('button', { name: /Copy draft/i });
    fireEvent.click(copyButtons[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Apply resolution' }));
    expect(onResolve).toHaveBeenCalledWith({
      subject: 'Server title',
      description: 'Local body',
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
