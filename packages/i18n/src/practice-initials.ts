/** Tashkeel, the superscript alef and the tatweel: the mark of a practice shows the bare letter. */
const ARABIC_MARKS = /[\u{064B}-\u{065F}\u{0670}\u{0640}]/gu;
/** The article, ال or ٱل, before a word of at least two more letters. */
const ARTICLE = /^[\u{0627}\u{0671}]\u{0644}(?=\p{L}{2})/u;
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu;
const ARABIC = /^\p{Script=Arabic}/u;

/**
 * The first letter with what is written on it, as one sign: at most two marks, as many as a language
 * writes, because more of them would run out of the practice's mark over the page around it.
 */
function firstLetterOf(word: string): string {
  return /^.\p{M}{0,2}/u.exec(word)?.[0] ?? '';
}

/**
 * The letters beside a practice's name while it chose none of its own (M01, W19): the first letters
 * of its first two words, or one Arabic letter past the article, because two Arabic letters side by
 * side join into something that reads as a word. Empty for a name without a letter or digit. The
 * API and the preview of the dashboard use this one rule.
 */
export function practiceInitials(name: string): string {
  const words = name.normalize('NFC').replaceAll(ARABIC_MARKS, '').match(WORD) ?? [];
  const [first = ''] = words;
  if (ARABIC.test(first)) return firstLetterOf(first.replace(ARTICLE, ''));
  return words
    .filter((word) => !ARABIC.test(word))
    .slice(0, 2)
    .map(firstLetterOf)
    .join('')
    .toUpperCase();
}
