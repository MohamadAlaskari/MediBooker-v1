import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, getDirection, isLocale, LOCALES, negotiateLocale } from './index.js';

describe('LOCALES', () => {
  it('equals locales.json, which config files read without a build', () => {
    const file = readFileSync(new URL('../locales.json', import.meta.url), 'utf8');
    expect(JSON.parse(file)).toEqual(LOCALES);
  });

  it('has Arabic as the default', () => {
    expect(DEFAULT_LOCALE).toBe('ar');
  });

  it.each([
    ['ar', true],
    ['en', true],
    // German since 2026-12-01 (the user may sell in Germany too); French is none of them.
    ['de', true],
    ['fr', false],
    ['', false],
    [undefined, false],
  ])('isLocale(%s) is %s', (value, expected) => {
    expect(isLocale(value)).toBe(expected);
  });
});

describe('getDirection', () => {
  it.each([
    ['ar', 'rtl'],
    ['fa', 'rtl'],
    ['he', 'rtl'],
    ['ur', 'rtl'],
    ['en', 'ltr'],
    ['de', 'ltr'],
  ])('%s is %s', (locale, direction) => {
    expect(getDirection(locale)).toBe(direction);
  });
});

describe('negotiateLocale', () => {
  it.each([
    [undefined, 'ar'],
    [null, 'ar'],
    ['', 'ar'],
    ['en', 'en'],
    ['en-US,en;q=0.9,ar;q=0.8', 'en'],
    ['ar;q=0.5,en;q=0.9', 'en'],
    ['de,fr;q=0.9', 'de'],
    ['de-AT,en;q=0.1', 'de'],
    ['fr,it;q=0.9', 'ar'],
    ['fr,en;q=0.1', 'en'],
    ['*', 'ar'],
    ['en;q=0', 'ar'],
    ['en;q=nonsense', 'ar'],
    ['EN-gb', 'en'],
  ])('reads %s as %s', (header, locale) => {
    expect(negotiateLocale(header)).toBe(locale);
  });

  it('reads only the first 20 language ranges of a long header', () => {
    expect(negotiateLocale(`${Array.from({ length: 20 }, () => 'fr').join(',')},en`)).toBe('ar');
  });

  // M01: a practice offers some of the product's languages, with a default of its own.
  it.each([
    ['de,en;q=0.9', 'en'],
    ['de', 'en'],
    [null, 'en'],
    ['ar;q=0.2', 'ar'],
  ])('reads %s as %s where a practice offers Arabic and English', (header, locale) => {
    expect(negotiateLocale(header, { locales: ['ar', 'en'], defaultLocale: 'en' })).toBe(locale);
  });
});
