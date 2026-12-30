import {
  createTestQueryClient,
  getGetMyPublicProfileQueryKey,
  type MyPublicProfileDto,
} from '@medibooker/api-client';
import {
  DOCTOR_PHOTO_CONSENT_VERSION,
  messages,
  PUBLIC_PROFILE_CONSENT_VERSION,
} from '@medibooker/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { initialsOf } from '@/lib/initials';
import { DeskContext, type Desk } from './desk-context';
import { DoctorPageForm } from './doctor-page-form';
import { PublicProfilePage } from './public-profile-page';

const PRACTICE_ID = '40000000-0000-4000-8000-000000000001';
const GIVEN = { textVersion: PUBLIC_PROFILE_CONSENT_VERSION, givenAt: '2026-12-01T08:00:00Z' };

/** The practice offers Arabic and English; German was written while it offered that as well. */
const MINE: MyPublicProfileDto = {
  doctorId: '20000000-0000-4000-8000-000000000001',
  title: 'Dr.',
  firstName: 'Lina',
  lastName: 'Example',
  specialty: { ar: 'طب عام', en: 'General practice' },
  languages: ['ar', 'en'],
  consent: null,
  hidden: false,
  teamShown: true,
  textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
  page: {
    about: { ar: 'أستمع أولًا.', en: 'I listen first.', de: 'Ich höre zuerst zu.' },
    focusAreas: [{ ar: 'متابعة السكري', en: 'Diabetes care' }],
    career: [
      { period: '2009 – 2015', title: { ar: 'دراسة الطب', en: 'Medical degree', de: 'Studium' } },
    ],
    revision: 7,
    state: 'WAITING',
  },
  photo: { picture: null, state: 'NONE' },
  photoTextVersion: DOCTOR_PHOTO_CONSENT_VERSION,
  uploads: true,
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
};

const { doctorPage, myPhoto, publicProfile, upload } = messages.en.dashboard;

function render(children: ReactNode, mine: MyPublicProfileDto): string {
  const client = createTestQueryClient();
  // The profile is there already: nothing asks for it while it is written as text.
  client.setDefaultOptions({ queries: { retryOnMount: false, staleTime: Infinity } });
  client.setQueryData(getGetMyPublicProfileQueryKey(PRACTICE_ID), mine);
  const desk: Desk = { practiceId: PRACTICE_ID } as Desk;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages.en} timeZone="UTC">
      <QueryClientProvider client={client}>
        <DeskContext value={desk}>{children}</DeskContext>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

/** The names of the languages the page's words stand under, in their order. */
function languagesOf(html: string): readonly (string | undefined)[] {
  return [...html.matchAll(/<h3 lang="(\w+)"/g)].map(([, language]) => language);
}

describe('one’s own public profile (BR-24)', () => {
  it.each([
    ['agrees for the first time', null, publicProfile.agree],
    ['agrees to what somebody else changed', GIVEN, publicProfile.pageAgree],
  ])('shows a doctor who %s every word the yes is for', (_, consent, button) => {
    const html = render(<PublicProfilePage />, { ...MINE, consent });
    expect(html).toContain(button);
    for (const texts of [
      MINE.page.about,
      MINE.specialty,
      ...MINE.page.focusAreas,
      ...MINE.page.career.map(({ title }) => title),
    ]) {
      for (const [language, text] of Object.entries(texts)) {
        expect(html).toMatch(new RegExp(`lang="${language}"[^>]*>${text}<`));
      }
    }
    // The dashboard's language first, then the default one; German last, and why it is not public.
    expect(languagesOf(html)).toEqual(['en', 'ar', 'de']);
    expect(html.split(doctorPage.notOffered)).toHaveLength(2);
  });

  it('says in a language what its readers see there while a translation is missing', () => {
    const html = render(<PublicProfilePage />, MINE);
    const german = html.slice(html.indexOf('<h3 lang="de"'));
    expect(german).toMatch(/lang="ar"[^>]*>متابعة السكري</);
    expect(german).not.toContain('Diabetes care');
  });

  it('names no language where there is only one', () => {
    const page = { ...MINE.page, about: { en: 'I listen first.' }, focusAreas: [], career: [] };
    const one = { ...MINE, specialty: { en: 'General practice' }, page };
    const html = render(<PublicProfilePage />, { ...one, locales: ['en'], defaultLocale: 'en' });
    expect(html).toContain('I listen first.');
    expect(languagesOf(html)).toEqual([]);
    expect(html).not.toContain('<dl');
    // With a second language on offer it is said, because the other one is still missing.
    expect(languagesOf(render(<PublicProfilePage />, one))).toEqual(['en']);
  });
});

describe('one’s own photo (BR-24)', () => {
  const PICTURE = {
    id: '60000000-0000-4000-8000-000000000001',
    width: 512,
    height: 512,
    widths: [96, 256, 512],
  };
  const CONSENT_POINTS = [
    myPhoto.consentWhere,
    myPhoto.consentPublic,
    myPhoto.consentThisOne,
    myPhoto.consentWithdraw,
    myPhoto.consentCopies,
    myPhoto.consentWithout,
  ];

  /** Only the part about the photo: the page has another consent beside it. */
  function photoPart(change: Partial<MyPublicProfileDto>): string {
    const html = render(<PublicProfilePage />, { ...MINE, ...change });
    const start = html.indexOf('<section aria-labelledby="profile-photo"');
    return html.slice(start, html.indexOf('</section>', start));
  }

  it('asks for no consent before there is a photo', () => {
    const html = photoPart({});
    expect(html).toContain(myPhoto.none);
    expect(html).toContain(`>${initialsOf(MINE.firstName, MINE.lastName, 'en')}<`);
    expect(html).toContain(myPhoto.choose);
    expect(html).not.toContain(myPhoto.waiting);
    expect(html).not.toContain(myPhoto.consentTitle);
    expect(html).not.toContain(myPhoto.agree);
    expect(html).not.toContain(myPhoto.remove);
  });

  it('says everything a yes to the photo means beside the one it is for', () => {
    const html = photoPart({ consent: GIVEN, photo: { picture: PICTURE, state: 'WAITING' } });
    expect(html).toContain(`/api/v1/practices/${PRACTICE_ID}/pictures/${PICTURE.id}/256`);
    expect(html).toContain('Waits for your agreement');
    expect(html).toContain(myPhoto.willBeSeen);
    // Who sees it until then, and what happens without a yes.
    expect(html).toContain(myPhoto.waiting);
    for (const point of CONSENT_POINTS) expect(html).toContain(point);
    expect(html).toContain(DOCTOR_PHOTO_CONSENT_VERSION);
    expect(html).toContain(myPhoto.agree);
    expect(html).toContain(myPhoto.remove);
    expect(html).not.toContain(myPhoto.later);
  });

  it('keeps the words and a way back once the doctor agreed', () => {
    const agreed = { consent: GIVEN, photo: { picture: PICTURE, state: 'AGREED' } } as const;
    const html = photoPart(agreed);
    expect(html).toContain('Agreed');
    expect(html).toContain(myPhoto.seen);
    expect(html).toContain(publicProfile.consentGivenTitle);
    for (const point of CONSENT_POINTS) expect(html).toContain(point);
    expect(html).toContain(myPhoto.withdraw);
    expect(html).not.toContain(myPhoto.agree);
    expect(html).not.toContain(myPhoto.waiting);
    // Nobody sees it while practice management hides the profile, or the page has no team.
    expect(photoPart({ ...agreed, hidden: true })).toContain(myPhoto.willBeSeen);
    expect(photoPart({ ...agreed, teamShown: false })).toContain(myPhoto.willBeSeen);
  });

  it('says that the profile needs a yes of its own', () => {
    const html = photoPart({ photo: { picture: PICTURE, state: 'AGREED' } });
    expect(html).toContain(myPhoto.later);
    expect(html).toContain(myPhoto.willBeSeen);
  });

  it('shows in the preview what patients see: the photo only after the yes to it', () => {
    const imagesIn = (state: 'WAITING' | 'AGREED'): number =>
      render(<PublicProfilePage />, { ...MINE, photo: { picture: PICTURE, state } }).split('<img')
        .length - 1;
    expect(imagesIn('WAITING')).toBe(1);
    expect(imagesIn('AGREED')).toBe(2);
  });

  it('takes a consent back also where the installation has nowhere to keep a file', () => {
    const html = photoPart({ uploads: false, photo: { picture: PICTURE, state: 'AGREED' } });
    expect(html).toContain(upload.noStorageTitle);
    expect(html).toContain(myPhoto.withdraw);
    expect(html).not.toContain('type="file"');
  });
});

describe('the form of a page about a doctor', () => {
  it('has a tab for every language that is written, also one the practice does not offer', () => {
    const form = (page: MyPublicProfileDto['page']): string =>
      render(
        <DoctorPageForm
          page={page}
          locales={['ar', 'en']}
          defaultLocale="ar"
          save={() => Promise.reject(new Error('Nothing is saved here.'))}
          onTouched={() => undefined}
          onSaved={() => undefined}
          onCancel={() => undefined}
        />,
        MINE,
      );
    const tabsOf = (html: string): readonly (string | undefined)[] =>
      [...html.matchAll(/role="tab"[^>]*><span lang="(\w+)"/g)].map(([, language]) => language);
    expect(tabsOf(form(MINE.page))).toEqual(['ar', 'en', 'de']);
    expect(tabsOf(form({ ...MINE.page, about: {}, career: [] }))).toEqual(['ar', 'en']);
  });
});
