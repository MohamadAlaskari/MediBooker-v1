import type {
  PracticePageSettingsDto,
  PracticeSettingsDto,
  PracticeThemeDto,
} from '@medibooker/api-client';
import {
  ChangePracticePageSettingsBody,
  ChangePracticeSettingsBody,
  ChangePracticeThemeBody,
} from '@medibooker/api-client/zod';
import { BRAND_PRESETS, generateBrandScale } from '@medibooker/design-tokens';
import { LOCALES } from '@medibooker/i18n';
import { describe, expect, it } from 'vitest';
import {
  colourOf,
  generalChangesOf,
  generalDraftOf,
  isEmpty,
  languagesAfter,
  missingLinksOf,
  optionsWith,
  pageChangesOf,
  pageDraftOf,
  refusalOf,
  shownAddressOf,
  shownColoursOf,
  themeAfterChoosing,
  themeChangesOf,
  themeDraftOf,
  timeBefore,
  utcOffsetOf,
  variablesOf,
  weekendKeyOf,
  weekendOptionsWith,
  wrongLanguageOf,
} from './settings-view';

const GENERAL: PracticeSettingsDto = {
  name: { ar: 'مركز النور الطبي', en: 'Al Noor Medical Center' },
  address: { en: '12 Al Noor Street' },
  phone: '012 345 6789',
  email: null,
  supportedLocales: ['ar', 'en'],
  defaultLocale: 'ar',
  timeZone: 'Asia/Riyadh',
  weekStart: 7,
  weekendDays: [5, 6],
  hourCycle: 'h23',
  numberingSystem: 'latn',
  maxHorizonDays: 90,
  minLeadTimeMinutes: 120,
  cancellationDeadlineHours: 24,
  maxFutureAppointmentsPerPatient: 2,
};

const PAGE: PracticePageSettingsDto = {
  published: false,
  requiredLinks: ['privacyPolicyUrl'],
  tagline: { en: 'For the whole family' },
  about: { en: 'Family medicine' },
  highlights: [{ icon: 'users', title: { ar: 'للعائلة', en: 'For families' }, text: {} }],
  visitNotes: [],
  directions: {},
  showServices: true,
  showOpeningHours: true,
  showTeam: true,
  showDirections: true,
  privacyPolicyUrl: null,
  legalNoticeUrl: null,
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
};

const TEAL: PracticeThemeDto = {
  preset: 'TEAL',
  customColor: null,
  scale: [],
  adjusted: false,
  initials: null,
};
const OWN = generateBrandScale('#a375e5');
const CUSTOM: PracticeThemeDto = {
  preset: 'CUSTOM',
  customColor: '#a375e5',
  scale: Object.values(OWN.scale),
  adjusted: OWN.adjusted,
  initials: 'AN',
};

describe('the general settings', () => {
  const draft = generalDraftOf(GENERAL);

  it('sends nothing while nothing differs from what is saved', () => {
    expect(generalChangesOf(GENERAL, draft)).toEqual({});
    expect(isEmpty(generalChangesOf(GENERAL, draft))).toBe(true);
    // Neither a space at the end nor an empty text is a change: the API keeps neither.
    const spaces = { ...draft, name: { ...draft.name, en: ' Al Noor Medical Center ', de: ' ' } };
    expect(generalChangesOf(GENERAL, spaces)).toEqual({});
  });

  it('sends only the fields that differ, a cleared one as none', () => {
    expect(
      generalChangesOf(GENERAL, { ...draft, phone: ' ', email: ' info@alnoor.example ' }),
    ).toEqual({ phone: null, email: 'info@alnoor.example' });
    expect(generalChangesOf(GENERAL, { ...draft, weekendDays: [6, 7], weekStart: 1 })).toEqual({
      weekendDays: [6, 7],
      weekStart: 1,
    });
  });

  it('sends the texts of every language, also of one that is not offered any more', () => {
    const { supportedLocales, defaultLocale } = languagesAfter(draft, 'ar', false, LOCALES);
    const changed = {
      ...draft,
      supportedLocales,
      defaultLocale,
      name: { ...draft.name, en: 'Al Noor' },
    };
    expect(generalChangesOf(GENERAL, changed)).toEqual({
      name: { ar: 'مركز النور الطبي', en: 'Al Noor' },
      supportedLocales: ['en'],
      defaultLocale: 'en',
    });
  });

  it('sends an emptied name without its language, so that the API can refuse it', () => {
    expect(generalChangesOf(GENERAL, { ...draft, name: { ...draft.name, en: ' ' } })).toEqual({
      name: { ar: 'مركز النور الطبي' },
    });
  });
});

describe('a change that the schema of the API refuses', () => {
  const issuesOf = (schema: typeof ChangePracticeSettingsBody | typeof ChangePracticeThemeBody) =>
    function of(change: object) {
      return schema.safeParse(change, { reportInput: true }).error?.issues ?? [];
    };

  it('is refused as the API would refuse it: with the code, the field and the rule', () => {
    const refusal = refusalOf(
      issuesOf(ChangePracticeSettingsBody)({ email: 'info', phone: 'call us', weekStart: 9 }),
    );
    expect(refusal).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(refusal.fieldErrors).toEqual(
      expect.arrayContaining([
        { field: 'email', code: 'INVALID_FORMAT', params: {} },
        { field: 'phone', code: 'INVALID_FORMAT', params: {} },
        { field: 'weekStart', code: 'TOO_LONG', params: { max: 7 } },
      ]),
    );
  });

  it('names the colour while it is half typed, and nothing when it is one', () => {
    const issues = issuesOf(ChangePracticeThemeBody);
    expect(refusalOf(issues({ customColor: '#12' })).fieldErrors).toEqual([
      { field: 'customColor', code: 'INVALID_FORMAT', params: {} },
    ]);
    expect(issues({ customColor: '#8E24AA', initials: null })).toEqual([]);
  });
});

describe('the languages of a practice', () => {
  const offered = { supportedLocales: ['ar', 'en'], defaultLocale: 'ar' } as const;
  const start = { ...offered, supportedLocales: [...offered.supportedLocales] };

  it('are in the order of the product, whatever was ticked last', () => {
    const { supportedLocales } = languagesAfter(
      { supportedLocales: ['en'], defaultLocale: 'en' },
      'ar',
      true,
      LOCALES,
    );
    expect(supportedLocales).toEqual(LOCALES.filter((code) => code === 'ar' || code === 'en'));
  });

  it('move the default to one that is left', () => {
    expect(languagesAfter(start, 'ar', false, LOCALES)).toEqual({
      supportedLocales: ['en'],
      defaultLocale: 'en',
    });
    expect(languagesAfter(start, 'en', false, LOCALES).defaultLocale).toBe('ar');
  });

  it('are never none', () => {
    const one = { supportedLocales: ['ar' as const], defaultLocale: 'ar' as const };
    expect(languagesAfter(one, 'ar', false, LOCALES)).toEqual(one);
  });
});

describe('the choices of the booking rules and formats', () => {
  it('hold the value the practice has, in its place', () => {
    expect(optionsWith([7, 14, 30], 14)).toEqual([7, 14, 30]);
    expect(optionsWith([7, 14, 30], 21)).toEqual([7, 14, 21, 30]);
  });

  it('say a time in the unit people use', () => {
    expect(timeBefore(0)).toEqual({ key: 'untilStart' });
    expect(timeBefore(30)).toEqual({ key: 'minutesBefore', count: 30 });
    expect(timeBefore(90)).toEqual({ key: 'minutesBefore', count: 90 });
    expect(timeBefore(120)).toEqual({ key: 'hoursBefore', count: 2 });
  });

  it('offer the usual weekends and the one the practice has', () => {
    const usual = weekendOptionsWith([5, 6]);
    expect(usual.map(({ key }) => key)).toEqual(['5-6', '6-7', '4-5', '5', '7', 'none']);
    expect(weekendOptionsWith([1, 3]).at(-1)).toEqual({ key: '1-3', days: [1, 3] });
    expect(weekendKeyOf([7, 6])).toBe('6-7');
  });

  it('show how far a zone is from UTC on that day', () => {
    const winter = Date.UTC(2026, 11, 28);
    expect(utcOffsetOf('Asia/Riyadh', winter)).toBe('UTC+03:00');
    expect(utcOffsetOf('Europe/Berlin', winter)).toBe('UTC+01:00');
    expect(utcOffsetOf('Europe/Berlin', Date.UTC(2026, 6, 1))).toBe('UTC+02:00');
    expect(utcOffsetOf('UTC', winter)).toBe('UTC+00:00');
  });
});

describe('the practice page', () => {
  const draft = pageDraftOf(PAGE);

  it('sends only what differs, and an emptied text as no text', () => {
    expect(pageChangesOf(PAGE, draft)).toEqual({});
    expect(
      pageChangesOf(PAGE, {
        ...draft,
        about: { en: ' ', ar: 'طب الأسرة' },
        showTeam: false,
        privacyPolicyUrl: 'https://alnoor.example/privacy ',
      }),
    ).toEqual({
      about: { ar: 'طب الأسرة' },
      showTeam: false,
      privacyPolicyUrl: 'https://alnoor.example/privacy',
    });
  });

  it('sends a list whole when one entry differs, without what nobody wrote', () => {
    const [family] = draft.highlights;
    const lab = { icon: 'test-tube', title: { ar: ' مختبر ', de: ' ' }, text: { ar: '' } } as const;
    expect(pageChangesOf(PAGE, { ...draft, highlights: [...draft.highlights, lab] })).toEqual({
      highlights: [family, { icon: 'test-tube', title: { ar: 'مختبر' }, text: {} }],
    });
    expect(pageChangesOf(PAGE, { ...draft, highlights: [] })).toEqual({ highlights: [] });
    expect(pageChangesOf(PAGE, { ...draft, visitNotes: [lab] })).toEqual({
      visitNotes: [{ icon: 'test-tube', title: { ar: 'مختبر' }, text: {} }],
    });
  });

  it('sends another icon and another order, and nothing for a space at the end', () => {
    const [family] = PAGE.highlights;
    if (family === undefined) throw new Error('the page has one');
    const two = { ...PAGE, highlights: [family, { ...family, icon: 'clock' as const }] };
    expect(
      pageChangesOf(two, { ...pageDraftOf(two), highlights: two.highlights.toReversed() }),
    ).toEqual({ highlights: two.highlights.toReversed() });
    const spaces = { ...family, title: { ...family.title, en: ' For families ' } };
    expect(pageChangesOf(PAGE, { ...draft, highlights: [spaces] })).toEqual({});
  });

  it('names what is refused in an entry by its place, as the API writes it', () => {
    const broken = { title: { ar: 'مختبر' }, text: {} };
    const issues =
      ChangePracticePageSettingsBody.safeParse(
        { highlights: [PAGE.highlights[0], broken] },
        { reportInput: true },
      ).error?.issues ?? [];
    expect(refusalOf(issues).fieldErrors).toEqual([
      expect.objectContaining({ field: 'highlights[1].icon' }),
    ]);
    // The API names a text by its language as well, whose tab then opens.
    expect(wrongLanguageOf(['highlights[1].title.ar'], 'en', ['ar', 'en'])).toBe('ar');
  });

  it('names the legal pages that are missing where the practice is', () => {
    expect(missingLinksOf(PAGE)).toEqual(['privacyPolicyUrl']);
    const german: PracticePageSettingsDto = {
      ...PAGE,
      requiredLinks: ['privacyPolicyUrl', 'legalNoticeUrl'],
      privacyPolicyUrl: 'https://praxis.example/datenschutz',
    };
    expect(missingLinksOf(german)).toEqual(['legalNoticeUrl']);
    expect(missingLinksOf({ ...german, legalNoticeUrl: 'https://praxis.example/i' })).toEqual([]);
  });

  it('shows its address as people read it', () => {
    expect(shownAddressOf('https://www.alnoor.example')).toBe('www.alnoor.example');
    expect(shownAddressOf('http://localhost:3000')).toBe('localhost:3000');
    expect(shownAddressOf('https://clinics.example/al-noor')).toBe('clinics.example/al-noor');
  });

  it('opens the language with the refused text, and stays where one is refused too', () => {
    const fields = ['about.en', 'privacyPolicyUrl'];
    expect(wrongLanguageOf(fields, 'ar', ['ar', 'en'])).toBe('en');
    expect(wrongLanguageOf([...fields, 'about.ar'], 'en', ['ar', 'en'])).toBe('en');
    expect(wrongLanguageOf(['privacyPolicyUrl'], 'ar', ['ar', 'en'])).toBeUndefined();
  });
});

describe('the colours', () => {
  it('reads a colour as people type it, and nothing else', () => {
    expect(colourOf(' #A375E5 ')).toBe('#a375e5');
    expect(colourOf('a375e5')).toBe('#a375e5');
    expect(colourOf('#a375e')).toBeUndefined();
    expect(colourOf('violet')).toBeUndefined();
    expect(colourOf('')).toBeUndefined();
  });

  it('BR-23: sends an own colour only while it is chosen, and as typed when it is none', () => {
    const teal = themeDraftOf(TEAL);
    expect(themeChangesOf(TEAL, teal)).toEqual({});
    expect(themeChangesOf(TEAL, { ...teal, preset: 'OCEAN' })).toEqual({ preset: 'OCEAN' });
    const own = { ...teal, preset: 'CUSTOM', typed: 'A375E5', colour: '#a375e5' } as const;
    expect(themeChangesOf(TEAL, own)).toEqual({ preset: 'CUSTOM', customColor: '#a375e5' });
    expect(themeChangesOf(TEAL, { ...own, typed: ' #a3 ' }).customColor).toBe('#a3');
    expect(themeChangesOf(CUSTOM, { ...themeDraftOf(CUSTOM), preset: 'TEAL' })).toEqual({
      preset: 'TEAL',
    });
    expect(themeChangesOf(CUSTOM, { ...themeDraftOf(CUSTOM), initials: ' ' })).toEqual({
      initials: null,
    });
  });

  it('starts the first own colour from the preset before it, and keeps a typed one', () => {
    const teal = themeDraftOf(TEAL);
    const violet = { ...teal, ...themeAfterChoosing(TEAL, teal, 'VIOLET') };
    expect(violet).toEqual({ ...teal, preset: 'VIOLET' });
    const first = { ...violet, ...themeAfterChoosing(TEAL, violet, 'CUSTOM') };
    expect(first.colour).toBe(BRAND_PRESETS.violet[600]);
    const typed = { ...first, typed: '#A375E5', colour: '#a375e5', preset: 'TEAL' } as const;
    expect(themeAfterChoosing(TEAL, typed, 'CUSTOM')).toEqual({ preset: 'CUSTOM' });
    expect(
      themeAfterChoosing(CUSTOM, { ...themeDraftOf(CUSTOM), preset: 'TEAL' }, 'CUSTOM'),
    ).toEqual({ preset: 'CUSTOM' });
  });

  it('BR-23: shows a saved colour as it was made, and another one as it would be', () => {
    const saved = { ...CUSTOM, scale: Object.values(BRAND_PRESETS.ocean), adjusted: false };
    const draft = themeDraftOf(saved);
    expect(shownColoursOf(saved, draft)).toEqual({ scale: BRAND_PRESETS.ocean, adjusted: false });
    expect(shownColoursOf(saved, { ...draft, colour: '#ffee00' }).adjusted).toBe(true);
    expect(shownColoursOf(saved, { ...draft, preset: 'INDIGO' })).toEqual({
      scale: BRAND_PRESETS.indigo,
      adjusted: false,
    });
  });

  it('gives an element the eleven steps as its own properties', () => {
    const variables = variablesOf(BRAND_PRESETS.teal);
    expect(Object.keys(variables)).toHaveLength(11);
    expect(variables['--brand-600']).toBe(BRAND_PRESETS.teal[600]);
  });
});
