import { describe, expect, it } from 'vitest';
import {
  CAREER_TITLE_MAX,
  DOCTOR_ABOUT_MAX,
  doctorPageOf,
  doctorPageStateOf,
  FOCUS_AREA_MAX,
  isEmptyDoctorPage,
  sameDoctorPage,
  storedDoctorPage,
} from './doctor-page.rules.js';

const EMPTY = { about: {}, focusAreas: [], career: [] };

describe('doctorPageOf (BR-24)', () => {
  it('takes each text trimmed, in every language of the product', () => {
    const { problems, value } = doctorPageOf(
      {
        about: { ar: ' أهلًا بكم \n\nفي عيادتي ', de: 'Willkommen', en: '  ' },
        focusAreas: [{ ar: ' متابعة السكري ', en: 'Diabetes care' }],
        career: [
          { period: ' 2012 – 2018 ', title: { ar: 'طبيبة مقيمة' } },
          { period: '  ', title: { ar: 'طبيبة أسرة' } },
          { title: { ar: 'عضوية' } },
        ],
      },
      'ar',
    );
    expect(problems).toEqual([]);
    expect(value).toEqual({
      about: { ar: 'أهلًا بكم \n\nفي عيادتي', de: 'Willkommen' },
      focusAreas: [{ ar: 'متابعة السكري', en: 'Diabetes care' }],
      career: [
        { period: '2012 – 2018', title: { ar: 'طبيبة مقيمة' } },
        { period: null, title: { ar: 'طبيبة أسرة' } },
        { period: null, title: { ar: 'عضوية' } },
      ],
    });
  });

  it('takes a page with nothing on it', () => {
    expect(doctorPageOf(EMPTY, 'ar')).toEqual({ problems: [], value: EMPTY });
  });

  it('names each item that lacks the default language, is too long or no text of one line', () => {
    const { problems } = doctorPageOf(
      {
        about: { en: 'x'.repeat(DOCTOR_ABOUT_MAX + 1), fr: 'Bonjour' },
        focusAreas: [{ en: 'Only English' }, { ar: 'x'.repeat(FOCUS_AREA_MAX + 1) }],
        career: [
          { title: { ar: 'two\nlines', en: 'x'.repeat(CAREER_TITLE_MAX + 1) } },
          { title: {} },
        ],
      },
      'ar',
    );
    expect(problems).toEqual([
      { field: 'about.en', code: 'TOO_LONG' },
      { field: 'about.fr', code: 'UNKNOWN_FIELD' },
      { field: 'focusAreas[0].ar', code: 'REQUIRED' },
      { field: 'focusAreas[1].ar', code: 'TOO_LONG' },
      { field: 'career[0].title.ar', code: 'INVALID_FORMAT' },
      { field: 'career[0].title.en', code: 'TOO_LONG' },
      { field: 'career[1].title.ar', code: 'REQUIRED' },
    ]);
  });
});

describe('storedDoctorPage', () => {
  it('reads only the fields of a page, whatever the columns hold', () => {
    expect(
      storedDoctorPage({
        about: { ar: 'نص', en: 4 },
        focusAreas: [{ ar: 'أ' }, 'odd'],
        career: [
          { period: '2019', title: { en: 'Family doctor' }, more: 1 },
          { period: 2019, title: 'odd' },
          null,
          [],
          'odd',
        ],
      }),
    ).toEqual({
      about: { ar: 'نص' },
      focusAreas: [{ ar: 'أ' }, {}],
      career: [
        { period: '2019', title: { en: 'Family doctor' } },
        { period: null, title: {} },
      ],
    });
    expect(storedDoctorPage({ about: null, focusAreas: {}, career: 'odd' })).toEqual(EMPTY);
  });
});

describe('sameDoctorPage', () => {
  const page = {
    about: { ar: 'نص', en: 'Text' },
    focusAreas: [{ ar: 'أ', en: 'A' }],
    career: [{ period: null, title: { ar: 'ب', en: 'B' } }],
  };

  it('does not mind the order of the languages, which the database chooses', () => {
    expect(
      sameDoctorPage(page, {
        about: { en: 'Text', ar: 'نص' },
        focusAreas: [{ en: 'A', ar: 'أ' }],
        career: [{ period: null, title: { en: 'B', ar: 'ب' } }],
      }),
    ).toBe(true);
  });

  it.each([
    ['a text', { ...page, about: { ar: 'نص' } }],
    ['a focus area', { ...page, focusAreas: [] }],
    ['a period', { ...page, career: [{ period: '2019', title: { ar: 'ب', en: 'B' } }] }],
    ['a step', { ...page, career: [{ period: null, title: { ar: 'ب', en: 'C' } }] }],
  ])('sees a change of %s', (_, changed) => {
    expect(sameDoctorPage(page, changed)).toBe(false);
  });
});

describe('doctorPageStateOf', () => {
  const written = { about: { en: 'Text' }, focusAreas: [], career: [], pageRevision: 2 };

  it('is NONE without a word, whatever was agreed to', () => {
    expect(isEmptyDoctorPage(EMPTY)).toBe(true);
    expect(doctorPageStateOf({ ...EMPTY, pageRevision: 3, pageAgreedRevision: 3 })).toBe('NONE');
  });

  it('is AGREED only for the revision the doctor agreed to', () => {
    expect(doctorPageStateOf({ ...written, pageAgreedRevision: null })).toBe('WAITING');
    expect(doctorPageStateOf({ ...written, pageAgreedRevision: 1 })).toBe('WAITING');
    expect(doctorPageStateOf({ ...written, pageAgreedRevision: 2 })).toBe('AGREED');
  });

  it.each([
    ['focus areas', { ...EMPTY, focusAreas: [{ en: 'A' }] }],
    ['a career', { ...EMPTY, career: [{ period: null, title: { en: 'B' } }] }],
  ])('counts %s as a page', (_, columns) => {
    expect(doctorPageStateOf({ ...columns, pageRevision: 1, pageAgreedRevision: 1 })).toBe(
      'AGREED',
    );
  });
});
