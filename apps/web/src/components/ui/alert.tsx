import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * From `shadcn add alert`, adapted to the tokens (ADR 0007). `note` by default: a screen reader
 * interrupts for `role="alert"`, which only something that just went wrong deserves.
 */
export function Alert({ className, ...props }: ComponentProps<'div'>): ReactNode {
  return (
    <div
      data-slot="alert"
      role="note"
      className={cn('grid w-full gap-1 rounded-md bg-bg-info-subtle p-3 text-start', className)}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: ComponentProps<'div'>): ReactNode {
  return (
    <div
      data-slot="alert-title"
      className={cn('text-label-default text-text-info', className)}
      {...props}
    />
  );
}

export function AlertDescription({ className, ...props }: ComponentProps<'div'>): ReactNode {
  return (
    <div
      data-slot="alert-description"
      className={cn('text-body-small wrap-anywhere text-text-secondary', className)}
      {...props}
    />
  );
}

type Tone = 'info' | 'success' | 'warning' | 'danger';

const TONES: Readonly<
  Record<Tone, { readonly Icon: LucideIcon; readonly surface: string; readonly icon: string }>
> = {
  info: { Icon: Info, surface: 'bg-bg-info-subtle', icon: 'text-icon-info' },
  success: { Icon: CircleCheck, surface: 'bg-bg-success-subtle', icon: 'text-icon-success' },
  warning: { Icon: TriangleAlert, surface: 'bg-bg-warning-subtle', icon: 'text-icon-warning' },
  danger: { Icon: CircleX, surface: 'bg-bg-danger-subtle', icon: 'text-icon-danger' },
};

/** The Alert of Figma: the icon of its tone, a title and what it says. */
export function ToneAlert({
  tone = 'info',
  role = 'note',
  title,
  children,
  className,
}: {
  readonly tone?: Tone;
  /** `alert` only for what just went wrong. */
  readonly role?: 'note' | 'alert';
  readonly title?: string | undefined;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactNode {
  const { Icon, surface, icon } = TONES[tone];
  return (
    <Alert role={role} className={cn('flex gap-3 p-4', surface, className)}>
      <Icon aria-hidden className={cn('size-5 shrink-0', icon)} />
      <div className="flex min-w-0 flex-col gap-1">
        {title === undefined ? null : (
          <AlertTitle className="text-label-large text-text-primary">{title}</AlertTitle>
        )}
        <AlertDescription>{children}</AlertDescription>
      </div>
    </Alert>
  );
}
