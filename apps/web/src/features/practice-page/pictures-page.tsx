import type { PublicPracticeDto } from '@medibooker/api-client';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { practiceFormat } from '@/lib/format';
import type { PictureFiles } from '@/lib/picture-files';
import { BookingBar } from './booking-bar';
import { PictureGrid } from './picture-gallery';
import { PracticeFooter } from './practice-footer';
import { PracticeHeader } from './practice-header';
import { BookButton, CallButton } from './practice-links';
import { galleryOf, takesBookings } from './practice-view';

/** Every picture of the practice with what it shows, PW17 and PW18: behind the practice's page. */
export function PicturesPage({
  practice,
  locale,
  home,
  files,
}: {
  readonly practice: PublicPracticeDto;
  readonly locale: string;
  /** Where the page of the practice is. */
  readonly home: string;
  readonly files: PictureFiles;
}): ReactNode {
  const t = useTranslations('practicePage.pictures');
  const format = practiceFormat(locale, practice);
  const count = practice.pictures.length;
  return (
    <div className="flex min-h-screen flex-col bg-bg-surface">
      <PracticeHeader practice={practice} locale={locale} files={files} home={home} />
      <main id="main" tabIndex={-1} className="flex-1">
        {/* A phone has no button for booking up here: the bar comes when this has left the view. */}
        <div data-slot="first-booking" className="bg-bg-brand-subtle">
          <div className="mx-auto flex max-w-page flex-col gap-4 px-4 pt-4 pb-10 desktop:pb-12">
            <a
              href={home}
              className="inline-flex min-h-touch-target items-center gap-2 self-start text-label-default text-text-brand hover:underline"
            >
              <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
              {t('back')}
            </a>
            <div className="flex flex-col gap-3">
              <h1 className="text-display text-balance text-text-primary desktop:text-display-large">
                {t('title')}
              </h1>
              <p className="text-body-large text-text-secondary">
                {t('count', { count, total: format.number(count) })}
              </p>
            </div>
          </div>
        </div>
        <div className="mx-auto max-w-page px-4 py-10 desktop:py-12">
          <PictureGrid pictures={galleryOf(practice, files, format)} title={t('title')} />
        </div>
      </main>
      <PracticeFooter practice={practice} format={format} />
      {takesBookings(practice) ? (
        <BookingBar>
          <BookButton practice={practice} locale={locale} className="flex-1" />
          <CallButton phone={practice.phone} iconOnly />
        </BookingBar>
      ) : null}
    </div>
  );
}
