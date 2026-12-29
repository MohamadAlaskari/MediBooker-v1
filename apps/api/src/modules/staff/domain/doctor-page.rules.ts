import { LOCALES } from '@medibooker/i18n';
import {
  type Checked,
  LINE_TEXT,
  LINES_TEXT,
  storedTexts,
  textsOf,
} from '../../practice-setup/domain/practice-setup.rules.js';

/**
 * The page about a doctor (M01 part 2, BR-24): a text, the focus areas and the career, written by
 * practice management or by the doctor, and public only once the doctor agreed to exactly this text.
 */

/** The bounds of the database's CHECKs on `staff_members`. */
export const FOCUS_AREAS_MAX = 8;
export const CAREER_MAX = 10;
/** Per language: a few paragraphs, a focus area of a few words, a step of the career in one line. */
export const DOCTOR_ABOUT_MAX = 1500;
export const FOCUS_AREA_MAX = 60;
export const CAREER_TITLE_MAX = 120;
/** For example "2012" or "2012 – 2018". */
export const CAREER_PERIOD_MAX = 20;

type Texts = Readonly<Record<string, string>>;

/** A step of the career: when, if it says so, and what, per language. */
export interface CareerStep {
  readonly period: string | null;
  readonly title: Texts;
}

/** What the page says, as the database keeps it. */
export interface DoctorPageTexts {
  readonly about: Texts;
  readonly focusAreas: readonly Texts[];
  readonly career: readonly CareerStep[];
}

/** The same as someone sends it; the form of a period is checked already. */
export interface DoctorPageInput {
  readonly about: Readonly<Record<string, unknown>>;
  readonly focusAreas: readonly Readonly<Record<string, unknown>>[];
  readonly career: readonly {
    readonly period?: string | null | undefined;
    readonly title: Readonly<Record<string, unknown>>;
  }[];
}

/**
 * The whole page, checked. As the texts of the practice's page it takes each language of the
 * product, and an item is needed in the practice's default language, because people of another one
 * read that until it is translated.
 */
export function doctorPageOf(
  input: DoctorPageInput,
  defaultLocale: string,
): Checked<DoctorPageTexts> {
  const about = textsOf('about', input.about, LOCALES, {
    required: false,
    max: DOCTOR_ABOUT_MAX,
    pattern: LINES_TEXT,
  });
  const focusAreas = input.focusAreas.map((area, index) =>
    textsOf(`focusAreas[${String(index)}]`, area, LOCALES, {
      required: [defaultLocale],
      max: FOCUS_AREA_MAX,
      pattern: LINE_TEXT,
    }),
  );
  const career = input.career.map(({ period, title }, index) => {
    const titles = textsOf(`career[${String(index)}].title`, title, LOCALES, {
      required: [defaultLocale],
      max: CAREER_TITLE_MAX,
      pattern: LINE_TEXT,
    });
    const when = period?.trim() ?? '';
    return {
      problems: titles.problems,
      value: { period: when === '' ? null : when, title: titles.value },
    };
  });
  return {
    problems: [about, ...focusAreas, ...career].flatMap(({ problems }) => problems),
    value: {
      about: about.value,
      focusAreas: focusAreas.map(({ value }) => value),
      career: career.map(({ value }) => value),
    },
  };
}

/** The columns of `staff_members` a page is kept in. */
export interface DoctorPageColumns {
  readonly about: unknown;
  readonly focusAreas: unknown;
  readonly career: unknown;
}

/** A page as stored: only its own fields, so that an odd row never reaches an answer. */
export function storedDoctorPage({
  about,
  focusAreas,
  career,
}: DoctorPageColumns): DoctorPageTexts {
  const listOf = (value: unknown): readonly unknown[] =>
    Array.isArray(value) ? (value as readonly unknown[]) : [];
  return {
    about: storedTexts(about),
    focusAreas: listOf(focusAreas).map(storedTexts),
    career: listOf(career).flatMap((step) => {
      if (typeof step !== 'object' || step === null || Array.isArray(step)) return [];
      const { period, title } = step as Readonly<Record<string, unknown>>;
      return [{ period: typeof period === 'string' ? period : null, title: storedTexts(title) }];
    }),
  };
}

export function isEmptyDoctorPage({ about, focusAreas, career }: DoctorPageTexts): boolean {
  return Object.keys(about).length === 0 && focusAreas.length === 0 && career.length === 0;
}

/** Whether two pages say the same: the database gives the languages back in its own order. */
export function sameDoctorPage(one: DoctorPageTexts, other: DoctorPageTexts): boolean {
  const ordered = (texts: Texts): readonly (readonly [string, string])[] =>
    Object.entries(texts).sort(([a], [b]) => (a < b ? -1 : 1));
  const written = ({ about, focusAreas, career }: DoctorPageTexts): string =>
    JSON.stringify([
      ordered(about),
      focusAreas.map(ordered),
      career.map(({ period, title }) => [period, ordered(title)]),
    ]);
  return written(one) === written(other);
}

/** Every change of the page counts its revision up; the doctor agrees to one of them. */
export interface DoctorPageRevisions {
  readonly pageRevision: number;
  readonly pageAgreedRevision: number | null;
}

/**
 * Whether the doctor agreed to the page as it is now. Without a word on it nobody can (a CHECK of
 * the table), so this alone says whether there is a page to show.
 */
export function isPageAgreed({ pageRevision, pageAgreedRevision }: DoctorPageRevisions): boolean {
  return pageAgreedRevision === pageRevision;
}

/** No page, one the doctor has yet to agree to, or one the doctor agreed to as it is now. */
export const DOCTOR_PAGE_STATES = ['NONE', 'WAITING', 'AGREED'] as const;
export type DoctorPageState = (typeof DOCTOR_PAGE_STATES)[number];

export function doctorPageStateOf(row: DoctorPageColumns & DoctorPageRevisions): DoctorPageState {
  if (isEmptyDoctorPage(storedDoctorPage(row))) return 'NONE';
  return isPageAgreed(row) ? 'AGREED' : 'WAITING';
}
