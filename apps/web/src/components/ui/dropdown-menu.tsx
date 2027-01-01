'use client';

import { CheckIcon, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  composeRenderProps,
  Menu as MenuPrimitive,
  MenuItem as MenuItemPrimitive,
  MenuTrigger as MenuTriggerPrimitive,
  Popover as PopoverPrimitive,
  type MenuItemProps,
  type MenuProps,
  type MenuTriggerProps,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

/**
 * From the registry's `dropdown-menu` (aria-nova), reduced to what is used and adapted to the Figma
 * Language Menu and Language Menu Item (2026-12-01) and to its Menu and Menu Item, the actions of a row
 * (W15): the tokens' surface, border and elevation, items of at least 44 px, selected items on
 * `bg/brand-subtle` with the check at the end edge, and the motion tokens (opacity only with reduced
 * motion). Logical sides only, so it mirrors in Arabic.
 */
export function DropdownMenuTrigger(props: MenuTriggerProps): ReactNode {
  return <MenuTriggerPrimitive {...props} />;
}

export function DropdownMenu<T extends object>({
  className,
  align = 'start',
  children,
  ...props
}: Omit<MenuProps<T>, 'className'> & {
  readonly className?: string;
  /** `end` for the button at the end of a row, whose menu may also open above it. */
  readonly align?: 'start' | 'end';
}): ReactNode {
  return (
    <PopoverPrimitive
      data-slot="dropdown-menu"
      placement={align === 'end' ? 'bottom end' : 'bottom start'}
      offset={4}
      // Near the end edge the menu moves along it, and the language menu never flips above its trigger.
      containerPadding={16}
      shouldFlip={align === 'end'}
      className={cn(
        'z-50 rounded-md border border-border-default bg-bg-surface-raised p-1 shadow-elevation-2 outline-none',
        'data-[entering]:animate-[menu-enter_var(--motion-duration-fast)_var(--motion-ease-enter)] data-[exiting]:animate-[menu-exit_var(--motion-duration-fast)_var(--motion-ease-exit)]',
        'motion-reduce:data-[entering]:animate-[menu-fade-in_var(--motion-duration-fast)_linear] motion-reduce:data-[exiting]:animate-[menu-fade-out_var(--motion-duration-fast)_linear]',
        className,
      )}
    >
      {/* Only a script focuses the menu itself; the ring is on its items. */}
      <MenuPrimitive data-slot="dropdown-menu-list" className="outline-none" {...props}>
        {children}
      </MenuPrimitive>
    </PopoverPrimitive>
  );
}

export function DropdownMenuItem({
  children,
  tone = 'default',
  Icon,
  ...props
}: Omit<MenuItemProps, 'className'> & {
  /** `danger` for what takes something away. */
  readonly tone?: 'default' | 'danger';
  readonly Icon?: LucideIcon;
}): ReactNode {
  return (
    <MenuItemPrimitive
      data-slot="dropdown-menu-item"
      // The ring sits inside the item: the menu's padding is too small for one around it.
      className={cn(
        'flex min-h-touch-target cursor-default items-center gap-3 rounded-sm px-3 py-2 text-label-default select-none data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-border-focus data-[focused]:not-data-[selected]:bg-bg-muted data-[selected]:bg-bg-brand-subtle data-[selected]:text-text-brand',
        tone === 'danger' ? 'text-text-danger' : 'text-text-primary',
      )}
      {...props}
    >
      {composeRenderProps(children, (content, { isSelected }) => (
        <>
          {Icon === undefined ? null : (
            <Icon
              aria-hidden
              className={cn(
                'size-5 shrink-0',
                tone === 'danger' ? 'text-icon-danger' : 'text-icon-primary',
              )}
            />
          )}
          {content}
          {isSelected ? (
            <CheckIcon aria-hidden className="size-5 shrink-0 text-icon-brand" />
          ) : null}
        </>
      ))}
    </MenuItemPrimitive>
  );
}
