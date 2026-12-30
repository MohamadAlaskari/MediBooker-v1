'use client';

import { useState, type ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { Lightbox, type LightboxPicture } from '@/components/lightbox';
import { PictureImage } from '@/components/picture-image';
import { sizesOf } from '@/lib/picture-files';
import { cn } from '@/lib/utils';

/** How a tile lies in a row of twelve from a tablet on; on a phone, two share a row. */
const TILES = {
  banner: {
    className: 'col-span-2 aspect-[4/3] tablet:col-span-12 tablet:aspect-[21/9]',
    sizes: sizesOf({ phone: '100vw', desktop: '70rem' }),
  },
  half: {
    className: 'col-span-2 aspect-[4/3] tablet:col-span-6',
    sizes: sizesOf({ phone: '100vw', tablet: '50vw', desktop: '35rem' }),
  },
  third: {
    className: 'aspect-[4/3] first:col-span-2 tablet:col-span-4 tablet:first:col-span-4',
    sizes: sizesOf({ phone: '100vw', tablet: '34vw', desktop: '24rem' }),
  },
  /** Its shape gives the two rows beside it their height. */
  large: {
    className: 'col-span-2 aspect-[4/3] tablet:col-span-6 tablet:row-span-2',
    sizes: sizesOf({ phone: '100vw', tablet: '50vw', desktop: '35rem' }),
  },
  wide: {
    className: 'aspect-[4/3] tablet:col-span-6 tablet:aspect-auto',
    sizes: sizesOf({ phone: '50vw', desktop: '35rem' }),
  },
  small: {
    className: 'aspect-[4/3] tablet:col-span-3 tablet:aspect-auto',
    sizes: sizesOf({ phone: '50vw', tablet: '25vw', desktop: '18rem' }),
  },
} as const;

/** The tiles of the section by how many there are, so that no row has a hole. */
const LAYOUTS: readonly (readonly (keyof typeof TILES)[])[] = [
  [],
  ['banner'],
  ['half', 'half'],
  ['third', 'third', 'third'],
  ['large', 'wide', 'small', 'small'],
  ['large', 'small', 'small', 'small', 'small'],
];
const MOST_TILES = LAYOUTS.length - 1;
/** A phone has room for one across and two below it; the page of all has the rest. */
const MOST_ON_PHONE = 3;

const OPENS =
  'group cursor-pointer data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus';
const COVER =
  'size-full object-cover transition-transform motion-safe:group-data-[hovered]:scale-[1.03]';

interface GalleryProps {
  readonly pictures: readonly LightboxPicture[];
  /** What they show together. */
  readonly title: string;
}

/**
 * A look around, on the practice's page: the pictures after the first, which stands at the top of
 * the page. Each opens large, and from there all of them can be seen.
 */
export function PictureTiles({ pictures, title }: GalleryProps): ReactNode {
  const [openAt, setOpenAt] = useState<number>();
  const tiles = pictures.slice(1, 1 + MOST_TILES);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 tablet:grid-cols-12 tablet:gap-4">
        {(LAYOUTS[tiles.length] ?? []).map((kind, index) => {
          const picture = tiles[index];
          if (picture === undefined) return null;
          return (
            <li
              key={picture.id}
              className={cn(
                'relative min-w-0',
                TILES[kind].className,
                index >= MOST_ON_PHONE && 'max-tablet:hidden',
              )}
            >
              <ButtonPrimitive
                aria-haspopup="dialog"
                onPress={() => {
                  setOpenAt(index + 1);
                }}
                className={cn(OPENS, 'absolute inset-0 overflow-hidden rounded-lg')}
              >
                <PictureImage
                  source={picture.source}
                  alt={picture.description}
                  sizes={TILES[kind].sizes}
                  className={COVER}
                />
              </ButtonPrimitive>
            </li>
          );
        })}
      </ul>
      <Lightbox
        pictures={pictures}
        title={title}
        openAt={openAt}
        onClose={() => {
          setOpenAt(undefined);
        }}
      />
    </>
  );
}

/** Every picture with its description below it, on the page of all (PW17, PW18). */
export function PictureGrid({ pictures, title }: GalleryProps): ReactNode {
  const [openAt, setOpenAt] = useState<number>();
  return (
    <>
      <ul className="grid gap-6 tablet:grid-cols-2 desktop:grid-cols-3">
        {pictures.map(({ description, id, source }, index) => (
          <li key={id} className="min-w-0">
            <ButtonPrimitive
              aria-haspopup="dialog"
              onPress={() => {
                setOpenAt(index);
              }}
              className={cn(OPENS, 'flex w-full flex-col gap-2 rounded-lg text-start')}
            >
              <span className="block aspect-[4/3] w-full overflow-hidden rounded-lg">
                {/* The words below it name the button. */}
                <PictureImage
                  source={source}
                  alt=""
                  sizes={sizesOf({ phone: '100vw', tablet: '50vw', desktop: '24rem' })}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  className={COVER}
                />
              </span>
              <span dir="auto" className="w-full text-body-small wrap-anywhere text-text-secondary">
                {description}
              </span>
            </ButtonPrimitive>
          </li>
        ))}
      </ul>
      <Lightbox
        pictures={pictures}
        title={title}
        openAt={openAt}
        onClose={() => {
          setOpenAt(undefined);
        }}
      />
    </>
  );
}
