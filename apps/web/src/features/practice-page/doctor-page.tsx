import type { PublicDoctorDto, PublicPracticeDto } from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { ArrowLeft, Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PictureImage } from '@/components/picture-image';
import { practiceFormat, type PracticeFormat } from '@/lib/format';
import { initialsOf } from '@/lib/initials';
import { pictureSource, sizesOf, type PictureFiles } from '@/lib/picture-files';
import { cn } from '@/lib/utils';
import { BookingBar } from './booking-bar';
import { PracticeFooter } from './practice-footer';
import { PracticeHeader } from './practice-header';
import { BookButton, CallButton } from './practice-links';
import { fullNameOf, paragraphsOf, takesBookings } from './practice-view';
import { CARD_CLASS, OwnWords } from './section';

interface DoctorPageProps {
  readonly practice: PublicPracticeDto;
  readonly doctor: PublicDoctorDto;
  readonly locale: string;
  /** Where the page of the practice is. */
  readonly home: string;
  /** Where the files of its pictures are. */
  readonly files: PictureFiles;
}

function Intro({
  practice,
  doctor,
  locale,
  home,
  files,
  format,
}: DoctorPageProps & { readonly format: PracticeFormat }): ReactNode {
  const t = useTranslations('practicePage');
  const job = doctor.specialty ?? doctor.position;
  return (
    <div className="bg-bg-brand-subtle">
      <div className="mx-auto flex max-w-page flex-col gap-4 px-4 pt-4 pb-10 desktop:pb-12">
        <a
          href={`${home}#team`}
          className="inline-flex min-h-touch-target items-center gap-2 self-start text-label-default text-text-brand hover:underline"
        >
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {t('team.title')}
        </a>
        <div className="flex flex-col gap-6 tablet:flex-row tablet:items-center tablet:gap-8">
          <span
            aria-hidden
            className="flex size-[7.5rem] shrink-0 items-center justify-center overflow-hidden rounded-full bg-bg-surface text-display text-text-brand desktop:size-[10rem] desktop:text-display-large"
          >
            {doctor.photo === null ? (
              initialsOf(doctor.firstName, doctor.lastName, locale)
            ) : (
              <PictureImage
                source={pictureSource(files, doctor.photo)}
                alt=""
                sizes={sizesOf({ phone: '7.5rem', desktop: '10rem' })}
                loading="eager"
                fetchPriority="high"
                className="size-full object-cover"
              />
            )}
          </span>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
            <h1 className="text-display text-balance wrap-anywhere text-text-primary desktop:text-display-large">
              <bdi>{fullNameOf(doctor)}</bdi>
            </h1>
            {job === null ? null : (
              <p className="text-body-large wrap-anywhere text-text-secondary">
                <bdi>{job}</bdi>
              </p>
            )}
            {doctor.languages.length === 0 ? null : (
              <p className="flex items-start gap-2 text-body-default text-text-secondary">
                <Globe aria-hidden className="h-[1lh] w-5 shrink-0 text-icon-brand" />
                {t('team.languages', { languages: format.languages(doctor.languages) })}
              </p>
            )}
            <div
              data-slot="first-booking"
              className="mt-2 flex w-full flex-col gap-3 tablet:flex-row tablet:flex-wrap"
            >
              <BookButton practice={practice} locale={locale} />
              <CallButton phone={practice.phone} />
            </div>
            {takesBookings(practice) ? (
              <p className="text-body-small text-text-secondary">{t('doctor.bookHint')}</p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function FocusAreas({
  areas,
  className,
}: {
  readonly areas: readonly string[];
  readonly className?: string | undefined;
}): ReactNode {
  const t = useTranslations('practicePage.doctor');
  return (
    <section
      aria-labelledby="focus-heading"
      className={cn(CARD_CLASS, 'p-5 desktop:p-6', className)}
    >
      <h2 id="focus-heading" className="text-heading-h3 text-text-primary">
        {t('focusAreas')}
      </h2>
      <ul className="mt-4 flex flex-wrap gap-2">
        {areas.map((area, index) => (
          <li
            // The areas of one answer: they never change their order on the page.
            key={index}
            dir="auto"
            className="rounded-full bg-bg-brand-subtle px-3 py-1 text-label-default wrap-anywhere text-text-brand"
          >
            {area}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Career({ steps }: { readonly steps: PublicDoctorDto['career'] }): ReactNode {
  const t = useTranslations('practicePage.doctor');
  const hasPeriods = steps.some(({ period }) => period !== null);
  return (
    <section aria-labelledby="career-heading" className="max-w-[45rem]">
      <h2 id="career-heading" className="text-heading-h2 text-text-primary">
        {t('career')}
      </h2>
      <ol className="mt-4">
        {steps.map(({ period, title }, index) => (
          <li
            // The steps of one answer: they never change their order on the page.
            key={index}
            className="flex flex-col gap-x-6 gap-y-1 border-b border-border-subtle py-4 last:border-b-0 tablet:flex-row"
          >
            {/* The years stand in a column of their own, which a step without them leaves empty. */}
            {hasPeriods ? (
              <span
                className={cn(
                  'shrink-0 tabular-times text-label-large text-text-brand tablet:w-[8rem]',
                  period === null && 'max-tablet:hidden',
                )}
              >
                {period}
              </span>
            ) : null}
            <span
              dir="auto"
              className="min-w-0 flex-1 text-start text-body-default wrap-anywhere text-text-primary"
            >
              {title}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The page about a doctor who agreed to it (BR-24): their words, what they focus on and where they
 * learned it. What they did not write is not there, and a booking starts as from the practice's page.
 */
export function DoctorPage({ practice, doctor, locale, home, files }: DoctorPageProps): ReactNode {
  const t = useTranslations('practicePage.doctor');
  const format = practiceFormat(locale, practice);
  const { about, career, focusAreas } = doctor;
  const hasAbout = about !== null;
  const hasCareer = career.length > 0;
  return (
    <div className="flex min-h-screen flex-col bg-bg-surface">
      <PracticeHeader practice={practice} locale={locale} files={files} home={home} />
      <main id="main" tabIndex={-1} className="flex-1">
        <Intro
          practice={practice}
          doctor={doctor}
          locale={locale}
          home={home}
          files={files}
          format={format}
        />
        <div
          className={cn(
            'mx-auto grid max-w-page items-start gap-10 px-4 py-10 desktop:gap-x-16 desktop:py-12',
            focusAreas.length > 0 &&
              (hasAbout || hasCareer) &&
              'desktop:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] desktop:grid-rows-[auto_1fr]',
          )}
        >
          {hasAbout ? (
            <section aria-labelledby="about-heading" className="max-w-[45rem]">
              <h2
                id="about-heading"
                className="mb-4 text-heading-h2 text-balance text-text-primary"
              >
                {t('about', { name: isolate(fullNameOf(doctor)) })}
              </h2>
              <OwnWords paragraphs={paragraphsOf(about)} />
            </section>
          ) : null}
          {/* Beside the words on a desktop; on a phone before the career, which fewer people read. */}
          {focusAreas.length === 0 ? null : (
            <FocusAreas
              areas={focusAreas}
              className={cn(
                (hasAbout || hasCareer) && 'desktop:col-start-2 desktop:row-start-1',
                hasAbout && hasCareer && 'desktop:row-span-2',
              )}
            />
          )}
          {hasCareer ? <Career steps={career} /> : null}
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
