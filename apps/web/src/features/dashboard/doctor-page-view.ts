import type { DoctorPageDto, DoctorPageInputDto } from '@medibooker/api-client';
import { isWritten, keptTexts, shownIn, type ShownText, type Texts } from './written-texts';

/**
 * The page about a doctor while practice management or the doctor writes it (BR-24), without React:
 * the rows of its lists keep a key, so that a field stays the same one while others come and go.
 */
export interface AreaDraft {
  readonly key: string;
  readonly text: Texts;
}

export interface StepDraft {
  readonly key: string;
  /** Such as "2012 – 2018": the same in every language. */
  readonly period: string;
  readonly title: Texts;
}

export interface DoctorPageDraft {
  readonly about: Texts;
  readonly focusAreas: readonly AreaDraft[];
  readonly career: readonly StepDraft[];
}

/** What the page says, whatever its state. */
type DoctorPageWords = Pick<DoctorPageDto, 'about' | 'focusAreas' | 'career'>;

/** Every text of the page, each in its languages. */
export function doctorPageTextsOf({
  about,
  focusAreas,
  career,
}: DoctorPageWords): readonly Texts[] {
  return [about, ...focusAreas, ...career.map(({ title }) => title)];
}

/** The page as its readers see it in one language (`toPublicDoctor` of the API). */
export interface DoctorPageInLanguage {
  readonly about: ShownText | undefined;
  readonly focusAreas: readonly ShownText[];
  readonly career: readonly { readonly period: string | null; readonly title: ShownText }[];
}

export function doctorPageIn(
  { about, focusAreas, career }: DoctorPageWords,
  language: string,
  defaultLocale: string,
): DoctorPageInLanguage {
  const shown = (texts: Texts): ShownText | undefined => shownIn(texts, language, defaultLocale);
  return {
    about: shown(about),
    focusAreas: focusAreas.flatMap((area) => shown(area) ?? []),
    career: career.flatMap(({ period, title }) => {
      const what = shown(title);
      return what === undefined ? [] : [{ period, title: what }];
    }),
  };
}

export function doctorPageDraftOf({ about, focusAreas, career }: DoctorPageWords): DoctorPageDraft {
  return {
    about,
    focusAreas: focusAreas.map((text, index) => ({ key: `area-${String(index)}`, text })),
    career: career.map(({ period, title }, index) => ({
      key: `step-${String(index)}`,
      period: period ?? '',
      title,
    })),
  };
}

/** Without the rows nobody wrote in: they say nothing, and the page would refuse them. */
export function withoutEmptyRows({ about, focusAreas, career }: DoctorPageDraft): DoctorPageDraft {
  return {
    about,
    focusAreas: focusAreas.filter(({ text }) => isWritten(text)),
    career: career.filter(({ period, title }) => period.trim() !== '' || isWritten(title)),
  };
}

/** The page as the API takes it; the revision is the one that was changed. */
export function doctorPageInputOf(
  { about, focusAreas, career }: DoctorPageDraft,
  revision: number,
): DoctorPageInputDto {
  return {
    about: keptTexts(about),
    focusAreas: focusAreas.map(({ text }) => keptTexts(text)),
    career: career.map(({ period, title }) => ({
      period: period.trim() === '' ? null : period.trim(),
      title: keptTexts(title),
    })),
    revision,
  };
}

/**
 * What is still missing, by the API's names of the fields: each entry needs the practice's default
 * language, which people of another one read until it is translated.
 */
export function missingTextsOf(
  { focusAreas, career }: DoctorPageDraft,
  defaultLocale: string,
): readonly string[] {
  const isMissing = (texts: Texts): boolean => keptTexts(texts)[defaultLocale] === undefined;
  return [
    ...focusAreas.flatMap(({ text }, index) =>
      isMissing(text) ? [`focusAreas[${String(index)}].${defaultLocale}`] : [],
    ),
    ...career.flatMap(({ title }, index) =>
      isMissing(title) ? [`career[${String(index)}].title.${defaultLocale}`] : [],
    ),
  ];
}
