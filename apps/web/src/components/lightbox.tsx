'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Dialog as DialogPrimitive, Modal, ModalOverlay } from 'react-aria-components';
import type { PictureSource } from '@/lib/picture-files';
import { cn } from '@/lib/utils';
import { PictureImage } from './picture-image';
import { Button } from './ui/button';
import { OVERLAY_MOTION } from './ui/sheet';

export interface LightboxPicture {
  readonly id: string;
  /** Its place among the others, in the digits of the practice. */
  readonly number: string;
  /** What it shows: below it, and for people who cannot see it. */
  readonly description: string;
  readonly source: PictureSource;
}

/** Beside the picture where there is room, below it on a phone. */
const ARROW =
  'mt-4 mb-8 size-12 row-start-3 aria-disabled:bg-bg-disabled aria-disabled:text-text-disabled tablet:row-start-2 tablet:my-0 tablet:self-center';

/**
 * The pictures side by side in a strip that a finger swipes; the buttons and the arrow keys move it
 * by one. Where the strip stands is the only truth about which one is seen.
 */
function Viewer({
  pictures,
  startAt,
  title,
  positionId,
}: {
  readonly pictures: readonly LightboxPicture[];
  readonly startAt: number;
  readonly title: string;
  readonly positionId: string;
}): ReactNode {
  const t = useTranslations('common');
  const strip = useRef<HTMLUListElement>(null);
  /** Where the last press leads, until the strip is there: another one goes on from there. */
  const target = useRef<number>(undefined);
  const [index, setIndex] = useState(startAt);
  const last = pictures.length - 1;
  const current = pictures[index];

  const show = (place: number, behavior: ScrollBehavior): void => {
    const picture = strip.current?.children[place];
    if (picture instanceof HTMLElement) {
      strip.current?.scrollTo({ left: picture.offsetLeft, behavior });
    }
  };
  const move = (by: 1 | -1): void => {
    const place = Math.min(Math.max((target.current ?? index) + by, 0), last);
    target.current = place;
    // `auto` leaves it to the style: smooth, or at once with reduced motion.
    show(place, 'auto');
  };

  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    const { altKey, ctrlKey, key, metaKey, shiftKey } = event;
    if (altKey || ctrlKey || metaKey || shiftKey) return;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
    // Or the strip would also scroll by a few pixels of its own.
    event.preventDefault();
    move((key === 'ArrowRight') === (document.dir === 'rtl') ? -1 : 1);
  });
  useEffect(() => {
    // Wherever the focus is in here: on the strip, on a button or on the dialog itself.
    const listener = (event: KeyboardEvent): void => {
      onArrow(event);
    };
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
    };
  }, []);
  const open = useEffectEvent(() => {
    show(startAt, 'instant');
  });
  useLayoutEffect(() => {
    open();
  }, []);

  return (
    <>
      <p
        id={positionId}
        role="status"
        className="col-span-2 col-start-1 row-start-1 self-center px-4 text-label-default tablet:px-0"
      >
        {t('picturePosition', {
          position: current?.number ?? '',
          count: pictures[last]?.number ?? '',
        })}
        <span className="sr-only">: {current?.description}</span>
      </p>
      <Button
        slot="close"
        variant="ghost"
        size="icon"
        aria-label={t('closePicture')}
        className="col-start-3 row-start-1 mx-4 my-2 size-12 justify-self-end tablet:mx-0 tablet:my-3"
      >
        <X aria-hidden className="size-6" />
      </Button>
      <ul
        ref={strip}
        aria-label={title}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- what scrolls takes the focus (axe: scrollable-region-focusable).
        tabIndex={0}
        onScroll={({ currentTarget: { clientWidth, scrollLeft } }) => {
          // Right to left, the way on leads to negative numbers.
          const place = Math.round(Math.abs(scrollLeft) / clientWidth);
          if (place === target.current) target.current = undefined;
          setIndex(place);
        }}
        onPointerDown={() => {
          target.current = undefined;
        }}
        className="relative col-span-3 col-start-1 row-start-2 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth -outline-offset-2 [scrollbar-width:none] motion-reduce:scroll-auto tablet:col-span-1 tablet:col-start-2"
      >
        {pictures.map(({ description, id, source }, place) => (
          <li
            key={id}
            className="flex h-full w-full shrink-0 snap-center items-center justify-center"
          >
            <PictureImage
              source={source}
              alt={description}
              // Never larger than it is, so that a small one stays sharp.
              sizes={`min(100vw, ${String(source.width)}px)`}
              loading={place === startAt ? 'eager' : 'lazy'}
              className="h-auto max-h-full w-auto max-w-full object-contain tablet:rounded-md"
            />
          </li>
        ))}
      </ul>
      {last === 0 ? null : (
        <Button
          variant="outline"
          size="icon"
          aria-label={t('previousPicture')}
          // Not `isDisabled`, which would drop the focus at the first picture.
          aria-disabled={index === 0}
          onPress={() => {
            move(-1);
          }}
          className={cn(ARROW, 'col-start-1 ms-4 tablet:ms-0 tablet:justify-self-end')}
        >
          <ChevronLeft aria-hidden className="size-6 rtl:rotate-180" />
        </Button>
      )}
      {/* The picture itself says it to who cannot see it. */}
      <p
        aria-hidden
        dir="auto"
        className="col-start-2 row-start-3 mt-4 mb-8 flex min-h-12 items-center justify-center px-4 text-center text-body-default wrap-anywhere tablet:col-span-3 tablet:col-start-1 tablet:min-h-0"
      >
        {current?.description}
      </p>
      {last === 0 ? null : (
        <Button
          variant="outline"
          size="icon"
          aria-label={t('nextPicture')}
          aria-disabled={index === last}
          onPress={() => {
            move(1);
          }}
          className={cn(ARROW, 'col-start-3 me-4 tablet:me-0 tablet:justify-self-start')}
        >
          <ChevronRight aria-hidden className="size-6 rtl:rotate-180" />
        </Button>
      )}
    </>
  );
}

/**
 * Figma's Lightbox: a picture as large as the window allows, always by night, and the way to the
 * others. Closing it gives the focus back to the picture it was opened from.
 */
export function Lightbox({
  pictures,
  title,
  openAt,
  onClose,
}: {
  readonly pictures: readonly LightboxPicture[];
  /** What the pictures show together: the name of the dialog. */
  readonly title: string;
  /** Which one it opens with; undefined while it is closed. */
  readonly openAt: number | undefined;
  readonly onClose: () => void;
}): ReactNode {
  const positionId = useId();
  return (
    <ModalOverlay
      isOpen={openAt !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
      data-theme="dark"
      className={cn('fixed inset-0 z-50 bg-bg-canvas text-text-primary', OVERLAY_MOTION)}
    >
      <Modal className="h-full">
        <DialogPrimitive
          aria-label={title}
          aria-describedby={positionId}
          data-slot="lightbox"
          className="grid h-full grid-cols-[auto_minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)_auto] outline-none tablet:grid-cols-[minmax(3rem,1fr)_minmax(0,70rem)_minmax(3rem,1fr)] tablet:gap-x-6 tablet:px-6"
        >
          <Viewer pictures={pictures} startAt={openAt ?? 0} title={title} positionId={positionId} />
        </DialogPrimitive>
      </Modal>
    </ModalOverlay>
  );
}
