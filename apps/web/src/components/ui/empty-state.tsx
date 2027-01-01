import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** The Empty State of Figma: why there is nothing here, and what to do about it. */
export function EmptyState({
  Icon,
  title,
  children,
  action,
  as: Title = 'p',
  className,
}: {
  readonly Icon: LucideIcon;
  readonly title: string;
  readonly children: ReactNode;
  readonly action?: ReactNode;
  /** `h1` where it stands for the whole page. */
  readonly as?: 'h1' | 'h2' | 'p';
  readonly className?: string;
}): ReactNode {
  return (
    <div
      data-slot="empty-state"
      className={cn('flex flex-col items-center gap-4 px-4 py-12 text-center', className)}
    >
      <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-bg-brand-subtle">
        <Icon aria-hidden className="size-8 text-icon-brand" />
      </span>
      <div className="flex max-w-[24rem] flex-col gap-2">
        <Title className="text-heading-h3 text-text-primary">{title}</Title>
        <p className="text-body-small text-text-secondary">{children}</p>
      </div>
      {action}
    </div>
  );
}
