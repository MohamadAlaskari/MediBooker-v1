import { LOCALES, type OfferedLocales } from '@medibooker/i18n';

/**
 * The practice's languages that this web server has texts for, in the product's order; undefined
 * without any, so that nobody is led to a page that is not there. In a file of its own: the proxy
 * needs it on every request, and nothing of the API client.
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
