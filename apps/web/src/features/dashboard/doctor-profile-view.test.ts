import { PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { describe, expect, it } from 'vitest';
import {
  agreedPhotoOf,
  doctorNameOf,
  fieldsOf,
  languageNameIn,
  languagesOffered,
  listingOf,
  missingOf,
  myListingOf,
  OFFERED_LANGUAGES,
  profileInputOf,
} from './doctor-profile-view';

const LINA = {
  id: '70000000-0000-4000-8000-000000000001',
  title: 'Dr.',
  firstName: 'Lina',
  lastName: 'Example',
  specialty: { en: 'General practice' },
  languages: ['ar', 'sw'],
  hidden: false,
  consent: true,
  membershipId: null,
  page: 'NONE' as const,
  photo: { picture: null, state: 'NONE' as const },
};

describe('the doctors’ profiles (M03 part 2b)', () => {
  it('offers the usual languages and keeps a doctor’s other ones', () => {
    expect(languagesOffered(['ar', 'sw'])).toEqual([...OFFERED_LANGUAGES, 'sw']);
    expect(languageNameIn('en', 'ar')).toBe('Arabic');
    expect(languageNameIn('en', '1')).toBe('1');
  });

  it('says whether the page shows a profile', () => {
    expect(listingOf(LINA)).toBe('LISTED');
    expect(listingOf({ hidden: false, consent: false })).toBe('NO_CONSENT');
    expect(listingOf({ hidden: true, consent: true })).toBe('HIDDEN');
  });

  it('names a doctor without what is not there', () => {
    expect(doctorNameOf(LINA)).toBe('Dr. Lina Example');
    expect(doctorNameOf({ title: null, firstName: 'Omar', lastName: 'Example' })).toBe(
      'Omar Example',
    );
  });

  it('shows a photo as patients see it only once its doctor agreed (BR-24)', () => {
    const picture = {
      id: '60000000-0000-4000-8000-000000000001',
      width: 512,
      height: 512,
      widths: [96, 256, 512],
    };
    const photoIn = (state: 'WAITING' | 'AGREED') =>
      agreedPhotoOf('practice', { picture, state })?.src;
    expect(agreedPhotoOf('practice', LINA.photo)).toBeNull();
    expect(photoIn('WAITING')).toBeUndefined();
    expect(photoIn('AGREED')).toBe(`/api/v1/practices/practice/pictures/${picture.id}/512`);
  });

  it('fills the form from a profile, or empty for a new one', () => {
    expect(fieldsOf(LINA)).toEqual({
      title: 'Dr.',
      firstName: 'Lina',
      lastName: 'Example',
      specialty: { en: 'General practice' },
      languages: ['ar', 'sw'],
    });
    expect(fieldsOf(undefined)).toEqual({
      title: '',
      firstName: '',
      lastName: '',
      specialty: {},
      languages: [],
    });
  });

  it('needs both names, and sends the rest trimmed, an empty title as none', () => {
    const fields = {
      title: '  ',
      firstName: ' Sara ',
      lastName: '',
      specialty: { ar: ' طب الأطفال ' },
      languages: ['ar'],
    };
    expect(missingOf(fields)).toEqual(['lastName']);
    expect(profileInputOf({ ...fields, lastName: 'Example' }, ['ar', 'en'])).toEqual({
      title: null,
      firstName: 'Sara',
      lastName: 'Example',
      // Every language of the practice: an empty one takes an old text away.
      specialty: { ar: 'طب الأطفال', en: '' },
      languages: ['ar'],
    });
  });

  it('says where one’s own profile stands', () => {
    const base = {
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      hidden: false,
      teamShown: true,
    } as const;
    expect(myListingOf({ ...base, consent: null })).toEqual({ state: 'NOT_AGREED', renew: false });
    const agreed = {
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      givenAt: '2026-11-29T10:00:00Z',
    };
    expect(myListingOf({ ...base, consent: agreed })).toEqual({ state: 'LISTED', renew: false });
    expect(myListingOf({ ...base, teamShown: false, consent: agreed }).state).toBe(
      'TEAM_NOT_SHOWN',
    );
    expect(
      myListingOf({ ...base, hidden: true, consent: { ...agreed, textVersion: '2026-10' } }),
    ).toEqual({ state: 'HIDDEN', renew: true });
  });
});
