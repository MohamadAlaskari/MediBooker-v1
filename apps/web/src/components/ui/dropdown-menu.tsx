'use client';

import { CheckIcon } from 'lucide-react';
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
 * Language Menu and Language Menu Item (2026-12-01): the tokens' surface, border and elevation, items
 * of at least 44 px, selected items on `bg/brand-subtle` with the check at the end edge, and the
 * motion tokens (opacity only with reduced motion). Logical sides only, so it mirrors in Arabic.
 */
export function DropdownMenuTrigger(props: MenuTriggerProps): ReactNode {
  return <MenuTriggerPrimitive {...props} />;
}

export function DropdownMenu<T extends object>({
  className,
  children,
  ...props
}: Omit<MenuProps<T>, 'className'> & { readonly className?: string }): ReactNode {
  return (
    <PopoverPrimitive
      data-slot="dropdown-menu"
      placement="bottom start"
      offset={4}
      // Near the end edge the menu moves along it, and never flips above its trigger.
      containerPadding={16}
      shouldFlip={false}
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
  ...props
}: Omit<MenuItemProps, 'className'>): ReactNode {
  return (
    <MenuItemPrimitive
      data-slot="dropdown-menu-item"
      // The ring sits inside the item: the menu's padding is too small for one around it.
      className="flex min-h-touch-target cursor-default items-center gap-3 rounded-sm px-3 py-2 text-label-default text-text-primary outline-none select-none data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-border-focus data-[focused]:not-data-[selected]:bg-bg-muted data-[selected]:bg-bg-brand-subtle data-[selected]:text-text-brand"
      {...props}
    >
      {composeRenderProps(children, (content, { isSelected }) => (
        <>
          {content}
          {isSelected ? (
            <CheckIcon aria-hidden className="size-5 shrink-0 text-icon-brand" />
          ) : null}
        </>
      ))}
    </MenuItemPrimitive>
  );
}
