import { CalendarPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Installation } from '@/lib/installation';
import type { PictureSource } from '@/lib/picture-files';
import { cn } from '@/lib/utils';
import { PictureImage } from './picture-image';

/** The product's name, where an installation names no practice of its own. */
export const PRODUCT = 'MediBooker';

const SIZES = {
  medium: { letters: 'size-10 rounded-md text-label-large', logo: 'h-10 rounded-md p-1' },
  large: { letters: 'size-16 rounded-lg text-heading-h2', logo: 'h-16 rounded-lg p-2' },
} as const;

/**
 * The Practice Mark of Figma, beside the practice's name (W19): its logo, or its letters on its
 * colour while it has none. A logo is drawn for paper, so it stands on a light ground of its own,
 * also at night and on the practice's colour; a wide one gets smaller instead of wider.
 */
export function PracticeMark({
  initials,
  logo,
  size = 'medium',
  inverse = false,
}: {
  readonly initials: string;
  readonly logo: PictureSource | null;
  readonly size?: keyof typeof SIZES;
  /** Turned around, on the practice's colour itself. */
  readonly inverse?: boolean;
}): ReactNode {
  if (logo !== null) {
    return (
      <span
        aria-hidden
        data-slot="practice-mark"
        data-theme="light"
        className={cn('flex shrink-0 items-center justify-center bg-bg-surface', SIZES[size].logo)}
      >
        <PictureImage
          source={logo}
          alt=""
          sizes="7.5rem"
          loading="eager"
          className="h-full w-auto max-w-[7.5rem] object-contain"
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      data-slot="practice-mark"
      translate="no"
      className={cn(
        'flex shrink-0 items-center justify-center',
        SIZES[size].letters,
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
  readonly practice: Pick<Installation, 'name' | 'initials' | 'logo'> | undefined;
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
      {practice === undefined || (practice.logo === null && practice.initials === '') ? (
        <CalendarPlus
          aria-hidden
          className={cn('size-6 shrink-0', !inverse && 'text-icon-brand')}
        />
      ) : (
        <PracticeMark initials={practice.initials} logo={practice.logo} inverse={inverse} />
      )}
      <bdi className="min-w-0 wrap-anywhere">{practice?.name ?? PRODUCT}</bdi>
    </p>
  );
}
