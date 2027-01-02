'use client';

import type { ComponentProps, ReactNode } from 'react';
import {
  Tooltip as TooltipPrimitive,
  TooltipTrigger as TooltipTriggerPrimitive,
} from 'react-aria-components';

/** So long the pointer may take from what it points at to the tooltip, without losing it. */
const CLOSE_DELAY_MS = 200;

/** Shown at once, on hover and on keyboard focus. Escape closes it, and the pointer can rest on it. */
export function TooltipTrigger({
  delay = 0,
  closeDelay = CLOSE_DELAY_MS,
  ...props
}: ComponentProps<typeof TooltipTriggerPrimitive>): ReactNode {
  return <TooltipTriggerPrimitive delay={delay} closeDelay={closeDelay} {...props} />;
}

/**
 * The Chart Tooltip of Figma, from the registry's `tooltip` (ADR 0007): what something says to the
 * eye alone. Where its trigger has the same words in its name, give the trigger an empty
 * `aria-describedby`: a screen reader would say them twice.
 */
export function Tooltip({
  children,
  ...props
}: Omit<ComponentProps<typeof TooltipPrimitive>, 'className' | 'children'> & {
  readonly children: ReactNode;
}): ReactNode {
  return (
    <TooltipPrimitive
      data-slot="tooltip"
      placement="top"
      offset={4}
      className="z-50 rounded-sm bg-bg-inverse px-3 py-2 text-center text-text-inverse"
      {...props}
    >
      <span className="flex flex-col items-center">{children}</span>
    </TooltipPrimitive>
  );
}
