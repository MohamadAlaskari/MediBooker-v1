import { describe, expect, it } from 'vitest';
import { offeredLocalesOf } from './offered-locales';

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
