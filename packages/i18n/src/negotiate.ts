import { DEFAULT_LOCALE, LOCALES, type Locale } from './locales.js';

/** At most this many language ranges of a header are read: nobody needs more. */
const MAX_LANGUAGE_RANGES = 20;

interface LanguageRange {
  readonly language: string;
  readonly quality: number;
}

function languageRangeOf(part: string): LanguageRange {
  const [tag = '', ...parameters] = part.split(';').map((piece) => piece.trim());
  const qualityParameter = parameters.find((parameter) => parameter.toLowerCase().startsWith('q='));
  const quality = qualityParameter === undefined ? 1 : Number(qualityParameter.slice(2));
  return {
    language: (tag.split('-')[0] ?? '').toLowerCase(),
    quality: Number.isNaN(quality) ? 0 : quality,
  };
}

/** The languages to choose from, such as those a practice offers (M01), and the one for the rest. */
export interface OfferedLocales {
  readonly locales: readonly Locale[];
  readonly defaultLocale: Locale;
}

const PRODUCT: OfferedLocales = { locales: LOCALES, defaultLocale: DEFAULT_LOCALE };

/**
 * The first language of an `Accept-Language` header, by its quality, that is offered; otherwise the
 * default one. `en-US` matches `en`. Without an offer, the product's own languages.
 */
export function negotiateLocale(
  acceptLanguage: string | null | undefined,
  { locales, defaultLocale }: OfferedLocales = PRODUCT,
): Locale {
  const ranges = (acceptLanguage ?? '')
    .split(',')
    .slice(0, MAX_LANGUAGE_RANGES)
    .map(languageRangeOf)
    .filter((range) => range.quality > 0)
    .sort((a, b) => b.quality - a.quality);
  for (const { language } of ranges) {
    const offered = locales.find((locale) => locale === language);
    if (offered !== undefined) return offered;
  }
  return defaultLocale;
}
