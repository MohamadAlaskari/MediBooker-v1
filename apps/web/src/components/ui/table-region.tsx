import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';

/**
 * The frame of a table that is wider than a phone: it scrolls in itself, never the page. The keys
 * scroll what has the focus, so where no row holds anything to stop at, the frame is the stop (axe:
 * scrollable-region-focusable).
 */
export function TableRegion({
  label,
  hasStops,
  ref,
  className,
  children,
}: {
  readonly label: string;
  /** Whether Tab stops at something in its rows: a button, a switch or a link. */
  readonly hasStops: boolean;
  readonly ref?: Ref<HTMLElement>;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <section
      ref={ref}
      aria-label={label}
      tabIndex={hasStops ? undefined : 0}
      className={cn(
        'relative overflow-x-auto rounded-lg border border-border-subtle bg-bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus',
        className,
      )}
    >
      {children}
    </section>
  );
}
