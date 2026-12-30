import type { ReactNode } from 'react';
import type { PictureSource } from '@/lib/picture-files';
import { cn } from '@/lib/utils';
import { PictureImage } from '../picture-image';

const SIZES = {
  small: { circle: 'size-8 text-label-small', image: '2rem' },
  medium: { circle: 'size-10 text-label-default', image: '2.5rem' },
  button: { circle: 'size-12 text-label-large', image: '3rem' },
  large: { circle: 'size-[3.5rem] text-heading-h3', image: '3.5rem' },
  extraLarge: { circle: 'size-[6rem] text-heading-h1', image: '6rem' },
} as const;

/**
 * The Avatar of Figma, beside the name it belongs to: a person's initials, or a doctor's photo. Never
 * a patient's, and never that of an account: only what a doctor agrees to is public (BR-24).
 */
export function Avatar({
  initials,
  photo = null,
  size = 'medium',
}: {
  readonly initials: string;
  readonly photo?: PictureSource | null;
  /** Small in a table, large at the head of a person's own sheet, `button` where it can be pressed. */
  readonly size?: keyof typeof SIZES;
}): ReactNode {
  const { circle, image } = SIZES[size];
  return (
    <span
      aria-hidden
      data-slot="avatar"
      translate="no"
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-brand-muted text-text-brand',
        circle,
      )}
    >
      {photo === null ? (
        initials
      ) : (
        <PictureImage source={photo} alt="" sizes={image} className="size-full object-cover" />
      )}
    </span>
  );
}
