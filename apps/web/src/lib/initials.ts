const ZERO_WIDTH_NON_JOINER = String.fromCodePoint(0x20_0c);

function firstGrapheme(text: string, locale: string): string {
  const [first] = new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text.trim());
  return first?.segment ?? '';
}

/** Tashkeel, the superscript alef and the tatweel: an avatar shows the bare letter. */
const ARABIC_MARKS = /[\u{064B}-\u{065F}\u{0670}\u{0640}]/gu;

/** The article of a family name, ال or ٱل before more letters, or آل before another word. */
const FAMILY_ARTICLE = /^(?:[\u{0627}\u{0671}]\u{0644}(?=\p{L})|\u{0622}\u{0644}\s+)/u;

/**
 * The letters of an avatar: the first of each name, in capitals where a script has them, and of a
 * family name the first after its article, which most Arabic ones have. Kept apart by a
 * non-joiner, so that two Arabic letters do not join into one word.
 */
export function initialsOf(firstName: string, lastName: string, locale: string): string {
  const bare = (name: string): string => name.replaceAll(ARABIC_MARKS, '').trim();
  return [bare(firstName), bare(lastName).replace(FAMILY_ARTICLE, '')]
    .map((name) => firstGrapheme(name, locale).toLocaleUpperCase(locale))
    .filter((letter) => letter !== '')
    .join(ZERO_WIDTH_NON_JOINER);
}

/** The same for a name in one piece, as the API names a person: its first word and its last. */
export function fullNameInitialsOf(name: string, locale: string): string {
  const [first = '', ...others] = name.trim().split(/\s+/u);
  return initialsOf(first, others.at(-1) ?? '', locale);
}

/** The letters of an account that carries no name, from its address: "nour.khalil@…" gives NK. */
export function emailInitialsOf(email: string, locale: string): string {
  const [address = ''] = email.split('@');
  const [first = '', second = ''] = address.split(/[^\p{L}\p{M}]+/u).filter((part) => part !== '');
  return initialsOf(first, second, locale);
}
