import type { PublicPracticeDto } from '@medibooker/api-client';
import { formats, messages, type Locale } from '@medibooker/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { initialsOf } from '@/lib/initials';
import { PracticePage } from './practice-page';

// No router renders here: the language switch keeps the path of the page it is on.
vi.mock('next/navigation', () => ({ usePathname: () => '/ar' }));

const PRACTICE: PublicPracticeDto = {
  id: '40000000-0000-4000-8000-000000000001',
  insuranceTypes: ['PUBLIC', 'PRIVATE', 'SELF_PAY'],
  insuranceProviderTypes: ['PUBLIC', 'PRIVATE'],
  insuranceNumberTypes: ['PUBLIC', 'PRIVATE'],
  cancellationDeadlineHours: 24,
  slug: 'al-noor',
  name: 'مركز النور الطبي',
  locale: 'ar',
  defaultLocale: 'ar',
  supportedLocales: ['ar', 'en'],
  timeZone: 'Asia/Riyadh',
  today: '2026-11-08',
  weekStart: 7,
  weekendDays: [5, 6],
  numberingSystem: 'arab',
  hourCycle: 'h23',
  phone: '+966 11 000 0000',
  email: 'info@al-noor.example',
  address: 'شارع النور ١٢',
  tagline: 'رعاية للعائلة كلها',
  about: 'طب الأسرة',
  highlights: [{ icon: 'users', title: 'للعائلة كلها', text: 'للكبار والأطفال' }],
  directions: 'الحافلة ١٢',
  visitNotes: [{ icon: 'car', title: 'مواقف خلف المبنى', text: null }],
  legalNoticeUrl: 'https://al-noor.example/legal',
  privacyPolicyUrl: 'javascript:alert(1)',
  theme: {
    preset: 'TEAL',
    customColor: null,
    scale: [],
    adjusted: false,
    logoUrl: null,
    initials: 'ن',
  },
  openNow: true,
  nextChangeAt: '2026-11-08T13:00:00.000Z',
  openingHours: [{ weekday: 7, opensAt: '08:00', closesAt: '16:00' }],
  specialDays: [
    { date: '2026-11-19', closed: true, opensAt: null, closesAt: null, label: 'تدريب' },
  ],
  services: [
    {
      id: '10000000-0000-4000-8000-000000000001',
      icon: 'stethoscope',
      name: 'فحص',
      description: null,
      referralRequired: false,
      durationMinutes: 3,
    },
  ],
  team: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      title: null,
      firstName: 'لينا',
      lastName: 'منصور',
      specialty: 'طب عام',
      position: null,
      languages: ['ar', 'fr'],
      isProvider: true,
      photoUrl: null,
      hasPage: true,
    },
  ],
  receptionTeam: true,
};

function render(practice: PublicPracticeDto, locale: Locale = 'ar'): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      formats={formats}
      timeZone="UTC"
    >
      <PracticePage practice={practice} locale={locale} base={`/${locale}`} />
    </NextIntlClientProvider>,
  );
}

describe('PracticePage', () => {
  it('writes the open-now text in the zone of the practice, with its digits', () => {
    expect(render(PRACTICE)).toContain('مفتوح الآن · حتى ١٦:٠٠');
  });

  it('writes Arabic plurals with the digits of the practice', () => {
    expect(render(PRACTICE)).toContain('حوالي ٣ دقائق');
  });

  it('highlights today', () => {
    const html = render(PRACTICE);
    expect(html).toContain('aria-current="date"');
    expect(html).toContain('الأحد');
  });

  it('links only to https, so a javascript link of a practice never reaches the page', () => {
    const html = render(PRACTICE);
    expect(html).toContain('https://al-noor.example/legal');
    expect(html).not.toContain('javascript:');
  });

  it('has the hint about medical details next to the e-mail address', () => {
    expect(render(PRACTICE, 'en')).toContain('Please do not send medical details by e-mail.');
  });

  it('opens the map as a plain link that tells nobody where it came from', () => {
    const html = render(PRACTICE);
    expect(html).toContain('openstreetmap.org/search');
    expect(html).toContain('noopener noreferrer');
    expect(html).not.toContain('<iframe');
  });

  // Which languages the menu offers is the browser's to show (practice-page.spec.ts): closed, it
  // renders nothing.
  it('names the current language in the language switch, with the code it shows', () => {
    const html = render(PRACTICE);
    expect(html).toContain('aria-label="AR – العربية، تغيير اللغة"');
    expect(html).not.toContain('menuitemradio');
  });

  it('shows a member by initials as text, without a photo', () => {
    const html = render(PRACTICE);
    expect(html).toContain(`>${initialsOf('لينا', 'منصور', 'ar')}<`);
    expect(html).not.toContain('<img');
  });

  it('leads to the page about a doctor only where there is one (BR-24)', () => {
    const page = 'href="/ar/team/20000000-0000-4000-8000-000000000001"';
    expect(render(PRACTICE)).toContain(page);
    const team = PRACTICE.team.map((member) => ({ ...member, hasPage: false }));
    expect(render({ ...PRACTICE, team })).not.toContain('/team/');
  });

  it('says what the practice stands for and what to know before a visit (W20)', () => {
    const html = render(PRACTICE);
    for (const written of [
      'رعاية للعائلة كلها',
      'طب الأسرة',
      'للكبار والأطفال',
      'الحافلة ١٢',
      'مواقف خلف المبنى',
    ]) {
      expect(html).toContain(written);
    }
    expect(html).toContain('id="about"');
    expect(html).toContain('href="#about"');
  });

  it('has no section about the practice before it wrote one, and nothing leads there', () => {
    const html = render({ ...PRACTICE, about: null, highlights: [] });
    expect(html).not.toContain('id="about"');
    expect(html).not.toContain('href="#about"');
    // What it stands for is enough for the section, also without a description.
    expect(render({ ...PRACTICE, about: null })).toContain('id="about"');
  });

  it('writes a paragraph per part of the description', () => {
    const html = render({ ...PRACTICE, about: 'الأول\n\nالثاني' });
    expect(html).toMatch(/<p[^>]*>الأول<\/p>/);
    expect(html).toMatch(/<p[^>]*>الثاني<\/p>/);
  });

  it('promises a choice of doctors only where the page names one', () => {
    const { timeBody, timeBodyAnyDoctor } = messages.en.practicePage.steps;
    expect(render(PRACTICE, 'en')).toContain(timeBody);
    const html = render({ ...PRACTICE, team: [] }, 'en');
    expect(html).toContain(timeBodyAnyDoctor);
    expect(html).not.toContain(timeBody);
  });

  it('leaves out the hours when the practice hides them', () => {
    const html = render({ ...PRACTICE, openNow: null, nextChangeAt: null, openingHours: [] });
    expect(html).not.toContain('id="opening-hours"');
    expect(html).not.toContain('href="#opening-hours"');
  });

  it('leaves out the team when the practice hides it, and what leads there (W20)', () => {
    const html = render({ ...PRACTICE, team: [] });
    expect(html).not.toContain('id="team"');
    expect(html).not.toContain('href="#team"');
    expect(html).toContain('id="services"');
  });

  it('offers no booking without services: the phone and signing in stay (W20)', () => {
    const html = render({ ...PRACTICE, services: [] });
    for (const gone of ['id="services"', 'href="#services"', 'id="steps"', '/book/', 'next=']) {
      expect(html).not.toContain(gone);
    }
    expect(html).toContain('href="/ar/sign-in"');
    expect(html).toContain('href="tel:');
  });

  it('copes without phone, e-mail, address, directions and special days', () => {
    const html = render(
      { ...PRACTICE, phone: null, email: null, address: null, directions: null, specialDays: [] },
      'en',
    );
    expect(html).not.toContain('tel:');
    expect(html).not.toContain('mailto:');
    expect(html).not.toContain('openstreetmap');
  });
});
