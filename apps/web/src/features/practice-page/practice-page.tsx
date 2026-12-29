import type { PublicPracticeDto } from '@medibooker/api-client';
import type { ReactNode } from 'react';
import { practiceFormat } from '@/lib/format';
import { BookingBar } from './booking-bar';
import { ContactSection } from './contact-section';
import { PracticeFooter } from './practice-footer';
import { PracticeHeader } from './practice-header';
import { PracticeFacts, PracticeHero } from './practice-hero';
import { BookButton, CallButton } from './practice-links';
import { AboutSection, ServicesSection, StepsSection, TeamSection } from './practice-sections';
import { hasAbout, takesBookings } from './practice-view';

interface PracticePageProps {
  readonly practice: PublicPracticeDto;
  readonly locale: string;
  /** The address of this page: those about its doctors are behind it. */
  readonly base: string;
}

/**
 * The public page of a practice, PW13 and PW14: one column on a phone, wider from a tablet on. What a
 * practice hides (W20) or does not have yet has no section, and nothing leads there.
 */
export function PracticePage({ practice, locale, base }: PracticePageProps): ReactNode {
  const format = practiceFormat(locale, practice);
  const books = takesBookings(practice);
  return (
    <>
      <PracticeHeader practice={practice} locale={locale} />
      <main id="main" tabIndex={-1}>
        <PracticeHero practice={practice} locale={locale} format={format} />
        <PracticeFacts practice={practice} format={format} />
        {hasAbout(practice) ? <AboutSection practice={practice} /> : null}
        {books ? (
          <>
            <StepsSection practice={practice} locale={locale} format={format} />
            <ServicesSection practice={practice} format={format} />
          </>
        ) : null}
        {practice.team.length === 0 ? null : (
          <TeamSection practice={practice} locale={locale} format={format} base={base} />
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
