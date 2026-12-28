import { describe, expect, it } from 'vitest';
import { localeRedirectPath } from './locale-redirect';

describe('localeRedirectPath (03 §4)', () => {
  it.each([
    ['/', null, '/ar'],
    ['/', 'en', '/en'],
    ['/', 'en-US,en;q=0.9,ar;q=0.8', '/en'],
    ['/', 'de', '/de'],
    ['/', 'fr', '/ar'],
    ['/al-noor', 'en', '/en/al-noor'],
    ['/al-noor/team', null, '/ar/al-noor/team'],
  ])('sends %s with %s to %s', (pathname, acceptLanguage, target) => {
    expect(localeRedirectPath(pathname, acceptLanguage)).toBe(target);
  });

  it.each(['/ar', '/en', '/de', '/ar/al-noor', '/fr', '/fr/al-noor'])(
    'leaves %s to the routes: a locale, or a language that answers 404',
    (pathname) => {
      expect(localeRedirectPath(pathname, 'en')).toBeUndefined();
    },
  );

  describe('where the practice offers Arabic and English, English by default (M01)', () => {
    const OFFERED = { locales: ['ar', 'en'], defaultLocale: 'en' } as const;

    it.each([
      ['/', 'de', '/en'],
      ['/', 'ar', '/ar'],
      ['/', null, '/en'],
      ['/home', 'de,ar;q=0.5', '/ar/home'],
      // A language the practice gave up, in an old link or an e-mail: the same page, in its default.
      ['/de', 'de', '/en'],
      ['/de/verify-email', 'de', '/en/verify-email'],
    ])('sends %s with %s to %s', (pathname, acceptLanguage, target) => {
      expect(localeRedirectPath(pathname, acceptLanguage, OFFERED)).toBe(target);
    });

    it.each(['/ar', '/en/home', '/fr'])('leaves %s to the routes', (pathname) => {
      expect(localeRedirectPath(pathname, 'de', OFFERED)).toBeUndefined();
    });
  });
});
