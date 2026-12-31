import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from './cn';
import { Icon } from './Icon';

export const Select = SelectPrimitive.Root;
export const SelectGroup = SelectPrimitive.Group;
export const SelectValue = SelectPrimitive.Value;

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger className={cn('ui-select-trigger', className)} {...props}>
      <span className="min-w-0 truncate">{children}</span>
      <SelectPrimitive.Icon asChild>
        <Icon icon={ChevronDown} size={14} className="text-[var(--text-secondary)]" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export interface SelectContentProps
  extends ComponentPropsWithoutRef<typeof SelectPrimitive.Content> {
  portal?: boolean;
}

export function SelectContent({
  className,
  children,
  position = 'popper',
  sideOffset = 6,
  portal = true,
  ...props
}: SelectContentProps) {
  const content = (
    <SelectPrimitive.Content
      position={position}
      sideOffset={sideOffset}
      data-zero-latency="true"
      className={cn('ui-select-content scroll-contain min-w-[160px] overflow-hidden', className)}
      {...props}
    >
      <SelectPrimitive.Viewport className="scroll-contain max-h-[280px] overflow-y-auto p-1">
        {children}
      </SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  );

  return portal ? <SelectPrimitive.Portal>{content}</SelectPrimitive.Portal> : content;
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn('ui-menu-item relative justify-between gap-2 pe-7', className)}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="inline-flex shrink-0 items-center text-[var(--color-accent-text)]">
        <Icon icon={Check} size={14} textWeight={600} />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}
