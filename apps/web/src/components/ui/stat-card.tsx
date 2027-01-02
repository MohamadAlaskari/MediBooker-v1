'use client';

import { Check, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { ToggleButton } from 'react-aria-components';
import { cn } from '@/lib/utils';

interface Figure {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
  readonly Icon: LucideIcon;
}

/** The Stat Card of Figma: one figure, what it counts and what goes with it. */
export function StatCard({ label, value, hint, Icon }: Figure): ReactNode {
  return (
    <div
      data-slot="stat-card"
      className="flex h-full flex-col gap-2 rounded-lg border border-border-subtle bg-bg-surface p-5"
    >
      <div className="flex items-start gap-3">
        <p className="me-auto text-body-default text-text-secondary">{label}</p>
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-md bg-bg-brand-subtle text-icon-brand"
        >
          <Icon className="size-5" />
        </span>
      </div>
      <p className="text-heading-h1 text-text-primary">{value}</p>
      <p className="text-body-small text-text-secondary">{hint}</p>
    </div>
  );
}

const COMPACT =
  'flex h-full w-full flex-col gap-1 rounded-lg border border-border-default bg-bg-surface p-4 text-start';

/**
 * The compact Stat Card: pressed, the page shows exactly what it counts, and pressed again all of it.
 * Without `onChange`, such as for a figure of nothing, it is no button.
 */
export function StatToggle({
  label,
  value,
  hint,
  Icon,
  isSelected = false,
  onChange,
}: Figure & {
  readonly isSelected?: boolean;
  readonly onChange?: ((isSelected: boolean) => void) | undefined;
}): ReactNode {
  const MarkIcon = isSelected ? Check : Icon;
  const content = (
    <>
      <span className="flex w-full items-center gap-3">
        <span className="me-auto min-w-0 text-body-small text-text-secondary">{label}</span>
        <MarkIcon
          aria-hidden
          className={cn('size-5 shrink-0', isSelected ? 'text-icon-brand' : 'text-icon-secondary')}
        />
      </span>
      <span className="text-heading-h2 text-text-primary">{value}</span>
      <span className="text-body-small text-text-secondary">{hint}</span>
    </>
  );
  if (onChange === undefined) {
    return (
      <div data-slot="stat-card" className={COMPACT}>
        {content}
      </div>
    );
  }
  return (
    <ToggleButton
      data-slot="stat-card"
      isSelected={isSelected}
      onChange={onChange}
      className={cn(
        COMPACT,
        'cursor-default data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus data-[hovered]:not-data-[selected]:bg-bg-subtle data-[selected]:border-border-brand data-[selected]:bg-bg-brand-subtle data-[selected]:inset-ring data-[selected]:inset-ring-border-brand',
      )}
    >
      {content}
    </ToggleButton>
  );
}
