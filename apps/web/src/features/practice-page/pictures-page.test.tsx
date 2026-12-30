import type { PublicPracticeDto } from '@medibooker/api-client';
import { formats, messages } from '@medibooker/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PicturesPage } from './pictures-page';

// No router renders here: the language switch keeps the path of the page it is on.
vi.mock('next/navigation', () => ({ usePathname: () => '/en/pictures' }));

function pictureOf(number: number, alt: string): PublicPracticeDto['pictures'][number] {
  return {
    id: `50000000-0000-4000-8000-00000000000${String(number)}`,
    alt,
    width: 1600,
    height: 1200,
    widths: [480, 960, 1600],
  };
}

const PRACTICE = {
  slug: 'al-noor',
  name: 'Al Noor Medical Centre',
  supportedLocales: ['ar', 'en'],
  timeZone: 'Asia/Riyadh',
  numberingSystem: 'latn',
  hourCycle: 'h23',
  today: '2026-11-08',
  phone: null,
  about: null,
  highlights: [],
  legalNoticeUrl: null,
  privacyPolicyUrl: null,
  theme: { logo: null, initials: 'AN' },
  services: [],
  team: [],
  pictures: [pictureOf(1, 'Our reception'), pictureOf(2, 'The waiting room')],
} as unknown as PublicPracticeDto;

function render(pictures = PRACTICE.pictures): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages.en} formats={formats} timeZone="UTC">
      <PicturesPage
        practice={{ ...PRACTICE, pictures }}
        locale="en"
        home="/en"
        files={{ of: 'page', slug: 'al-noor' }}
      />
    </NextIntlClientProvider>,
  );
}

describe('PicturesPage (PW17)', () => {
  it('shows every picture with what it shows below it, which names its button', () => {
    const html = render();
    expect(html.match(/<img/g)).toHaveLength(2);
    // Said once: the words below the picture are the name.
    expect(html.match(/alt=""/g)).toHaveLength(2);
    expect(html).toMatch(
      /<button[^>]*aria-haspopup="dialog"[^>]*>.*Our reception<\/span><\/button>/,
    );
    expect(html).toContain('The waiting room');
  });

  it('says how many there are, and leads back to the page of the practice', () => {
    expect(render()).toContain('2 pictures. Select one to see it larger.');
    expect(render(PRACTICE.pictures.slice(0, 1))).toContain('One picture.');
    expect(render()).toContain('href="/en"');
    expect(render()).toContain('href="/en#contact"');
  });
});
