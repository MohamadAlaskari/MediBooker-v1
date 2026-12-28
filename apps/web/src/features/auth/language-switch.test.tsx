import { messages } from '@medibooker/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LanguageSwitch } from './language-switch';

vi.mock('next/navigation', () => ({ usePathname: () => '/en/sign-in' }));

function switchWith(locales: readonly string[] | undefined): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages.en} timeZone="UTC">
      <LanguageSwitch locales={locales} />
    </NextIntlClientProvider>,
  );
}

describe('the language switch', () => {
  it('shows the current language, with a practice’s languages or without a practice', () => {
    expect(switchWith(['de', 'en'])).toContain('aria-label="EN – English, change language"');
    expect(switchWith(undefined)).toContain('aria-label="EN – English, change language"');
  });

  it('is not there when the practice offers one language', () => {
    expect(switchWith(['en'])).toBe('');
  });
});
