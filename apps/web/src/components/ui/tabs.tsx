'use client';

import { useContext, useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import {
  Tab as TabPrimitive,
  TabList as TabListPrimitive,
  TabListStateContext,
  TabPanel as TabPanelPrimitive,
  Tabs as TabsPrimitive,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

/**
 * A row of tabs stays one row: where there is no room for all of them, it scrolls sideways. The line
 * below them is a shadow, because a box that scrolls would cut off a tab that covers its border.
 */
export const TAB_ROW =
  'relative flex gap-1 overflow-x-auto shadow-[inset_0_-1px_var(--color-border-default)] [scrollbar-width:none]';

/**
 * Its focus ring is inside, where the row does not cut it off. A little narrower on a phone, so that
 * the next tab shows at the edge and one sees that the row goes on.
 */
export const TAB =
  'flex min-h-touch-target shrink-0 items-center border-b-2 px-3 text-label-default whitespace-nowrap tablet:px-4';

/**
 * Keeps the chosen tab in the view of a row that scrolls, without moving the page: at once, and when
 * the row gets another width, as on a phone that is turned. Returns what ends it.
 */
export function keepInView(row: HTMLElement, chosen: string): () => void {
  const observer = new ResizeObserver(() => {
    const tab = row.querySelector<HTMLElement>(chosen);
    if (tab === null) return;
    row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2 });
  });
  observer.observe(row);
  return () => {
    observer.disconnect();
  };
}

/** The Tab of Figma on React Aria, as `shadcn add tabs` builds it, adapted to the tokens (ADR 0007). */
export function Tabs({
  className,
  ...props
}: Omit<ComponentProps<typeof TabsPrimitive>, 'className'> & {
  readonly className?: string;
}): ReactNode {
  return (
    <TabsPrimitive data-slot="tabs" className={cn('flex flex-col gap-4', className)} {...props} />
  );
}

export function TabList({
  ...props
}: Omit<ComponentProps<typeof TabListPrimitive>, 'className' | 'ref'>): ReactNode {
  const row = useRef<HTMLDivElement>(null);
  const chosen = useContext(TabListStateContext)?.selectedKey;
  useEffect(
    () => (row.current === null ? undefined : keepInView(row.current, '[aria-selected="true"]')),
    [chosen],
  );
  return <TabListPrimitive ref={row} data-slot="tab-list" className={TAB_ROW} {...props} />;
}

export function Tab({
  ...props
}: Omit<ComponentProps<typeof TabPrimitive>, 'className'>): ReactNode {
  return (
    <TabPrimitive
      data-slot="tab"
      className={cn(
        TAB,
        'cursor-default border-transparent text-text-secondary data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-border-focus data-[hovered]:text-text-primary data-[selected]:border-border-brand data-[selected]:text-text-brand',
      )}
      {...props}
    />
  );
}

export function TabPanel({
  ...props
}: Omit<ComponentProps<typeof TabPanelPrimitive>, 'className'>): ReactNode {
  return (
    <TabPanelPrimitive
      data-slot="tab-panel"
      className="data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus"
      {...props}
    />
  );
}
