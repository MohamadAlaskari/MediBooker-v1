import { LOCALES } from '@medibooker/i18n';
import { pageIconOf, type PageIconName } from './page-icons.js';
import { type Checked, LINE_TEXT, storedTexts, textsOf } from './practice-setup.rules.js';

/**
 * The two lists of the public page (M01 part 2, W20): what the practice stands for, and what to know
 * before a visit. Each item is an icon, a title and a sentence.
 */

/** The bounds of the database's CHECKs on `practice_pages`. */
export const HIGHLIGHTS_MAX = 4;
export const VISIT_NOTES_MAX = 6;
/** Per language: a title of one line, and one or two sentences below it. */
export const ITEM_TITLE_MAX = 60;
export const ITEM_TEXT_MAX = 160;

/** An item as the database keeps it. */
export interface PageItem {
  readonly icon: PageIconName;
  readonly title: Readonly<Record<string, string>>;
  readonly text: Readonly<Record<string, string>>;
}

/** An item as practice management sends it; its icon is one of the list already. */
export interface PageItemInput {
  readonly icon: PageIconName;
  readonly title: Readonly<Record<string, unknown>>;
  readonly text?: Readonly<Record<string, unknown>> | undefined;
}

/**
 * The whole list in the order the page shows. As every text of the page it takes each language of
 * the product, so that one the practice does not offer now keeps its texts. A title is needed only
 * in the practice's default language, because people of another one read that until it is translated.
 */
export function pageItemsOf(
  field: string,
  items: readonly PageItemInput[],
  defaultLocale: string,
): Checked<readonly PageItem[]> {
  const checked = items.map(({ icon, title, text }, index) => {
    const name = `${field}[${String(index)}]`;
    const titles = textsOf(`${name}.title`, title, LOCALES, {
      required: [defaultLocale],
      max: ITEM_TITLE_MAX,
      pattern: LINE_TEXT,
    });
    const texts = textsOf(`${name}.text`, text ?? {}, LOCALES, {
      required: false,
      max: ITEM_TEXT_MAX,
      pattern: LINE_TEXT,
    });
    return {
      problems: [...titles.problems, ...texts.problems],
      value: { icon, title: titles.value, text: texts.value },
    };
  });
  return {
    problems: checked.flatMap(({ problems }) => problems),
    value: checked.map(({ value }) => value),
  };
}

/** A list as stored: only items, so that an odd row never reaches an answer. */
export function storedPageItems(value: unknown): readonly PageItem[] {
  if (!Array.isArray(value)) return [];
  return (value as readonly unknown[]).flatMap((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return [];
    const { icon, title, text } = item as Readonly<Record<string, unknown>>;
    return [{ icon: pageIconOf(icon, 'info'), title: storedTexts(title), text: storedTexts(text) }];
  });
}
