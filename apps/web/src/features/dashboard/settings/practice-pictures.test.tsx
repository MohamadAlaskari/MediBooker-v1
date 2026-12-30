import {
  createTestQueryClient,
  getGetPracticeLogoQueryKey,
  getListPracticePicturesQueryKey,
  type PracticeLogoDto,
  type PracticePictureDto,
  type PracticePicturesDto,
} from '@medibooker/api-client';
import { messages } from '@medibooker/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeskContext, PracticeFrameContext, type Desk, type PracticeFrame } from '../desk-context';
import { PracticeLogo } from './practice-logo';
import { PracticePictures } from './practice-pictures';

const PRACTICE_ID = '40000000-0000-4000-8000-000000000001';
const FILES = `/api/v1/practices/${PRACTICE_ID}/pictures/`;

function picture(number: number, alt: Readonly<Record<string, string>>): PracticePictureDto {
  return {
    id: `50000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    alt,
    width: 1600,
    height: 1200,
    widths: [480, 960, 1600],
  };
}

const RECEPTION = picture(1, { ar: 'مكتب الاستقبال', en: 'The reception' });
const WAITING_ROOM = picture(2, { ar: 'غرفة الانتظار', en: 'The waiting room' });

const LIST: PracticePicturesDto = {
  pictures: [RECEPTION, WAITING_ROOM],
  max: 12,
  uploads: true,
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
};

const { logo, pageItems, pictures, upload } = messages.en.dashboard;

function render(children: ReactNode, key: readonly unknown[], data: unknown): string {
  const client = createTestQueryClient();
  // It is there already: nothing asks for it while it is written as text.
  client.setDefaultOptions({ queries: { retryOnMount: false, staleTime: Infinity } });
  client.setQueryData(key, data);
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages.en} timeZone="UTC">
      <QueryClientProvider client={client}>
        <DeskContext value={{ practiceId: PRACTICE_ID } as Desk}>
          <PracticeFrameContext value={{} as PracticeFrame}>{children}</PracticeFrameContext>
        </DeskContext>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function pageWith(change: Partial<PracticePicturesDto>): string {
  return render(<PracticePictures />, getListPracticePicturesQueryKey(PRACTICE_ID), {
    ...LIST,
    ...change,
  });
}

/** The names of the buttons that have only a symbol, without the marks around a name of its own. */
function namesOf(html: string): readonly string[] {
  return [...html.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map(([, name = '']) =>
    name.replaceAll(/[\u2066-\u2069]/g, ''),
  );
}

function count(html: string, text: string): number {
  return html.split(text).length - 1;
}

describe('the pictures of the practice’s page (W20, BR-22)', () => {
  it('says what a picture will be for while there is none', () => {
    const html = pageWith({ pictures: [] });
    expect(html).toContain(pictures.empty);
    expect(html).toContain(pictures.drop);
    expect(html).toContain(upload.hint);
    expect(html).toContain(pictures.rules);
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(html).not.toContain('<li');
  });

  it('lists them in the order of the page, each with buttons that say which one they are for', () => {
    const html = pageWith({});
    expect(html.indexOf(RECEPTION.id)).toBeLessThan(html.indexOf(WAITING_ROOM.id));
    expect(html).toContain(`${FILES}${RECEPTION.id}/480 480w`);
    expect(namesOf(html)).toEqual([
      'Move The reception up',
      'Move The reception down',
      'Edit The reception',
      'Move The waiting room up',
      'Move The waiting room down',
      'Edit The waiting room',
    ]);
    expect(html).not.toContain(pictures.empty);
  });

  it('has nothing to move where there is only one', () => {
    expect(namesOf(pageWith({ pictures: [RECEPTION] }))).toEqual(['Edit The reception']);
  });

  it('marks the first described one as the picture at the top of the page', () => {
    const entries = pageWith({ pictures: [picture(3, {}), RECEPTION, WAITING_ROOM] }).split('<li');
    expect(entries.map((entry) => entry.includes(pictures.atTop))).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });

  it('says that a picture nobody described is not on the page', () => {
    const html = pageWith({ pictures: [RECEPTION, picture(3, {})] });
    expect(count(html, pictures.noDescription)).toBe(1);
    expect(count(html, pictures.notOnPage)).toBe(1);
    // It has no words of its own, so its buttons say where it stands.
    expect(namesOf(html)).toContain('Edit picture 2');
  });

  it('keeps one off the page that lacks the words everybody falls back to', () => {
    const html = pageWith({ pictures: [picture(3, { en: 'The laboratory' })] });
    expect(html).toContain('The laboratory');
    expect(html).toContain(pictures.notOnPage);
    expect(html).not.toContain(pictures.atTop);
  });

  it('names the languages a description is missing in', () => {
    const html = pageWith({ pictures: [picture(3, { ar: 'المختبر' })] });
    expect(html).toContain('المختبر');
    expect(html).toContain(pageItems.notTranslated.replace('{languages}', ''));
    expect(html).toContain('English');
    expect(html).not.toContain(pictures.notOnPage);
  });

  it('has no way to add one once the page is full, and says why', () => {
    const html = pageWith({ max: 2 });
    expect(html).toContain('You have 2 of 2 pictures. Remove one to add another.');
    expect(html).not.toContain(pictures.drop);
    expect(html).not.toContain('type="file"');
  });

  it('keeps the pictures in reach where the installation can take no files', () => {
    const html = pageWith({ uploads: false });
    expect(html).toContain(upload.noStorageTitle);
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain(pictures.rules);
    expect(namesOf(html)).toContain('Edit The reception');
    expect(pageWith({ uploads: false, pictures: [] })).not.toContain(pictures.empty);
  });
});

describe('the practice’s logo (W19, BR-23)', () => {
  const PLATE = 'data-slot="practice-mark"';

  function cardWith(saved: PracticeLogoDto): string {
    return render(<PracticeLogo />, getGetPracticeLogoQueryKey(PRACTICE_ID), saved);
  }

  const SAVED: PracticeLogoDto = {
    picture: { id: 'logo', width: 512, height: 180, widths: [512] },
    uploads: true,
  };

  it('offers to upload one while there is none', () => {
    const html = cardWith({ picture: null, uploads: true });
    expect(html).toContain(logo.upload);
    expect(html).toContain(logo.hint);
    expect(html).not.toContain(logo.remove);
    expect(html).not.toContain('<img');
  });

  it('shows the one there is, to replace or remove', () => {
    const html = cardWith(SAVED);
    expect(html).toContain(PLATE);
    expect(html).toContain(`${FILES}logo/512`);
    expect(html).toContain(logo.replace);
    expect(html).toContain(logo.remove);
    expect(html).not.toContain(logo.upload);
  });

  it('can still remove one where the installation takes no files any more', () => {
    const html = cardWith({ ...SAVED, uploads: false });
    expect(html).toContain(upload.noStorageTitle);
    expect(html).toContain(logo.remove);
    expect(html).not.toContain('type="file"');
  });
});
