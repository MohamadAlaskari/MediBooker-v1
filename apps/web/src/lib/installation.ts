import type { PublicInstallationDto } from '@medibooker/api-client';
import { DEFAULT_LOCALE, LOCALES, type OfferedLocales } from '@medibooker/i18n';

/** The installation's practice as the frame of every page shows it (ADR 0016, M01). */
export interface Installation extends OfferedLocales {
  readonly id: string;
  /** In the language of the page; null for a practice without a name. */
  readonly name: string | null;
  /** The letters of its mark: its own, or those of its name; empty for a practice without either. */
  readonly initials: string;
  /** Whether its practice page is public: only then do patients book online. */
  readonly published: boolean;
}

/**
 * The practice's languages that this web server has texts for, in the product's order; undefined
 * without any, so that nobody is led to a page that is not there.
 */
export function offeredLocalesOf({
  supportedLocales,
  defaultLocale,
}: {
  readonly supportedLocales: readonly string[];
  readonly defaultLocale: string;
}): OfferedLocales | undefined {
  const locales = LOCALES.filter((locale) => supportedLocales.includes(locale));
  const [first] = locales;
  if (first === undefined) return undefined;
  return { locales, defaultLocale: locales.find((locale) => locale === defaultLocale) ?? first };
}

/** What the frames need of the API's answer. */
export function installationOf(practice: PublicInstallationDto): Installation {
  const { id, name, published, theme } = practice;
  const offered = offeredLocalesOf(practice) ?? { locales: LOCALES, defaultLocale: DEFAULT_LOCALE };
  return { id, name, initials: theme.initials ?? '', published, ...offered };
}
