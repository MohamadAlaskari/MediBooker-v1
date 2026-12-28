import type { PublicInstallationDto } from '@medibooker/api-client';
import { describe, expect, it } from 'vitest';
import { installationOf, offeredLocalesOf } from './installation';

describe('offeredLocalesOf (M01)', () => {
  it("keeps the practice's languages in the product's order, with its default", () => {
    expect(offeredLocalesOf({ supportedLocales: ['en', 'ar'], defaultLocale: 'en' })).toEqual({
      locales: ['ar', 'en'],
      defaultLocale: 'en',
    });
  });

  it('leaves out a language this web server has no texts for, also as the default', () => {
    expect(offeredLocalesOf({ supportedLocales: ['fr', 'de'], defaultLocale: 'fr' })).toEqual({
      locales: ['de'],
      defaultLocale: 'de',
    });
  });

  it('is undefined without any, so that nobody is led to a page that is not there', () => {
    expect(offeredLocalesOf({ supportedLocales: ['fr'], defaultLocale: 'fr' })).toBeUndefined();
  });
});

describe('installationOf (ADR 0016)', () => {
  const PRACTICE: PublicInstallationDto = {
    id: '40000000-0000-4000-8000-000000000001',
    slug: 'al-noor',
    published: true,
    name: 'Al Noor Medical Centre',
    locale: 'en',
    defaultLocale: 'ar',
    supportedLocales: ['ar', 'en'],
    theme: { preset: 'TEAL', scale: [], adjusted: false, initials: 'AN' },
  } as unknown as PublicInstallationDto;

  it('gives the frames what they show', () => {
    expect(installationOf(PRACTICE)).toEqual({
      id: PRACTICE.id,
      name: 'Al Noor Medical Centre',
      initials: 'AN',
      published: true,
      locales: ['ar', 'en'],
      defaultLocale: 'ar',
    });
  });

  it('offers every language where the practice names none that is known here', () => {
    const { locales, defaultLocale } = installationOf({ ...PRACTICE, supportedLocales: ['fr'] });
    expect(locales).toEqual(['ar', 'de', 'en']);
    expect(defaultLocale).toBe('ar');
  });
});
