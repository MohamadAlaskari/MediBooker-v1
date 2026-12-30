/** The pictures of the practice's page and its logo, kept by practice management (08 M01 part 3). */
import { readFileSync } from 'node:fs';
import { isolate, messages } from '@medibooker/i18n';
import type { FileChooser, Locator, Page } from '@playwright/test';
import { filled, hook, newAddress, wordsIn, type Locale } from './support/journey';
import { exampleFile } from './support/pictures';
import { onTheDashboard, PRACTICE_MANAGEMENT } from './support/staff';
import { expect, expectAccessibleAtBothWidths, test } from './support/test';

type Files = Parameters<FileChooser['setFiles']>[0];

function textsOf(locale: Locale) {
  return messages[locale].dashboard;
}

/** What the page says to a screen reader about what just happened. */
function news(page: Page, text: string): Locator {
  return page.getByRole('status').filter({ hasText: text });
}

/** The card with the pictures of the practice's page. */
async function toPictures(page: Page, locale: Locale): Promise<Locator> {
  await page.goto(`/${locale}/dashboard/settings/page`);
  const card = page.getByRole('region', { name: textsOf(locale).pictures.title, exact: true });
  await expect(card.getByRole('listitem').or(card.getByRole('paragraph')).first()).toBeVisible();
  return card;
}

/** Chooses files as a person does: the button opens the choice, and keeps the focus. */
async function choose(page: Page, button: Locator, files: Files): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await button.click();
  await (await chooser).setFiles(files);
}

/** An example as a file of its own name, beside others that are none. */
function exampleNamed(name: string, example = 'reception') {
  return { name, mimeType: 'image/webp', buffer: readFileSync(exampleFile(example)) };
}

/** The start of a PNG, which names its size: as far as the stub reads it. */
function pngOf(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(33);
  bytes.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

/** The image has arrived and is no broken one. */
async function expectLoaded(image: Locator): Promise<void> {
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

test.describe('the pictures of the practice’s page (08 M01 part 3, W20, BR-22)', () => {
  test('are added, described and put in order', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { page: settings, pageItems: items, pictures: p } = textsOf(locale);
    const say = wordsIn(locale);
    const card = await toPictures(page, locale);
    await expect(card).toContainText(p.empty);
    await expect(card).toContainText(p.rules);
    const area = card.getByRole('button', { name: p.drop });
    await expectAccessibleAtBothWidths(page, 'a page without pictures');

    await choose(page, area, ['reception', 'waiting-room'].map(exampleFile));
    const entries = card.getByRole('listitem');
    await expect(entries).toHaveCount(2);
    await expect(
      news(page, say('dashboard.pictures.addedNews', { count: 2, total: '2' })),
    ).toHaveCount(1);
    await expect(area).toBeFocused();
    for (const entry of await entries.all()) {
      await expectLoaded(entry.locator('img'));
      await expect(entry).toContainText(p.noDescription);
      await expect(entry).toContainText(p.notOnPage);
    }
    await expectAccessibleAtBothWidths(page, 'pictures without a description');

    // The language everyone falls back to comes first: without it, the picture stays off the page.
    const unnamed = filled(p.unnamed, { number: '1' });
    await card.getByRole('button', { name: filled(items.edit, { title: unnamed }) }).click();
    const form = page.getByRole('dialog', { name: p.editTitle });
    const description = form.getByRole('textbox', { name: settings.description });
    await expectLoaded(form.locator('img'));
    await form.getByRole('tab', { name: 'English' }).click();
    await description.fill('The reception');
    await form.getByRole('button', { name: p.save }).click();
    await expect(description).toBeFocused();
    await expect(description).toHaveAttribute('lang', 'ar');
    await expect(description).toHaveAttribute('aria-invalid', 'true');
    await expect(form).toContainText(p.descriptionMissing);
    await expectAccessibleAtBothWidths(page, 'a picture that lacks its description');
    await description.fill('مكتب الاستقبال');
    await form.getByRole('button', { name: p.save }).click();
    await expect(form).toBeHidden();
    const reception = locale === 'ar' ? 'مكتب الاستقبال' : 'The reception';
    await expect(entries.first()).toContainText(reception);
    await expect(entries.first()).toContainText(p.atTop);
    await expect(entries.first()).not.toContainText(p.notOnPage);
    await expect(news(page, p.savedNews)).toHaveCount(1);
    const editIt = card.getByRole('button', {
      name: filled(items.edit, { title: isolate(reception) }),
    });
    await expect(editIt).toBeFocused();

    // Down it goes, and stays at the top of the page: the one above it has no words yet.
    await card
      .getByRole('button', { name: filled(items.moveDown, { title: isolate(reception) }) })
      .click();
    await expect(entries.last()).toContainText(reception);
    await expect(entries.last()).toContainText(p.atTop);
    await expect(
      news(page, filled(items.movedNews, { title: isolate(reception), position: '2', count: '2' })),
    ).toHaveCount(1);
    await expect(
      card.getByRole('button', { name: filled(items.moveUp, { title: isolate(reception) }) }),
    ).toBeFocused();

    // Only in the default language so far: the entry says which one is missing.
    await card.getByRole('button', { name: filled(items.edit, { title: unnamed }) }).click();
    await description.fill('غرفة الانتظار');
    await form.getByRole('button', { name: p.save }).click();
    await expect(form).toBeHidden();
    await expect(entries.first()).toContainText(
      filled(items.notTranslated, { languages: isolate('English') }),
    );
    await expect(entries.first()).toContainText(p.atTop);

    await toPictures(page, locale);
    await expect(entries.first()).toContainText('غرفة الانتظار');
    await expect(entries.last()).toContainText(reception);
  });

  test('are on the page as soon as they have a description', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { page: settings, pageItems: items, pictures: p } = textsOf(locale);
    const { title } = messages[locale].practicePage.pictures;
    const card = await toPictures(page, locale);
    const three = ['entrance', 'consulting-room', 'ultrasound'].map(exampleFile);
    await choose(page, card.getByRole('button', { name: p.drop }), three);
    await expect(card.getByRole('listitem')).toHaveCount(3);
    const form = page.getByRole('dialog', { name: p.editTitle });
    for (const [number, words] of [
      ['1', 'المدخل بلا درجات'],
      ['2', 'غرفة الفحص'],
    ] as const) {
      await card
        .getByRole('button', {
          name: filled(items.edit, { title: filled(p.unnamed, { number }) }),
        })
        .click();
      await form.getByRole('textbox', { name: settings.description }).fill(words);
      await form.getByRole('button', { name: p.save }).click();
      await expect(form).toBeHidden();
    }

    // What visitors get, and the third one is not among it.
    await page.goto(`/${locale}/dashboard/settings/page/preview`);
    const top = page.getByRole('img', { name: 'المدخل بلا درجات' });
    await expectLoaded(top);
    const section = page.getByRole('region', { name: title });
    await expect(section.getByRole('button')).toHaveCount(1);
    await section.getByRole('button', { name: 'غرفة الفحص' }).click();
    const lightbox = page.getByRole('dialog', { name: title });
    await expect(lightbox.getByRole('status')).toContainText(
      filled(messages[locale].common.picturePosition, { position: '2', count: '2' }),
    );
    await expectLoaded(lightbox.getByRole('img', { name: 'غرفة الفحص' }));
  });

  test('says of each file why it was not added', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { pictures: p, upload } = textsOf(locale);
    const { PICTURE_NOT_SUPPORTED: notSupported } = messages[locale].errors;
    const card = await toPictures(page, locale);
    const area = card.getByRole('button', { name: p.drop });
    const pdf = Buffer.from('%PDF-1.7 synthetic');
    await choose(page, area, [
      { name: 'notes.pdf', mimeType: 'application/pdf', buffer: pdf },
      { name: 'huge.png', mimeType: 'image/png', buffer: pngOf(9000, 6000) },
      exampleNamed('good.webp'),
      // Its name says one thing and its content another: the API looks at the content.
      { name: 'renamed.jpg', mimeType: 'image/jpeg', buffer: pdf },
    ]);
    await expect(card.getByRole('listitem')).toHaveCount(1);
    const alert = card.getByRole('alert');
    const both = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      ['notes.pdf', 'renamed.jpg'].map(isolate),
    );
    await expect(alert).toContainText(`${filled(p.refusedMany, { names: both })}${notSupported}`);
    await expect(alert).toContainText(
      `${filled(p.refusedOne, { name: isolate('huge.png') })}${upload.tooManyPixels}`,
    );
    await expectAccessibleAtBothWidths(page, 'files that were not added');

    // The next choice starts anew.
    await choose(page, area, exampleFile('waiting-room'));
    await expect(card.getByRole('listitem')).toHaveCount(2);
    await expect(alert).toHaveCount(0);
  });

  test('removes one only after a question, and goes on beside it', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { pageItems: items, pictures: p } = textsOf(locale);
    const card = await toPictures(page, locale);
    const entries = card.getByRole('listitem');
    const area = card.getByRole('button', { name: p.drop });
    const three = ['reception', 'waiting-room', 'entrance'].map(exampleFile);
    await choose(page, area, three);
    await expect(entries).toHaveCount(3);
    const editOf = (number: number): Locator =>
      card.getByRole('button', {
        name: filled(items.edit, { title: filled(p.unnamed, { number: String(number) }) }),
      });
    const form = page.getByRole('dialog', { name: p.editTitle });
    const question = page.getByRole('dialog', { name: p.removeTitle });

    await editOf(2).click();
    await form.getByRole('button', { name: p.remove, exact: true }).click();
    await expect(question).toContainText(p.removeBody);
    await expectAccessibleAtBothWidths(page, 'the question before a picture is removed');
    await question.getByRole('button', { name: p.removeKeep }).click();
    await expect(question).toBeHidden();
    await expect(form.getByRole('button', { name: p.remove, exact: true })).toBeFocused();

    const remove = async (): Promise<void> => {
      await form.getByRole('button', { name: p.remove, exact: true }).click();
      await question.getByRole('button', { name: p.removeConfirm }).click();
      await expect(form).toBeHidden();
      await expect(question).toBeHidden();
    };
    await remove();
    await expect(entries).toHaveCount(2);
    await expect(news(page, p.removedNews)).toHaveCount(1);
    // The next one took its place, the last leaves it to the one before, the only one to the way
    // to a new one.
    await expect(editOf(2)).toBeFocused();
    await editOf(2).click();
    await remove();
    await expect(entries).toHaveCount(1);
    await expect(editOf(1)).toBeFocused();
    await editOf(1).click();
    await remove();
    await expect(entries).toHaveCount(0);
    await expect(area).toBeFocused();
    await expect(card).toContainText(p.empty);
  });

  test('takes twelve, and says so to whoever brings more', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { pageItems: items, pictures: p } = textsOf(locale);
    const { PICTURE_LIMIT_REACHED: limit } = messages[locale].errors;
    const card = await toPictures(page, locale);
    const entries = card.getByRole('listitem');
    const area = card.getByRole('button', { name: p.drop });
    const names = Array.from({ length: 13 }, (_, index) => `room-${String(index + 1)}.webp`);
    await choose(
      page,
      area,
      names.map((name) => exampleNamed(name)),
    );
    await expect(entries).toHaveCount(12);
    // The button it was started with is gone: what stands there instead has the focus.
    const full = card.getByText(filled(p.full, { max: '12' }));
    await expect(full).toBeFocused();
    await expect(area).toHaveCount(0);
    await expect(card.getByRole('alert')).toContainText(
      `${filled(p.refusedOne, { name: isolate('room-13.webp') })}${limit}`,
    );
    await expectAccessibleAtBothWidths(page, 'a page with all pictures it can have');

    await card
      .getByRole('button', {
        name: filled(items.edit, { title: filled(p.unnamed, { number: '12' }) }),
      })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: p.remove, exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: p.removeConfirm }).click();
    await expect(entries).toHaveCount(11);
    await expect(area).toBeVisible();
  });

  test('takes what is dropped on its area, and nothing beside it', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const card = await toPictures(page, locale);
    const entries = card.getByRole('listitem');
    const dragged = await page.evaluateHandle(
      (bytes) => {
        const transfer = new DataTransfer();
        const content = Uint8Array.from(bytes);
        transfer.items.add(new File([content], 'reception.webp', { type: 'image/webp' }));
        return transfer;
      },
      [...readFileSync(exampleFile('reception'))],
    );
    /** Whether the page keeps the browser from opening it instead of the page. */
    const isRefused = (type: 'dragover' | 'drop', what: typeof dragged): Promise<boolean> =>
      page.evaluate(
        ([name, dataTransfer]) => {
          const event = new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer });
          return !document.body.dispatchEvent(event);
        },
        [type, what] as const,
      );
    expect(await isRefused('dragover', dragged)).toBe(true);
    expect(await isRefused('drop', dragged)).toBe(true);
    await expect(entries).toHaveCount(0);
    // A piece of text goes where it always goes, for example into a field.
    const text = await page.evaluateHandle(() => {
      const transfer = new DataTransfer();
      transfer.setData('text/plain', 'Synthetic words.');
      return transfer;
    });
    expect(await isRefused('dragover', text)).toBe(false);

    const area = card.locator('[data-slot="picture-drop"]');
    await area.dispatchEvent('dragover', { dataTransfer: dragged });
    await area.dispatchEvent('drop', { dataTransfer: dragged });
    await expect(entries).toHaveCount(1);
    await expectLoaded(entries.locator('img'));
  });

  test('shows them also after the access of a session ran out', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { pageItems: items, pictures: p } = textsOf(locale);
    const card = await toPictures(page, locale);
    await choose(page, card.getByRole('button', { name: p.drop }), exampleFile('reception'));
    await expect(card.getByRole('listitem')).toHaveCount(1);
    await hook('end-access', { email: newAddress(testInfo) });

    // An image cannot refresh a session by itself (use-picture-recovery.ts).
    const refreshed = page.waitForResponse('**/api/v1/auth/refresh');
    const unnamed = filled(p.unnamed, { number: '1' });
    await card.getByRole('button', { name: filled(items.edit, { title: unnamed }) }).click();
    await expectLoaded(page.getByRole('dialog').locator('img'));
    expect((await refreshed).ok()).toBe(true);
  });

  test('says who can help while there is nowhere to keep a file', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    await hook('storage', { email: newAddress(testInfo), configured: 'false' });
    const { logo, pictures: p, upload } = textsOf(locale);
    const card = await toPictures(page, locale);
    await expect(card).toContainText(upload.noStorageTitle);
    await expect(card).toContainText(upload.noStorageBody);
    await expect(card.getByRole('button')).toHaveCount(0);
    await expect(card).not.toContainText(p.rules);
    await expectAccessibleAtBothWidths(page, 'pictures without a file storage');

    await page.goto(`/${locale}/dashboard/settings/appearance`);
    const mark = page.getByRole('region', { name: logo.title, exact: true });
    await expect(mark).toContainText(upload.noStorageTitle);
    await expect(mark.getByRole('button')).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'the logo without a file storage');
  });
});

test.describe('the logo of the practice (08 M01 part 3, W19, BR-23)', () => {
  test('takes the place of the letters on every page at once, and gives it back', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { logo: l } = textsOf(locale);
    const { PICTURE_NOT_SUPPORTED: notSupported } = messages[locale].errors;
    await page.goto(`/${locale}/dashboard/settings/appearance`);
    const card = page.getByRole('region', { name: l.title, exact: true });
    const frame = page.getByRole('complementary').locator('[data-slot="practice-mark"]');
    await expect(frame).toHaveText('AN');
    const upload = card.getByRole('button', { name: l.upload });
    await expect(card.getByRole('button', { name: l.remove })).toHaveCount(0);

    await choose(page, upload, {
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    });
    await expect(card.getByRole('alert')).toHaveText(notSupported);
    await expect(upload).toBeFocused();

    await choose(page, upload, exampleFile('logo'));
    await expect(news(page, l.savedNews)).toHaveCount(1);
    await expect(card.getByRole('alert')).toHaveCount(0);
    // The same button has another name now, and still the focus.
    const replace = card.getByRole('button', { name: l.replace });
    await expect(replace).toBeFocused();
    for (const mark of [frame, card.locator('[data-slot="practice-mark"]')]) {
      await expectLoaded(mark.locator('img'));
    }
    const first = await frame.locator('img').getAttribute('src');
    expect(first).toMatch(/^\/api\/v1\/public\/installation\/logo\//);
    await expectAccessibleAtBothWidths(page, 'a practice with a logo');

    // The card asks for what is kept. The frame of a new document is the web server's, for which the
    // stub knows no account: german-installation.spec.ts looks at that one.
    await page.reload();
    await expectLoaded(card.locator('[data-slot="practice-mark"] img'));

    // Another one has an address of its own, so that no browser shows the one before.
    await choose(page, replace, exampleFile('doctor-1'));
    await expectLoaded(frame.locator('img'));
    await expect(frame.locator('img')).not.toHaveAttribute('src', first ?? '');

    await card.getByRole('button', { name: l.remove }).click();
    const question = page.getByRole('dialog', { name: l.removeTitle });
    await expect(question).toContainText(l.removeBody);
    await question.getByRole('button', { name: l.removeKeep }).click();
    await expect(card.getByRole('button', { name: l.remove })).toBeFocused();
    await card.getByRole('button', { name: l.remove }).click();
    await question.getByRole('button', { name: l.removeConfirm }).click();
    await expect(question).toBeHidden();
    await expect(news(page, l.removedNews)).toHaveCount(1);
    await expect(frame).toHaveText('AN');
    // The button that was pressed is gone: a keyboard goes on from the one that is left.
    await expect(upload).toBeFocused();
  });
});
