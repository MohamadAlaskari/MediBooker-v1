import { isLocale, negotiateLocale, type Locale, type OfferedLocales } from '@medibooker/i18n';

/** A first path segment in the form of a language: `/de` is a language we lack, not a page. */
const LANGUAGE_SEGMENT = /^[a-z]{2}$/;

/**
 * Where a path goes that names no language this site has for its visitor (03 §4): without one, the
 * same path under the language the visitor asks for; with one the installation's practice does not
 * offer (M01), the same path under its default language. undefined for every other path, also for a
 * language segment that `[locale]` answers with 404.
 */
export function localeRedirectPath(
  pathname: string,
  acceptLanguage: string | null,
  offered?: OfferedLocales,
): `/${Locale}${string}` | undefined {
  const [, first = ''] = pathname.split('/');
  if (LANGUAGE_SEGMENT.test(first)) {
    if (offered === undefined || !isLocale(first) || offered.locales.includes(first)) {
      return undefined;
    }
    return `/${offered.defaultLocale}${pathname.slice(first.length + 1)}`;
  }
  const path = pathname === '/' ? '' : pathname;
  return `/${negotiateLocale(acceptLanguage, offered)}${path}`;
}
