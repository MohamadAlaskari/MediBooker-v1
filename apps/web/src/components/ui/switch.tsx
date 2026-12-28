'use client';

import type { ReactNode } from 'react';
import { SwitchButton, SwitchField, type SwitchFieldProps } from 'react-aria-components';
import { cn } from '@/lib/utils';

interface SwitchProps extends Omit<SwitchFieldProps, 'className' | 'children'> {
  /** The visible label; a screen reader says "on" or "off" with it. */
  readonly children: ReactNode;
  readonly className?: string;
}

/** The track with its knob, which moves to the end of the reading direction. */
export function SwitchTrack({
  isSelected,
  className,
}: {
  readonly isSelected: boolean;
  readonly className?: string;
}): ReactNode {
  return (
    <span
      aria-hidden
      className={cn(
        'flex h-[1.75rem] w-12 shrink-0 items-center rounded-full border-2 px-[0.125rem] transition-colors motion-reduce:transition-none',
        isSelected ? 'border-bg-brand bg-bg-brand' : 'border-border-strong bg-bg-surface',
        className,
      )}
    >
      <span
        className={cn(
          'size-5 rounded-full transition-transform motion-reduce:transition-none',
          isSelected
            ? 'translate-x-5 bg-icon-on-brand rtl:-translate-x-5'
            : 'translate-x-[0.125rem] scale-[0.8] bg-icon-secondary rtl:-translate-x-[0.125rem]',
        )}
      />
    </span>
  );
}

/** The Switch of Figma on React Aria (ADR 0007), whose label is part of a target of at least 44 px. */
export function Switch({ children, className, ...props }: SwitchProps): ReactNode {
  return (
    <SwitchField data-slot="switch" className={cn('flex flex-col', className)} {...props}>
      <SwitchButton className="group flex min-h-touch-target cursor-default items-center gap-3 text-start text-body-default text-text-primary data-[disabled]:opacity-60">
        {({ isSelected }) => (
          <>
            <SwitchTrack
              isSelected={isSelected}
              className="group-data-[focus-visible]:outline-2 group-data-[focus-visible]:outline-offset-2 group-data-[focus-visible]:outline-border-focus"
            />
            <span className="min-w-0">{children}</span>
          </>
        )}
      </SwitchButton>
    </SwitchField>
  );
}
