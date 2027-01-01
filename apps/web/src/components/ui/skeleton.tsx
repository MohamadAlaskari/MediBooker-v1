import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** From `shadcn add skeleton`, on the tokens: where something is about to stand. It says nothing. */
export function Skeleton({ className }: { readonly className?: string }): ReactNode {
  return (
    <span
      aria-hidden
      data-slot="skeleton"
      className={cn(
        'block h-4 animate-pulse rounded-sm bg-bg-muted motion-reduce:animate-none',
        className,
      )}
    />
  );
}
