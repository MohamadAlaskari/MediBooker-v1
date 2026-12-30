import { describe, expect, it } from 'vitest';
import {
  keyPathsOf,
  PUBLIC_DOCTOR_KEY_PATHS,
  PUBLIC_PRACTICE_KEY_PATHS,
  publicPracticeRows,
  SARA,
} from '../../../test/support/public-practice-rows.js';
import { clockOf, toPublicDoctor, toPublicPractice } from './public-practice.mapper.js';

/** Sunday 2026-11-15, 10:00 in Riyadh. */
const NOW = Temporal.Instant.from('2026-11-15T07:00:00Z');

describe('toPublicPractice (BR-22, BR-24)', () => {
  it('returns exactly the allowlisted fields, whatever the rows hold', () => {
    const practice = toPublicPractice(publicPracticeRows(), NOW, undefined);
    expect(keyPathsOf(practice)).toEqual(PUBLIC_PRACTICE_KEY_PATHS);
  });

  it('keeps the other booking parameters, what a service allows and row timestamps inside the API', () => {
    const text = JSON.stringify(toPublicPractice(publicPracticeRows(), NOW, undefined));
    for (const hidden of [
      'maxHorizonDays',
      'minLeadTimeMinutes',
      'maxFutureAppointmentsPerPatient',
      'allowedInsuranceTypes',
      'updatedAt',
      'hiddenAt',
    ]) {
      expect(text).not.toContain(hidden);
    }
  });

  it('publishes what the pages of a patient need, each from its own setting', () => {
    const rows = publicPracticeRows();
    // All different, so that a swap shows.
    const settings = {
      ...rows.settings,
      insuranceTypes: ['PRIVATE', 'SELF_PAY'],
      insuranceProviderTypes: ['PUBLIC'],
      insuranceNumberTypes: ['PRIVATE'],
      cancellationDeadlineHours: 36,
      reminderHoursBefore: 12,
    };
    expect(toPublicPractice({ ...rows, settings }, NOW, undefined)).toMatchObject({
      id: rows.id,
      insuranceTypes: ['PRIVATE', 'SELF_PAY'],
      insuranceProviderTypes: ['PUBLIC'],
      insuranceNumberTypes: ['PRIVATE'],
      cancellationDeadlineHours: 36,
    });
  });

  it('publishes only the insurance types the contract names, as the columns are free text', () => {
    const rows = publicPracticeRows();
    const settings = {
      ...rows.settings,
      insuranceTypes: ['SELF_PAY', 'NOT_A_TYPE'],
      insuranceProviderTypes: ['NOT_A_TYPE', 'PUBLIC'],
      insuranceNumberTypes: ['NOT_A_TYPE'],
    };
    expect(toPublicPractice({ ...rows, settings }, NOW, undefined)).toMatchObject({
      insuranceTypes: ['SELF_PAY'],
      insuranceProviderTypes: ['PUBLIC'],
      insuranceNumberTypes: [],
    });
  });

  it('answers in the default locale without a language, and in English when asked', () => {
    const arabic = toPublicPractice(publicPracticeRows(), NOW, undefined);
    expect(arabic).toMatchObject({ locale: 'ar', name: 'مركز النور', about: 'عن المركز' });
    const english = toPublicPractice(publicPracticeRows(), NOW, 'en-GB,en;q=0.9');
    expect(english).toMatchObject({
      locale: 'en',
      name: 'Al Noor Centre',
      about: 'About the centre',
      address: 'Riyadh',
      directions: 'Free parking',
    });
    expect(english.services[0]?.name).toBe('Consultation');
    expect(english.team[0]?.specialty).toBe('Family medicine');
    expect(english.specialDays[0]?.label).toBe('Team training');
  });

  it('falls back to the default locale for a text without a translation', () => {
    const rows = publicPracticeRows({ name: { ar: 'مركز النور' } });
    expect(toPublicPractice(rows, NOW, 'en').name).toBe('مركز النور');
  });

  it('introduces the practice: the sentence, what it stands for and what to know (M01)', () => {
    expect(toPublicPractice(publicPracticeRows(), NOW, 'en')).toMatchObject({
      tagline: 'Care for the family',
      highlights: [{ icon: 'users', title: 'For the whole family', text: 'Adults and children' }],
      visitNotes: [{ icon: 'car', title: 'Parking behind the building', text: null }],
    });
  });

  it('writes an item in one language, and leaves one out that has no title to show', () => {
    const rows = publicPracticeRows();
    const highlights = [
      // Its title is not translated: the whole item reads in the default language.
      { icon: 'users', title: { ar: 'للعائلة' }, text: { ar: 'للكبار', en: 'Adults' } },
      // Its text is not translated: the title stands alone, and no Arabic below it.
      { icon: 'clock', title: { ar: 'وقت', en: 'Time' }, text: { ar: 'لأسئلتكم' } },
      { icon: 'info', title: { de: 'Nur Deutsch' }, text: {} },
    ];
    const practice = toPublicPractice({ ...rows, page: { ...rows.page, highlights } }, NOW, 'en');
    expect(practice.highlights).toEqual([
      { icon: 'users', title: 'للعائلة', text: 'للكبار' },
      { icon: 'clock', title: 'Time', text: null },
    ]);
  });

  it('gives each service its icon, and the first one for an icon the product dropped', () => {
    const rows = publicPracticeRows();
    const [service] = rows.services;
    if (service === undefined) throw new Error('fixture without a service');
    const services = [service, { ...service, icon: 'leech' }];
    expect(
      toPublicPractice({ ...rows, services }, NOW, 'en').services.map(({ icon }) => icon),
    ).toEqual(['heart-pulse', 'stethoscope']);
  });

  it('says that someone works at the desk, and never who (D14)', () => {
    const rows = publicPracticeRows();
    expect(toPublicPractice(rows, NOW, 'en').receptionTeam).toBe(true);
    expect(toPublicPractice({ ...rows, receptionTeam: false }, NOW, 'en').receptionTeam).toBe(
      false,
    );
  });

  it('computes open now in the practice zone and gives times on the wall clock', () => {
    const practice = toPublicPractice(publicPracticeRows(), NOW, undefined);
    expect(practice.openNow).toBe(true);
    expect(practice.nextChangeAt).toBe('2026-11-15T10:00:00Z');
    expect(practice.openingHours[0]).toEqual({ weekday: 1, opensAt: '09:00', closesAt: '13:00' });
    expect(practice.specialDays[0]).toEqual({
      date: '2026-11-19',
      closed: true,
      opensAt: null,
      closesAt: null,
      label: 'تدريب الفريق',
    });
  });

  it('respects a special day when it computes open now', () => {
    // Thursday 2026-11-19, 10:00 in Riyadh: closed for team training.
    const closed = toPublicPractice(
      publicPracticeRows(),
      Temporal.Instant.from('2026-11-19T07:00:00Z'),
      undefined,
    );
    expect(closed.openNow).toBe(false);
  });

  it('hides each section the practice switched off', () => {
    const rows = publicPracticeRows();
    const practice = toPublicPractice(
      {
        ...rows,
        page: {
          ...rows.page,
          showServices: false,
          showTeam: false,
          showOpeningHours: false,
          showDirections: false,
        },
      },
      NOW,
      undefined,
    );
    expect(practice).toMatchObject({
      services: [],
      team: [],
      openingHours: [],
      specialDays: [],
      openNow: null,
      nextChangeAt: null,
      directions: null,
      visitNotes: [],
      receptionTeam: false,
    });
  });

  it('shows the letters the practice chose, or the first ones of its name (W19)', () => {
    const rows = publicPracticeRows();
    expect(toPublicPractice(rows, NOW, 'en').theme.initials).toBe('من');
    const theme = { ...rows.theme, initials: null };
    expect(toPublicPractice({ ...rows, theme }, NOW, 'en').theme.initials).toBe('AN');
    expect(toPublicPractice({ ...rows, theme }, NOW, 'ar').theme.initials).toBe('م');
    expect(toPublicPractice({ ...rows, theme, name: {} }, NOW, 'ar').theme.initials).toBeNull();
  });

  it('shows the logo beside the name, or that there is none (BR-23)', () => {
    const rows = publicPracticeRows();
    expect(toPublicPractice(rows, NOW, undefined).theme.logo).toEqual(rows.logo);
    expect(toPublicPractice({ ...rows, logo: null }, NOW, undefined).theme.logo).toBeNull();
  });

  it('shows a picture only once it is described in the default language, in the practice’s order', () => {
    const files = { width: 960, height: 640, widths: [480, 960] };
    const pictures = [
      { ...files, id: 'both', alt: { ar: 'الاستقبال', en: 'The reception' } },
      { ...files, id: 'arabic', alt: { ar: 'المدخل' } },
      // Whoever reads neither language would only learn that there is a picture.
      { ...files, id: 'english', alt: { en: 'The entrance' } },
      { ...files, id: 'none', alt: {} },
    ];
    const altsIn = (locale: string) =>
      toPublicPractice(publicPracticeRows({ pictures }), NOW, locale).pictures.map(
        ({ id, alt }) => [id, alt],
      );
    expect(altsIn('ar')).toEqual([
      ['both', 'الاستقبال'],
      ['arabic', 'المدخل'],
    ]);
    expect(altsIn('en')).toEqual([
      ['both', 'The reception'],
      ['arabic', 'المدخل'],
    ]);
  });

  it.each([
    ['nobody agreed to it', { consents: [] }],
    ['the doctor agreed to another one', { consents: [{ pictureId: 'another' }] }],
    ['there is none', { pictures: [] }],
  ])('shows no photo when %s, on the page and on the one about the doctor (BR-24)', (_, change) => {
    const rows = publicPracticeRows();
    const member = { ...SARA, ...change };
    const [listed] = toPublicPractice({ ...rows, team: [member] }, NOW, undefined).team;
    expect(listed).toMatchObject({ id: SARA.id, photo: null });
    expect(toPublicDoctor(member, rows.settings, undefined)).toMatchObject({ photo: null });
  });

  it('sorts the team by last name in the locale of the response', () => {
    const rows = publicPracticeRows();
    const [member] = rows.team;
    if (member === undefined) throw new Error('fixture without a team member');
    const team = [
      { ...member, id: 'b', lastName: 'Weber' },
      { ...member, id: 'a', lastName: 'Adler' },
    ];
    const practice = toPublicPractice({ ...rows, team }, NOW, 'en');
    expect(practice.team.map((each) => each.id)).toEqual(['a', 'b']);
  });
});

describe('clockOf', () => {
  it.each([
    [0, '00:00'],
    [540, '09:00'],
    [965, '16:05'],
    [1440, '24:00'],
  ])('writes %i minutes as %s', (minutes, clock) => {
    expect(clockOf(minutes)).toBe(clock);
  });
});

describe('toPublicDoctor (BR-24)', () => {
  const { settings } = publicPracticeRows();

  it('returns exactly the allowlisted fields, in the language asked for', () => {
    const doctor = toPublicDoctor(SARA, settings, 'en');
    expect(keyPathsOf(doctor)).toEqual(PUBLIC_DOCTOR_KEY_PATHS);
    expect(doctor).toMatchObject({
      locale: 'en',
      specialty: 'Family medicine',
      about: 'Welcome to my practice.',
      focusAreas: ['Diabetes care'],
      career: [{ period: '2012 – 2018', title: 'Resident' }],
    });
  });

  it('falls back to the default language text by text, and leaves out what neither has', () => {
    const doctor = toPublicDoctor(
      {
        ...SARA,
        about: { ar: 'نص عربي' },
        focusAreas: [{ ar: 'متابعة السكري' }, { de: 'Nur Deutsch' }],
        career: [
          { period: '2019', title: { ar: 'طبيبة أسرة' } },
          { period: '2020', title: { de: 'Nur Deutsch' } },
        ],
      },
      settings,
      'en',
    );
    expect(doctor).toMatchObject({
      about: 'نص عربي',
      focusAreas: ['متابعة السكري'],
      career: [{ period: '2019', title: 'طبيبة أسرة' }],
    });
  });

  it.each([
    // Nobody can agree to it then: a CHECK of the table.
    ['nothing was written', { about: {}, focusAreas: [], career: [], pageAgreedRevision: null }],
    ['the doctor never agreed to it', { pageAgreedRevision: null }],
    ['it changed since the doctor agreed', { pageRevision: 3 }],
  ])('is no page when %s, and the practice’s page says so', (_, change) => {
    const member = { ...SARA, ...change };
    expect(toPublicDoctor(member, settings, undefined)).toBeNull();
    const [listed] = toPublicPractice(publicPracticeRows({ team: [member] }), NOW, undefined).team;
    expect(listed).toMatchObject({ id: SARA.id, hasPage: false });
    expect(JSON.stringify(listed)).not.toContain('Welcome');
  });

  it('tells the practice’s page that there is one', () => {
    const [listed] = toPublicPractice(publicPracticeRows(), NOW, undefined).team;
    expect(listed).toMatchObject({ hasPage: true });
  });
});
