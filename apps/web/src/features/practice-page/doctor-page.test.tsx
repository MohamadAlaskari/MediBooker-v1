import type { PublicDoctorDto, PublicPracticeDto } from '@medibooker/api-client';
import { formats, isolate, messages } from '@medibooker/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DoctorPage } from './doctor-page';

// No router renders here: the language switch keeps the path of the page it is on.
vi.mock('next/navigation', () => ({ usePathname: () => '/en/team/a' }));

const SERVICE: PublicPracticeDto['services'][number] = {
  id: '10000000-0000-4000-8000-000000000001',
  icon: 'stethoscope',
  name: 'Check-up',
  description: null,
  referralRequired: false,
  durationMinutes: 30,
};

const PRACTICE = {
  id: '40000000-0000-4000-8000-000000000001',
  slug: 'al-noor',
  name: 'Al Noor Medical Centre',
  locale: 'en',
  defaultLocale: 'ar',
  supportedLocales: ['ar', 'en'],
  timeZone: 'Asia/Riyadh',
  today: '2026-11-08',
  numberingSystem: 'latn',
  hourCycle: 'h23',
  phone: '+966 11 000 0000',
  about: null,
  highlights: [],
  pictures: [],
  legalNoticeUrl: null,
  privacyPolicyUrl: null,
  theme: { preset: 'TEAL', customColor: null, scale: [], logo: null, initials: 'AN' },
  services: [SERVICE],
  team: [],
} as unknown as PublicPracticeDto;

const DOCTOR: PublicDoctorDto = {
  id: '20000000-0000-4000-8000-000000000001',
  title: 'Dr.',
  firstName: 'Lina',
  lastName: 'Mansour',
  position: 'Head of the practice',
  specialty: 'General practice',
  languages: ['ar', 'en'],
  photo: null,
  about: 'I listen first.\n\nThen I explain.',
  focusAreas: ['Diabetes care', 'Diabetes care'],
  career: [
    { period: '2019 –', title: 'Family doctor' },
    { period: null, title: 'Medical degree' },
  ],
  locale: 'en',
};

const { practicePage } = messages.en;
const ABOUT = practicePage.doctor.about.replace('{name}', isolate('Dr. Lina Mansour'));

function render(doctor: Partial<PublicDoctorDto> = {}, practice: Partial<PublicPracticeDto> = {}) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages.en} formats={formats} timeZone="UTC">
      <DoctorPage
        practice={{ ...PRACTICE, ...practice }}
        doctor={{ ...DOCTOR, ...doctor }}
        locale="en"
        home="/en"
        files={{ of: 'page', slug: 'al-noor' }}
      />
    </NextIntlClientProvider>,
  );
}

describe('DoctorPage (BR-24)', () => {
  it('has their name as its heading, their words, their focus areas and their career', () => {
    const html = render();
    expect(html).toMatch(/<h1[^>]*><bdi>Dr\. Lina Mansour<\/bdi><\/h1>/);
    expect(html).toContain('General practice');
    expect(html).toContain(ABOUT);
    expect(html).toMatch(/<p[^>]*>I listen first\.<\/p>/);
    expect(html).toMatch(/<p[^>]*>Then I explain\.<\/p>/);
    // Written twice is shown twice: the page corrects nobody's text.
    expect(html.match(/Diabetes care/g)).toHaveLength(2);
    expect(html).toContain('2019 –');
    expect(html).toContain('Medical degree');
  });

  it('shows the photo the doctor agreed to, or the letters of their name', () => {
    expect(render()).not.toContain('<img');
    const id = '50000000-0000-4000-8000-000000000001';
    const html = render({ photo: { id, width: 512, height: 512, widths: [96, 256, 512] } });
    expect(html).toContain(`/api/v1/public/practices/al-noor/pictures/${id}/256 256w`);
  });

  it('leads back to the team, and to the other sections of the practice’s page', () => {
    const html = render({}, { team: [{ id: 'a' } as PublicPracticeDto['team'][number]] });
    expect(html).toContain('href="/en#team"');
    expect(html).toContain('href="/en#services"');
    expect(html).toContain('href="/en#contact"');
    expect(html).not.toMatch(/href="#(?!main)/);
  });

  it('shows nothing in place of what the doctor did not write', () => {
    const html = render({ about: null, focusAreas: [], career: [] });
    expect(html).not.toContain(ABOUT);
    expect(html).not.toContain(practicePage.doctor.focusAreas);
    expect(html).not.toContain(practicePage.doctor.career);
  });

  it('names the position of who has no specialty, and neither when there is none', () => {
    expect(render({ specialty: null })).toContain('Head of the practice');
    const html = render({ specialty: null, position: null, languages: [] });
    expect(html).not.toContain('Head of the practice');
    expect(html).not.toContain('Languages');
  });

  it('starts a booking, and only calls where the practice takes none online', () => {
    expect(render()).toContain('href="/en/book/al-noor"');
    const html = render({}, { services: [] });
    expect(html).not.toContain('/book/');
    expect(html).not.toContain(practicePage.doctor.bookHint);
    expect(html).toContain('href="tel:+966110000000"');
  });
});
