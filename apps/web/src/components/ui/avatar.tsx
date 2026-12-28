import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The Avatar of Figma: a person's initials, beside the name they come from. */
export function Avatar({
  initials,
  size = 'medium',
}: {
  readonly initials: string;
  /** Small in a table, large at the head of a person's own sheet. */
  readonly size?: 'small' | 'medium' | 'large';
}): ReactNode {
  return (
    <span
      aria-hidden
      data-slot="avatar"
      translate="no"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-bg-brand-muted text-text-brand',
        {
          small: 'size-8 text-label-small',
          medium: 'size-10 text-label-default',
          large: 'size-[3.5rem] text-heading-h3',
        }[size],
      )}
    >
      {initials}
    </span>
  );
}
