/** A practice that shows itself in pictures: its rooms, its logo, its doctors (08 M01 part 3). */
import { messages } from '@medibooker/i18n';
import type { Locator, Page } from '@playwright/test';
import { DOCTOR, filled, localeOf, nameOf, wordsIn } from './support/journey';
import { LOGO, PORTRAIT, roomsIn } from './support/pictures';
import { DOCTOR_ID } from './support/practices';
import { expect, expectAccessible, expectAccessibleAtBothWidths, test } from './support/test';

const FILES = '/api/v1/public/practices/al-waha/pictures/';
const PHONE = { width: 390, height: 844 };

/** Each image of a part of the page has arrived from the practice's own files, and none is broken. */
async function expectPictures(images: Locator, count: number): Promise<void> {
  await expect(images).toHaveCount(count);
  for (const image of await images.all()) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    await expect(image).toHaveAttribute('src', new RegExp(`^${FILES}`));
  }
}

/** The dialog with a picture as large as the window allows. */
function lightboxOf(page: Page, title: string): Locator {
  return page.getByRole('dialog', { name: title });
}

test.describe('the pictures of a practice on its page (08 M01 part 3, BR-22)', () => {
  test('shows the first at the top, and a look around with the others', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const { pictures } = messages[locale].practicePage;
    const [first, ...others] = roomsIn(locale);
    await page.goto(`/${locale}/al-waha`);
    const top = page.getByRole('main').getByRole('img', { name: first?.alt ?? '', exact: true });
    await expectPictures(top, 1);
    await expect(top).toBeInViewport();

    const section = page.getByRole('region', { name: pictures.title });
    await expect(section).toContainText(pictures.subtitle);
    await expectPictures(section.getByRole('img'), others.length);
    const tiles = section.getByRole('button');
    for (const [index, { alt }] of others.entries()) {
      await expect(tiles.nth(index)).toHaveAccessibleName(alt);
    }
    const all = section.getByRole('link', {
      name: wordsIn(locale)('practicePage.pictures.all', { count: 6, total: '6' }),
    });
    await expect(all).toHaveAttribute('href', `/${locale}/al-waha/pictures`);
    await expectAccessibleAtBothWidths(page, 'a practice page with pictures');

    // A phone has room for three; the page of all of them has the rest.
    await page.setViewportSize(PHONE);
    await expect(tiles).toHaveCount(3);
    await expect(all).toBeVisible();
  });

  test('opens one large, leads to the others, and gives the focus back', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const { common, practicePage } = messages[locale];
    const { title } = practicePage.pictures;
    const rooms = roomsIn(locale);
    await page.goto(`/${locale}/al-waha`);
    const tile = page.getByRole('button', { name: rooms[3]?.alt ?? '', exact: true });
    await tile.click();
    const lightbox = lightboxOf(page, title);
    /** Which one is seen: said to everyone, written below it, and itself in the window. */
    const expectSeen = async (place: number): Promise<void> => {
      const { alt = '' } = rooms[place] ?? {};
      const position = filled(common.picturePosition, { position: String(place + 1), count: '6' });
      await expect(lightbox.getByRole('status')).toHaveText(`${position}: ${alt}`);
      await expect(lightbox.getByRole('img', { name: alt, exact: true })).toBeInViewport({
        ratio: 0.99,
      });
    };
    await expectSeen(3);
    await expectAccessibleAtBothWidths(page, 'a picture opened large');
    await expectSeen(3);

    const next = lightbox.getByRole('button', { name: common.nextPicture });
    const previous = lightbox.getByRole('button', { name: common.previousPicture });
    await next.click();
    await expectSeen(4);
    await next.click();
    await expectSeen(5);
    // The last one: the button says so, keeps the focus, and leads nowhere.
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toBeFocused();
    await next.press('Enter');
    await expectSeen(5);
    await expect(previous).not.toHaveAttribute('aria-disabled', 'true');

    // The arrow keys go the way they point, and two quick ones count as two.
    const [on, back] = locale === 'ar' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft'];
    await page.keyboard.press(back);
    await page.keyboard.press(back);
    await expectSeen(3);
    await page.keyboard.press(on);
    await expectSeen(4);

    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    await expect(tile).toBeFocused();
  });

  test('is swiped from one to the next', async ({ page }) => {
    const rooms = roomsIn('en');
    const { common, practicePage } = messages.en;
    await page.setViewportSize(PHONE);
    await page.goto('/en/al-waha/pictures');
    await page.getByRole('button', { name: rooms[0]?.alt ?? '' }).click();
    const lightbox = lightboxOf(page, practicePage.pictures.title);
    const strip = lightbox.getByRole('list', { name: practicePage.pictures.title });
    await strip.hover();
    await page.mouse.wheel(PHONE.width, 0);
    await expect(lightbox.getByRole('status')).toContainText(
      filled(common.picturePosition, { position: '2', count: '6' }),
    );
    // It comes to rest on one picture, never between two.
    await expect
      .poll(() => strip.evaluate(({ clientWidth, scrollLeft }) => scrollLeft % clientWidth))
      .toBe(0);
    await lightbox.getByRole('button', { name: common.closePicture }).click();
    await expect(lightbox).toBeHidden();
  });
});

test.describe('the page of all pictures (08 M01 part 3, PW17)', () => {
  test('has each with what it shows, and leads back', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    const { pictures } = messages[locale].practicePage;
    const rooms = roomsIn(locale);
    await page.goto(`/${locale}/al-waha`);
    await page.locator('#pictures').getByRole('link').click();
    await expect(page).toHaveURL(`/${locale}/al-waha/pictures`);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(pictures.title);
    await expect(
      main.getByText(wordsIn(locale)('practicePage.pictures.count', { count: 6, total: '6' })),
    ).toBeVisible();
    await expect(main.getByRole('button')).toHaveText(rooms.map(({ alt }) => alt));
    await expectPictures(main.locator('img'), rooms.length);
    await expectAccessibleAtBothWidths(page, 'the page of all pictures');

    await main.getByRole('button', { name: rooms[5]?.alt ?? '' }).click();
    await expect(lightboxOf(page, pictures.title).getByRole('status')).toContainText(
      rooms[5]?.alt ?? '',
    );
    await page.keyboard.press('Escape');
    await main.getByRole('link', { name: pictures.back }).click();
    await expect(page).toHaveURL(`/${locale}/al-waha`);
  });

  test('is there only for a practice with pictures', async ({ page, request }) => {
    for (const path of ['/en/pictures', '/en/ocean/pictures', '/en/nobody/pictures']) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
    await page.goto('/en/ocean');
    await expect(page.locator('#pictures')).toHaveCount(0);
    await expect(page.locator('a[href$="/pictures"]')).toHaveCount(0);
  });

  test('leads the practice’s own path to the root of its installation, for good', async ({
    request,
  }) => {
    // The practice of this installation has none: its own path still leads to its own address.
    const response = await request.get('/en/al-noor/pictures', { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toMatch(/\/en\/pictures$/);
  });

  test('tells search engines what it shows, in each language', async ({ page, baseURL }) => {
    const site = baseURL ?? '';
    await page.goto('/en/al-waha/pictures');
    await expect(page).toHaveTitle(/Al Waha Clinic/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${site}/en/al-waha/pictures`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
      'href',
      `${site}/ar/al-waha/pictures`,
    );
    const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
    expect(JSON.parse(jsonLd ?? '')).toMatchObject({
      '@type': 'ImageGallery',
      about: { '@type': 'MedicalClinic', name: 'Al Waha Clinic' },
      image: roomsIn('en').map(({ alt, id }) => ({
        '@type': 'ImageObject',
        contentUrl: `${site}${FILES}${id}/1600`,
        caption: alt,
      })),
    });
  });
});

test.describe('the photo of a doctor who agreed (08 M01 part 3, BR-24)', () => {
  test('is on the team card and on their own page', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    await page.goto(`/${locale}/al-waha`);
    const team = page.getByRole('region', { name: messages[locale].practicePage.team.title });
    // Their name stands beside it, and whoever did not agree has initials.
    await expectPictures(team.locator('img'), 1);
    await team.getByRole('link', { name: DOCTOR }).click();
    await expect(page).toHaveURL(`/${locale}/al-waha/team/${DOCTOR_ID}`);
    const photo = page.getByRole('main').locator('img');
    await expectPictures(photo, 1);
    await expect(photo).toHaveAttribute('src', new RegExp(PORTRAIT.id));
    await expectAccessibleAtBothWidths(page, 'the page about a doctor with a photo');
  });

  test('goes to no search engine and into no shared link', async ({ page }) => {
    const [first] = roomsIn('en');
    for (const path of ['/en/al-waha', `/en/al-waha/team/${DOCTOR_ID}`]) {
      await page.goto(path);
      const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
      expect(jsonLd, path).not.toContain(PORTRAIT.id);
      // A link that is shared shows the practice, whoever the page is about.
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        'content',
        new RegExp(`${FILES}${first?.id ?? ''}/1600$`),
      );
    }
  });
});

test.describe('the logo of a practice (08 M01 part 3, BR-23)', () => {
  test('stands beside the name on its page, instead of the letters', async ({ page }) => {
    await page.goto('/en/al-waha');
    const banner = page.getByRole('banner');
    await expect(banner.getByRole('link', { name: nameOf('al-waha', 'en') })).toBeVisible();
    await expectPictures(banner.locator('[data-slot="practice-mark"] img'), 1);
    await expect(banner.locator('[data-slot="practice-mark"] img')).toHaveAttribute(
      'src',
      new RegExp(LOGO.id),
    );
    await page.goto('/en/ocean');
    await expect(page.getByRole('banner').locator('[data-slot="practice-mark"]')).toHaveText('AN');
  });
});

test.describe('pictures at night', () => {
  test.use({ colorScheme: 'dark' });

  test('stand on the dark page, the logo on a light ground of its own', async ({ page }) => {
    const groundOf = (locator: Locator): Promise<string> =>
      locator.evaluate((element) => getComputedStyle(element).backgroundColor);
    await page.goto('/en/al-waha');
    const banner = page.getByRole('banner');
    const [mark, header] = [
      await groundOf(banner.locator('[data-slot="practice-mark"]')),
      await groundOf(banner),
    ];
    expect(mark).toBe('rgb(255, 255, 255)');
    expect(header).not.toBe(mark);
    await expectAccessible(page, 'a practice page with pictures at night');
    await page.goto('/en/al-waha/pictures');
    await page.getByRole('main').getByRole('button').first().click();
    await expectAccessibleAtBothWidths(page, 'a picture opened large at night');
  });
});

test.describe('pictures without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('are there with their descriptions', async ({ page }) => {
    await page.goto('/en/al-waha/pictures');
    for (const { alt } of roomsIn('en')) {
      await expect(page.getByRole('main').getByText(alt, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole('main').locator('img')).toHaveCount(6);
  });
});
