import type { PublicPracticeDto } from '@medibooker/api-client';
import type { ReactNode } from 'react';
import { practiceFormat } from '@/lib/format';
import type { PictureFiles } from '@/lib/picture-files';
import { BookingBar } from './booking-bar';
import { ContactSection } from './contact-section';
import { PracticeFooter } from './practice-footer';
import { PracticeHeader } from './practice-header';
import { PracticeFacts, PracticeHero } from './practice-hero';
import { BookButton, CallButton } from './practice-links';
import {
  AboutSection,
  PicturesSection,
  ServicesSection,
  StepsSection,
  TeamSection,
} from './practice-sections';
import { hasAbout, takesBookings } from './practice-view';

interface PracticePageProps {
  readonly practice: PublicPracticeDto;
  readonly locale: string;
  /** The address of this page: those of its pictures and about its doctors are behind it. */
  readonly base: string;
  /** Where the files of its pictures are: for everybody, or for its team before it is public. */
  readonly files: PictureFiles;
}

/**
 * The public page of a practice, PW13 and PW14: one column on a phone, wider from a tablet on. What a
 * practice hides (W20) or does not have yet has no section, and nothing leads there.
 */
export function PracticePage({ practice, locale, base, files }: PracticePageProps): ReactNode {
  const format = practiceFormat(locale, practice);
  const books = takesBookings(practice);
  return (
    <>
      <PracticeHeader practice={practice} locale={locale} files={files} />
      <main id="main" tabIndex={-1}>
        <PracticeHero practice={practice} locale={locale} format={format} files={files} />
        <PracticeFacts practice={practice} format={format} />
        {hasAbout(practice) ? <AboutSection practice={practice} /> : null}
        {/* The first one stands in the hero already. */}
        {practice.pictures.length < 2 ? null : (
          <PicturesSection practice={practice} format={format} files={files} base={base} />
        )}
        {books ? (
          <>
            <StepsSection practice={practice} locale={locale} format={format} />
            <ServicesSection practice={practice} format={format} />
          </>
        ) : null}
        {practice.team.length === 0 ? null : (
          <TeamSection
            practice={practice}
            locale={locale}
            format={format}
            files={files}
            base={base}
          />
        )}
        <ContactSection practice={practice} format={format} />
      </main>
      <PracticeFooter practice={practice} format={format} />
      {books ? (
        <BookingBar>
          <BookButton practice={practice} locale={locale} className="flex-1" />
          <CallButton phone={practice.phone} iconOnly />
        </BookingBar>
      ) : null}
    </>
  );
}
