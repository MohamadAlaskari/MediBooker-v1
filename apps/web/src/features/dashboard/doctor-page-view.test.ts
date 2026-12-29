import type { DoctorPageDto } from '@medibooker/api-client';
import { ReplaceDoctorPageBody } from '@medibooker/api-client/zod';
import { describe, expect, it } from 'vitest';
import {
  doctorPageDraftOf,
  doctorPageIn,
  doctorPageInputOf,
  doctorPageTextsOf,
  missingTextsOf,
  withoutEmptyRows,
  type DoctorPageDraft,
} from './doctor-page-view';

const SAVED: DoctorPageDto = {
  about: { ar: 'أستمع أولًا.', en: 'I listen first.' },
  focusAreas: [{ ar: 'متابعة السكري', en: 'Diabetes care' }],
  career: [
    { period: '2019 –', title: { ar: 'طبيبة أسرة', en: 'Family doctor' } },
    { period: null, title: { ar: 'دراسة الطب' } },
  ],
  revision: 3,
  state: 'AGREED',
};

const DRAFT: DoctorPageDraft = {
  about: {},
  focusAreas: [
    { key: 'a', text: { ar: ' ', en: '' } },
    { key: 'b', text: { en: 'Vaccinations' } },
  ],
  career: [
    { key: 'c', period: ' ', title: {} },
    { key: 'd', period: '2012 – 2018', title: { en: 'Residency' } },
    { key: 'e', period: '', title: { ar: 'دراسة الطب' } },
  ],
};

describe('the page about a doctor as it is read (BR-24)', () => {
  it('holds every text once, each in its languages', () => {
    expect(doctorPageTextsOf(SAVED)).toEqual([
      SAVED.about,
      SAVED.focusAreas[0],
      { ar: 'طبيبة أسرة', en: 'Family doctor' },
      { ar: 'دراسة الطب' },
    ]);
  });

  it('says in one language what is translated, and the rest in the default one', () => {
    expect(doctorPageIn(SAVED, 'en', 'ar')).toEqual({
      about: { language: 'en', text: 'I listen first.' },
      focusAreas: [{ language: 'en', text: 'Diabetes care' }],
      career: [
        { period: '2019 –', title: { language: 'en', text: 'Family doctor' } },
        { period: null, title: { language: 'ar', text: 'دراسة الطب' } },
      ],
    });
  });

  it('leaves out, as the public page does, what neither of the two has', () => {
    expect(doctorPageIn(SAVED, 'de', 'en')).toEqual({
      about: { language: 'en', text: 'I listen first.' },
      focusAreas: [{ language: 'en', text: 'Diabetes care' }],
      career: [{ period: '2019 –', title: { language: 'en', text: 'Family doctor' } }],
    });
    expect(doctorPageIn(SAVED, 'de', 'de')).toEqual({
      about: undefined,
      focusAreas: [],
      career: [],
    });
  });
});

describe('the page about a doctor while it is written (BR-24)', () => {
  it('is the same page again when nothing changed, of the revision it was read as', () => {
    const { about, focusAreas, career, revision } = SAVED;
    expect(doctorPageInputOf(doctorPageDraftOf(SAVED), revision)).toEqual({
      about,
      focusAreas,
      career,
      revision,
    });
  });

  it('gives every row a key of its own, so that a field stays the same one', () => {
    const { focusAreas, career } = doctorPageDraftOf(SAVED);
    const keys = [...focusAreas, ...career].map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('leaves out the rows nobody wrote in, and keeps one with years only', () => {
    const { focusAreas, career } = withoutEmptyRows(DRAFT);
    expect(focusAreas.map(({ key }) => key)).toEqual(['b']);
    expect(career.map(({ key }) => key)).toEqual(['d', 'e']);
    const years = { ...DRAFT, career: [{ key: 'f', period: '2012', title: {} }] };
    expect(withoutEmptyRows(years).career).toHaveLength(1);
  });

  it('needs every entry in the default language, and names the ones without as the API does', () => {
    expect(missingTextsOf(withoutEmptyRows(DRAFT), 'ar')).toEqual([
      'focusAreas[0].ar',
      'career[0].title.ar',
    ]);
    expect(missingTextsOf(doctorPageDraftOf(SAVED), 'ar')).toEqual([]);
    // The introduction may be missing in any language: the page then has none.
    expect(missingTextsOf({ about: {}, focusAreas: [], career: [] }, 'ar')).toEqual([]);
  });

  it('sends what the schema of the API takes: trimmed, and no years as none', () => {
    const input = doctorPageInputOf(
      {
        about: { en: ' I listen first. ', ar: '' },
        focusAreas: [{ key: 'a', text: { ar: ' تطعيمات ' } }],
        career: [{ key: 'c', period: ' ', title: { ar: 'دراسة الطب' } }],
      },
      0,
    );
    expect(input).toEqual({
      about: { en: 'I listen first.' },
      focusAreas: [{ ar: 'تطعيمات' }],
      career: [{ period: null, title: { ar: 'دراسة الطب' } }],
      revision: 0,
    });
    expect(ReplaceDoctorPageBody.safeParse(input).success).toBe(true);
  });
});
