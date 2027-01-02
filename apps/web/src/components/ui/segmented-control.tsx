'use client';

import type { ReactNode } from 'react';
import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import { cn } from '@/lib/utils';

export interface Segment<Id extends string> {
  readonly id: Id;
  readonly text: string;
}

/**
 * The Segmented Control of Figma: two or three ways to see the same thing, one of them chosen. From
 * the registry's `toggle-group`, adapted to the tokens (ADR 0007): a screen reader hears a group of
 * radio buttons, and the arrow keys move along the reading direction.
 */
export function SegmentedControl<Id extends string>({
  label,
  segments,
  value,
  onChange,
  className,
}: {
  /** What is chosen here; nothing on the page says it. */
  readonly label: string;
  readonly segments: readonly Segment<Id>[];
  readonly value: Id;
  readonly onChange: (id: Id) => void;
  readonly className?: string;
}): ReactNode {
  return (
    <ToggleButtonGroup
      data-slot="segmented-control"
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const chosen = segments.find(({ id }) => keys.has(id));
        if (chosen !== undefined) onChange(chosen.id);
      }}
      className={cn('flex gap-1 rounded-md bg-bg-subtle p-1', className)}
    >
      {segments.map(({ id, text }) => (
        <ToggleButton
          key={id}
          id={id}
          className="flex min-h-[2.25rem] flex-1 cursor-default items-center justify-center rounded-sm px-4 text-label-default whitespace-nowrap text-text-secondary data-[focus-visible]:outline-2 data-[focus-visible]:outline-border-focus data-[hovered]:text-text-primary data-[selected]:bg-bg-surface data-[selected]:text-text-primary data-[selected]:shadow-elevation-1"
        >
          {text}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
