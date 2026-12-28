import { CalendarPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Installation } from '@/lib/installation';
import { cn } from '@/lib/utils';

/** The product's name, where an installation names no practice of its own. */
export const PRODUCT = 'MediBooker';

/** The Practice Mark of Figma: the practice's letters on its colour, beside its name (W19). */
export function PracticeMark({
  initials,
  size = 'medium',
  inverse = false,
}: {
  readonly initials: string;
  readonly size?: 'medium' | 'large';
  /** Turned around, on the practice's colour itself. */
  readonly inverse?: boolean;
}): ReactNode {
  return (
    <span
      aria-hidden
      data-slot="practice-mark"
      translate="no"
      className={cn(
        'flex shrink-0 items-center justify-center',
        {
          medium: 'size-10 rounded-md text-label-large',
          large: 'size-16 rounded-lg text-heading-h2',
        }[size],
        inverse ? 'bg-text-on-brand text-bg-brand' : 'bg-bg-brand text-text-on-brand',
      )}
    >
      {initials}
    </span>
  );
}

/** Whether the frame stands in a practice's name, so that a small note says whose software it is. */
export function isNamed(practice: Pick<Installation, 'name'> | undefined): boolean {
  return typeof practice?.name === 'string';
}

/** Whose pages these are: the installation's practice by mark and name, or the product (ADR 0016). */
export function FrameBrand({
  practice,
  inverse = false,
  className,
}: {
  readonly practice: Pick<Installation, 'name' | 'initials'> | undefined;
  readonly inverse?: boolean;
  readonly className?: string;
}): ReactNode {
  return (
    <p
      className={cn(
        'flex min-w-0 items-center gap-3 text-label-large',
        !inverse && 'text-text-primary',
        className,
      )}
    >
      {practice === undefined || practice.initials === '' ? (
        <CalendarPlus
          aria-hidden
          className={cn('size-6 shrink-0', !inverse && 'text-icon-brand')}
        />
      ) : (
        <PracticeMark initials={practice.initials} inverse={inverse} />
      )}
      <bdi className="min-w-0 wrap-anywhere">{practice?.name ?? PRODUCT}</bdi>
    </p>
  );
}
