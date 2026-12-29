import { generateBrandScale } from '@medibooker/design-tokens';
import { LOCALES } from '@medibooker/i18n';
import type { Checked, FieldProblem } from '../../practice-setup/domain/practice-setup.rules.js';

/**
 * What practice management sets for the practice itself (M01): who it is and which languages it
 * offers (W17), its public page (W20) and its colours (W19). The checks here need no database; the
 * database keeps its own.
 */

/** As the operator's command that creates a practice (A04 part 2a). */
export const PRACTICE_NAME_MAX = 120;
/** One line of an address, per language. */
export const ADDRESS_MAX = 200;
/** The sentence below the practice's name, per language. */
export const TAGLINE_MAX = 160;
/** What the practice says about itself, in paragraphs, per language (BR-22). */
export const ABOUT_MAX = 1200;
/** The way to the practice, per language (BR-22). */
export const DIRECTIONS_MAX = 500;
export const LINK_MAX = 500;

/**
 * A practice's name: one line with at least two letters or digits one can see (the fillers of
 * Hangul are letters that show nothing, as in `LINE_TEXT`). Besides what every text refuses it takes
 * the marks of direction (LRM, RLM, ALM), as the command does; no override or isolate, which would
 * turn the rest of a line where the name stands.
 */
export const PRACTICE_NAME =
  /^(?=(?:.*(?![\u{115F}\u{1160}\u{3164}\u{FFA0}])[\p{L}\p{N}]){2})(?:[^\p{C}\p{Zl}\p{Zp}]|[\u{200D}\u{61C}\u{200C}\u{200E}\u{200F}])+$/u;

/** A number people dial, with what they write around it: at least three digits. */
export const PHONE = /^(?=(?:\D*\d){3})[+(\d][\d ()/.-]{1,28}\d$/;

/**
 * A plain address in ASCII: the page links it as `mailto:`, where `?`, `&`, `%` or `,` would add a
 * recipient, a subject or a text to what a person writes (security reviews of P02 and B06).
 */
export const PRACTICE_EMAIL = /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

/** The languages a practice offers, in the product's order, and the one others fall back to. */
export interface PracticeLanguages {
  readonly supportedLocales: readonly string[];
  readonly defaultLocale: string;
}

/** The languages after a change: the default is always one of those offered. */
export function languagesOf(
  change: {
    readonly supportedLocales?: readonly string[] | undefined;
    readonly defaultLocale?: string | undefined;
  },
  current: PracticeLanguages,
): Checked<PracticeLanguages> {
  const wanted = change.supportedLocales ?? current.supportedLocales;
  const supportedLocales = LOCALES.filter((locale) => wanted.includes(locale));
  const defaultLocale = change.defaultLocale ?? current.defaultLocale;
  return {
    problems: supportedLocales.some((locale) => locale === defaultLocale)
      ? []
      : [{ field: 'defaultLocale', code: 'INVALID_VALUE' }],
    value: { supportedLocales, defaultLocale },
  };
}

/** The legal pages the practice page links. */
export const LEGAL_LINKS = ['privacyPolicyUrl', 'legalNoticeUrl'] as const;
export type LegalLink = (typeof LEGAL_LINKS)[number];
export type LegalLinks = Readonly<Record<LegalLink, string | null>>;

/** Markets where a business has to name itself on its page: DE (§ 5 DDG), AT (ECG), CH (UWG). */
const LEGAL_NOTICE_MARKETS: ReadonlySet<string> = new Set(['DE', 'AT', 'CH']);

/**
 * What a page needs before it is public (health-data-security §11c): a privacy policy everywhere,
 * because the practice takes personal data there, and a legal notice where the market asks for one.
 */
export function requiredLinksOf(market: string): readonly LegalLink[] {
  return LEGAL_NOTICE_MARKETS.has(market) ? LEGAL_LINKS : ['privacyPolicyUrl'];
}

export function missingLinksOf(market: string, links: LegalLinks): readonly LegalLink[] {
  return requiredLinksOf(market).filter((link) => links[link] === null);
}

/**
 * The address of a page elsewhere, trimmed; null for none. Only https with a whole host name and
 * nothing in front of it: `https://bank.example@evil.example` leads to the second.
 */
export function linkOf(field: LegalLink, given: string | null): Checked<string | null> {
  const value = given?.trim() ?? '';
  if (value === '') return { problems: [], value: null };
  if (value.length > LINK_MAX) return { problems: [{ field, code: 'TOO_LONG' }], value: null };
  const url =
    /^https:\/\/[^\s\p{C}\\]+$/iu.test(value) && URL.canParse(value) ? new URL(value) : null;
  const plain = url?.username === '' && url.password === '' && url.hostname.includes('.');
  return plain
    ? { problems: [], value }
    : { problems: [{ field, code: 'INVALID_FORMAT' }], value: null };
}

export const THEME_PRESETS = ['TEAL', 'OCEAN', 'INDIGO', 'VIOLET', 'GRAPHITE', 'CUSTOM'] as const;
export type ThemePresetName = (typeof THEME_PRESETS)[number];

/** A colour as people type it, in either case. */
export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
/** One or two letters or digits one can see: letters of any script, without marks. */
export const INITIALS = /^(?:(?![\u{115F}\u{1160}\u{3164}\u{FFA0}])[\p{L}\p{N}]){1,2}$/u;

export interface ThemeColors {
  readonly preset: ThemePresetName;
  readonly customColor: string | null;
  /** The eleven steps of an own colour, 50 to 950; none with a preset. */
  readonly scale: readonly string[];
  /** Whether the own colour was made darker so that text on it can be read (BR-23). */
  readonly adjusted: boolean;
}

/**
 * The colours after a change (BR-23): a preset, or an own colour with its scale. The server makes
 * the scale: what a client sends is only the colour, so no unreadable one gets in.
 */
export function themeColorsOf(
  change: {
    readonly preset?: ThemePresetName | undefined;
    readonly customColor?: string | null | undefined;
  },
  current: Pick<ThemeColors, 'preset' | 'customColor'>,
): Checked<ThemeColors> {
  const preset = change.preset ?? current.preset;
  if (preset !== 'CUSTOM') {
    // A colour nobody would see: refused, so that no client takes it for saved.
    const problems: FieldProblem[] =
      typeof change.customColor === 'string'
        ? [{ field: 'customColor', code: 'INVALID_VALUE' }]
        : [];
    return { problems, value: { preset, customColor: null, scale: [], adjusted: false } };
  }
  const own = change.customColor === undefined ? current.customColor : change.customColor;
  if (own === null) {
    return {
      problems: [{ field: 'customColor', code: 'REQUIRED' }],
      value: { preset, customColor: null, scale: [], adjusted: false },
    };
  }
  const customColor = own.toLowerCase();
  const { scale, adjusted } = generateBrandScale(customColor);
  return { problems: [], value: { preset, customColor, scale: Object.values(scale), adjusted } };
}

/** The practice's own letters, trimmed and composed; null for none, which means those of its name. */
export function initialsOf(given: string | null): Checked<string | null> {
  const value = (given ?? '').normalize('NFC').trim();
  if (value === '') return { problems: [], value: null };
  return INITIALS.test(value)
    ? { problems: [], value }
    : { problems: [{ field: 'initials', code: 'INVALID_FORMAT' }], value: null };
}

/** The weekend's days, each once and in the week's order. */
export function weekendOf(days: readonly number[]): readonly number[] {
  return [...new Set(days)].sort((a, b) => a - b);
}
