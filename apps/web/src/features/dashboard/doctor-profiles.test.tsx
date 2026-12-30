import {
  createTestQueryClient,
  type DoctorProfileDto,
  type DoctorProfilesDto,
  type TeamDto,
} from '@medibooker/api-client';
import { messages } from '@medibooker/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { initialsOf } from '@/lib/initials';
import { DeskContext, type Desk } from './desk-context';
import { DoctorProfilesPanel } from './doctor-profiles';

const PRACTICE_ID = '40000000-0000-4000-8000-000000000001';

const LINA: DoctorProfileDto = {
  id: '70000000-0000-4000-8000-000000000001',
  title: 'Dr.',
  firstName: 'Lina',
  lastName: 'Example',
  specialty: { en: 'General practice' },
  languages: ['ar'],
  hidden: false,
  consent: true,
  membershipId: null,
  page: 'NONE',
  photo: { picture: null, state: 'NONE' },
};
const PICTURE = {
  id: '60000000-0000-4000-8000-000000000001',
  width: 512,
  height: 512,
  widths: [96, 256, 512],
};

function panelWith(profile: DoctorProfileDto): string {
  const list: DoctorProfilesDto = {
    doctors: [profile],
    uploads: true,
    locales: ['ar', 'en'],
    defaultLocale: 'ar',
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages.en} timeZone="UTC">
      <QueryClientProvider client={createTestQueryClient()}>
        <DeskContext value={{ practiceId: PRACTICE_ID } as Desk}>
          <DoctorProfilesPanel
            list={list}
            team={{ members: [] } as unknown as TeamDto}
            onDone={() => undefined}
          />
        </DeskContext>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('the photos in the list of the doctors’ profiles (W15, BR-24)', () => {
  it('opens the photo of a doctor by a button that says whose it is', () => {
    const html = panelWith(LINA);
    expect(html).toMatch(/<button[^>]*aria-label="Photo of \u2068Dr\. Lina Example\u2069"/);
    expect(html).toContain(`>${initialsOf(LINA.firstName, LINA.lastName, 'en')}<`);
  });

  it.each([
    ['NONE', 'No photo'],
    ['WAITING', 'Photo: waits for the doctor'],
    ['AGREED', 'Photo: agreed'],
  ] as const)('says where it stands (%s)', (state, text) => {
    const picture = state === 'NONE' ? null : PICTURE;
    const html = panelWith({ ...LINA, photo: { picture, state } });
    expect(html).toContain(text);
    // The team sees one that waits too: practice management has to know which it uploaded.
    expect(html.includes(`/api/v1/practices/${PRACTICE_ID}/pictures/${PICTURE.id}/96 96w`)).toBe(
      picture !== null,
    );
  });
});
