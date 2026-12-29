/**
 * Texts the practice writes in each of its languages, while they are being written (W20, and the
 * page about a doctor), without React.
 */

/** A text per language, as it is being written. */
export type Texts = Readonly<Record<string, string>>;

/** As the API keeps them: trimmed, in one order, without the empty ones. */
export function keptTexts(texts: Texts): Record<string, string> {
  return Object.fromEntries(
    Object.entries(texts)
      .map(([locale, text]): [string, string] => [locale, text.trim()])
      .filter(([, text]) => text !== '')
      .toSorted(([a], [b]) => a.localeCompare(b)),
  );
}

export function isWritten(texts: Texts): boolean {
  return Object.keys(keptTexts(texts)).length > 0;
}

/** What someone reads who prefers these languages, the first first; or any, before nothing. */
export function readIn(texts: Texts, languages: readonly string[]): string {
  const kept = keptTexts(texts);
  const found = languages.find((language) => kept[language] !== undefined);
  return (found === undefined ? undefined : kept[found]) ?? Object.values(kept)[0] ?? '';
}

/**
 * The languages at least one of these texts is written in, the given ones first and in their order.
 * Who agrees to texts has to see every one of them, also in a language the practice does not offer
 * now (the security review of M01 part 2).
 */
export function writtenLanguagesOf(
  written: readonly Texts[],
  first: readonly string[],
): readonly string[] {
  const all = new Set(written.flatMap((texts) => Object.keys(keptTexts(texts))));
  const given = [...new Set(first)].filter((language) => all.has(language));
  return [...given, ...[...all].filter((language) => !given.includes(language)).toSorted()];
}

/** What a page in one language says somewhere, and the language that is written in. */
export interface ShownText {
  readonly language: string;
  readonly text: string;
}

/** As the API answers a page in this language: its own text, or that of the default language. */
export function shownIn(
  texts: Texts,
  language: string,
  defaultLocale: string,
): ShownText | undefined {
  const kept = keptTexts(texts);
  const found = [language, defaultLocale].find((each) => kept[each] !== undefined);
  const text = found === undefined ? undefined : kept[found];
  return found === undefined || text === undefined ? undefined : { language: found, text };
}

/** The languages whose readers get one of these texts in another language than their own. */
export function untranslatedIn<Language extends string>(
  written: readonly Texts[],
  languages: readonly Language[],
): readonly Language[] {
  const texts = written.map(keptTexts).filter((kept) => Object.keys(kept).length > 0);
  return languages.filter((language) => texts.some((kept) => kept[language] === undefined));
}

/** A text of one line: a line break that was typed or pasted is a space. */
export function oneLine(text: string): string {
  return text.replaceAll(/\s*[\r\n]+\s*/gu, ' ');
}

/** A list after one entry took another place. */
export function moved<Entry>(
  entries: readonly Entry[],
  from: number,
  to: number,
): readonly Entry[] {
  const entry = entries[from];
  if (entry === undefined || to < 0 || to >= entries.length) return entries;
  return entries.toSpliced(from, 1).toSpliced(to, 0, entry);
}
