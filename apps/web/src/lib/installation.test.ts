import type { PublicInstallationDto } from '@medibooker/api-client';
import { describe, expect, it } from 'vitest';
import { installationOf } from './installation';

describe('installationOf (ADR 0016)', () => {
  const PRACTICE: PublicInstallationDto = {
    id: '40000000-0000-4000-8000-000000000001',
    slug: 'al-noor',
    published: true,
    name: 'Al Noor Medical Centre',
    locale: 'en',
    defaultLocale: 'ar',
    supportedLocales: ['ar', 'en'],
    theme: { preset: 'TEAL', scale: [], adjusted: false, initials: 'AN', logo: null },
  } as unknown as PublicInstallationDto;

  it('gives the frames what they show', () => {
    expect(installationOf(PRACTICE)).toEqual({
      id: PRACTICE.id,
      name: 'Al Noor Medical Centre',
      initials: 'AN',
      logo: null,
      published: true,
      locales: ['ar', 'en'],
      defaultLocale: 'ar',
    });
  });

  it('gives them the logo at the address that needs no public page', () => {
    const picture = { id: PRACTICE.id, width: 240, height: 80, widths: [240] };
    const { logo } = installationOf({ ...PRACTICE, theme: { ...PRACTICE.theme, logo: picture } });
    expect(logo?.src).toBe(`/api/v1/public/installation/logo/${PRACTICE.id}/240`);
  });

  it('offers every language where the practice names none that is known here', () => {
    const { locales, defaultLocale } = installationOf({ ...PRACTICE, supportedLocales: ['fr'] });
    expect(locales).toEqual(['ar', 'de', 'en']);
    expect(defaultLocale).toBe('ar');
  });
});
