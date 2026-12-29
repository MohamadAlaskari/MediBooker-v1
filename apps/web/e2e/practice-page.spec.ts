import type { Page } from '@playwright/test';
import { API_STUB_PORT } from './support/ports';
import { DOCTOR_ID } from './support/practices';
import {
  chooseLanguage,
  expect,
  expectAccessible,
  expectAccessibleAtBothWidths,
  languageSwitch,
  test,
} from './support/test';

const SECTIONS = ['about', 'steps', 'services', 'team', 'contact', 'opening-hours'];
const BACK_TO_BOOKING = `#next=${encodeURIComponent('/en/book/al-noor')}`;

/** The headings of its sections, in the order a person reads them. */
function sectionsOf(page: Page): Promise<(string | null)[]> {
  return page
    .getByRole('main')
    .getByRole('heading', { level: 2 })
    .evaluateAll((headings) => headings.map(({ textContent }) => textContent));
}

test.describe('the public practice page (08 P03, M01)', () => {
  test('renders from the API in the language and direction of the path', async ({ page }) => {
    await page.goto('/ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('مركز النور الطبي');
    await expect(page.getByRole('heading', { name: 'الخدمات' })).toBeVisible();
    await expect(page.getByText('رعاية طبية وتطعيمات للعائلة كلها.')).toBeVisible();

    await page.goto('/en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Al Noor Medical Centre');
    await expect(page.getByRole('heading', { name: 'Check-up' })).toBeVisible();
    await expect(page.getByText('Open now · until 16:00')).toBeVisible();
    await expect(page.locator('#opening-hours [aria-current="date"]')).toContainText('Today');
  });

  test('has every section, and the language switch goes to the same practice', async ({ page }) => {
    await page.goto('/en');
    for (const id of SECTIONS) await expect(page.locator(`#${id}`)).toBeAttached();
    expect(await sectionsOf(page)).toEqual([
      'About us',
      'Your appointment in three steps',
      'Services',
      'Our team',
      'Contact',
    ]);
    // The practice's own languages, not every one of the product: no German here.
    await languageSwitch(page).click();
    await expect(page.getByRole('menuitemradio')).toHaveText([/AR$/, /EN$/]);
    await page.keyboard.press('Escape');
    await chooseLanguage(page, 'ar');
    await expect(page).toHaveURL(/\/ar$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  });

  test('shows no free times, and leads to signing in or up and on to the booking (B07)', async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/en');
    const steps = page.locator('#steps');
    for (const place of [page.getByRole('banner'), steps]) {
      await expect(place.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
        'href',
        `/en/sign-in${BACK_TO_BOOKING}`,
      );
      await expect(place.getByRole('link', { name: 'Book appointment' })).toHaveAttribute(
        'href',
        '/en/book/al-noor',
      );
    }
    // Nothing on this page asks for times, nor shows any.
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
    expect(requests.filter((url) => /availability|free-times|slots/u.test(url))).toEqual([]);

    await steps.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(`/en/sign-in${BACK_TO_BOOKING}`);
  });

  test('a visitor who books is asked to sign in first, and comes back to the booking', async ({
    page,
  }) => {
    await page.goto('/en');
    await page.getByRole('main').getByRole('link', { name: 'Book appointment' }).first().click();
    await expect(page).toHaveURL(`/en/sign-in${BACK_TO_BOOKING}`);
  });

  test('keeps the type of the design next to a colour', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('link', { name: 'Book appointment' }).first()).toHaveCSS(
      'font-weight',
      '600',
    );
  });

  test('says today’s hours, who speaks what, and which insurance it takes', async ({ page }) => {
    await page.goto('/en');
    const facts = page.getByRole('region', { name: 'At a glance' });
    await expect(facts).toContainText('08:00–16:00');
    // Those of the page, and those of the team it shows: nobody of the reception by name.
    await expect(facts).toContainText('Arabic, English, and French');
    const visit = page.getByRole('region', { name: 'Good to know for your visit' });
    for (const known of [
      'Bus 12, stop Al Noor Street.',
      'Parking behind the building',
      'We accept public insurance, private insurance, and self-pay.',
    ]) {
      await expect(visit).toContainText(known);
    }
    await expect(page.locator('#team')).toContainText('Reception team');
  });

  test('gives everything tappable at least 44 px', async ({ page }) => {
    await page.goto('/en');
    const banner = page.getByRole('banner');
    const main = page.getByRole('main');
    for (const link of [
      banner.getByRole('link', { name: 'Book appointment' }),
      banner.getByRole('link', { name: 'Sign in' }),
      banner.getByRole('link', { name: 'Services' }),
      languageSwitch(page),
      main.getByRole('link', { name: 'Book appointment' }).first(),
      main.getByRole('link', { name: 'Call us' }).first(),
      main.getByRole('link', { name: 'Call now' }),
      main.getByRole('link', { name: /Open in maps/ }),
      page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }),
    ]) {
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('shows the skip link on focus, tappable, and it leads to the content', async ({ page }) => {
    await page.goto('/en');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    const box = await skip.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    // not-sr-only resets the padding, so a padding set without focus: would be lost here.
    const padding = await skip.evaluate((link) => getComputedStyle(link).paddingInlineStart);
    expect(padding).not.toBe('0px');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });

  test('uses the fonts of the language, from this site', async ({ page }) => {
    const fontOf = async (): Promise<string> =>
      page.locator('h1').evaluate((element) => getComputedStyle(element).fontFamily);
    await page.goto('/ar');
    await expect.poll(fontOf).toMatch(/noto/i);
    await page.goto('/en');
    await expect.poll(fontOf).toMatch(/inter/i);
  });

  test('sets no cookie and asks no third party', async ({ page, request, baseURL }) => {
    const hosts = new Set<string>();
    page.on('request', (sent) => hosts.add(new URL(sent.url()).host));
    await page.goto('/en', { waitUntil: 'networkidle' });
    expect([...hosts]).toEqual([new URL(baseURL ?? '').host]);

    const response = await request.get('/en');
    expect(response.headers()['set-cookie']).toBeUndefined();
  });

  test('tells search engines the versions, the canonical address and the facts', async ({
    page,
    baseURL,
  }) => {
    await page.goto('/en');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${baseURL ?? ''}/en`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
      'href',
      `${baseURL ?? ''}/ar`,
    );
    const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
    expect(JSON.parse(jsonLd ?? '')).toMatchObject({
      '@type': 'MedicalClinic',
      name: 'Al Noor Medical Centre',
      description: 'Medical care and vaccinations for the whole family.',
      telephone: '+966 11 000 0000',
      address: { streetAddress: '12 Al Noor Street, Building 4' },
    });
    expect(jsonLd).toContain('openingHoursSpecification');
  });

  test("names the installation's practice at the root in every language, and no other (ADR 0016)", async ({
    request,
    baseURL,
  }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('xml');
    const sitemap = await response.text();
    for (const locale of ['ar', 'en']) {
      expect(sitemap).toContain(`<loc>${baseURL ?? ''}/${locale}</loc>`);
    }
    expect(sitemap).toContain('hreflang="ar"');
    for (const other of ['al-noor', 'ocean', 'closed', 'old-name']) {
      expect(sitemap).not.toContain(other);
    }
  });

  test("leads the practice's own path to the root of its installation, for good", async ({
    request,
  }) => {
    for (const locale of ['ar', 'en']) {
      const response = await request.get(`/${locale}/al-noor`, { maxRedirects: 0 });
      expect(response.status()).toBe(308);
      expect(response.headers().location).toMatch(new RegExp(`/${locale}$`));
    }
  });

  test('answers 404 for an unknown practice and for a slug that cannot be one', async ({
    request,
  }) => {
    expect((await request.get('/en/nobody')).status()).toBe(404);
    expect((await request.get('/en/UPPER')).status()).toBe(404);
    expect((await request.get('/en/a%2Fb')).status()).toBe(404);
    expect((await request.get('/en/constructor')).status()).toBe(404);
  });

  test('sends a retired slug to the current address for good', async ({ request }) => {
    const response = await request.get('/en/old-name', { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toMatch(/\/en$/);
  });

  test('says so when one practice is unavailable, with the request id', async ({ page }) => {
    await page.goto('/en/broken');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong');
    await expect(page.getByText('30000000-0000-4000-8000-000000000001')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('passes the address of the visitor on, so the API limits per visitor', async ({
    request,
  }) => {
    const visitor = '203.0.113.7';
    await request.get('/en', { headers: { 'X-Forwarded-For': visitor } });
    const seen = await request.get(`http://127.0.0.1:${String(API_STUB_PORT)}/__forwarded-for`);
    expect(await seen.json()).toContain(visitor);
  });

  test('keeps a name in another script out of the sentence around it', async ({ page }) => {
    await page.goto('/ar');
    const link = await page.locator(`#team a[href$="${DOCTOR_ID}"]`).textContent();
    expect(link).toBe('نبذة عن ⁨Dr. Lina Mansour⁩');
  });

  test('shows the hours and the digits of a closed practice in its own zone', async ({ page }) => {
    await page.goto('/en/closed');
    await expect(page.getByText(/Closed now · opens Monday at ٠٨:٠٠/)).toBeVisible();
  });

  test('leaves out what a practice hides, and with its services the online booking', async ({
    page,
  }) => {
    await page.goto('/en/hidden');
    await expect(page.locator('#contact')).toBeAttached();
    for (const id of SECTIONS.filter((section) => section !== 'contact')) {
      await expect(page.locator(`#${id}`)).toHaveCount(0);
    }
    for (const name of ['About us', 'Services', 'Our team', 'Book appointment']) {
      await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
    }
    await expectAccessibleAtBothWidths(page, 'a page with hidden sections');
  });

  test('says that a page does not exist under the name of the practice, with ways on', async ({
    page,
  }) => {
    await page.goto('/en/nobody');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await expect(page.getByText('Al Noor Medical Centre')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/en/sign-in',
    );
    await expectAccessibleAtBothWidths(page, 'a page that does not exist');
    await page.getByRole('link', { name: 'Back to the start page' }).click();
    await expect(page).toHaveURL(/\/en$/);
  });
});

test.describe('the theme of a practice', () => {
  const brandColor = (element: Element): string =>
    getComputedStyle(element).getPropertyValue('--brand-600').trim();
  const canvasColor = (element: Element): string =>
    getComputedStyle(element).getPropertyValue('--gray-50').trim();

  test('a preset changes the brand and nothing else', async ({ page }) => {
    await page.goto('/en');
    const teal = await page.locator('html').evaluate(brandColor);
    const canvas = await page.locator('html').evaluate(canvasColor);
    await page.goto('/en/ocean');
    expect(await page.locator('html').evaluate(brandColor)).not.toBe(teal);
    expect(await page.locator('html').evaluate(canvasColor)).toBe(canvas);
  });

  test('a custom colour reaches the page', async ({ page }) => {
    await page.goto('/en/custom');
    expect(await page.locator('html').evaluate(brandColor)).toBe('#7a1f5c');
  });
});

test.describe('hostile text from a practice', () => {
  test('stays text: no script runs, no link goes to javascript', async ({ page }) => {
    await page.goto('/en/hostile');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('</script>');
    expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
    expect(JSON.parse(jsonLd ?? '')).toMatchObject({
      name: '</script><script>window.pwned = true</script>',
    });
    const brand = await page
      .locator('html')
      .evaluate((element) => getComputedStyle(element).getPropertyValue('--brand-600').trim());
    expect(brand).toBe('#0b7a6e');
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('every section is there and visible', async ({ page }) => {
    await page.goto('/en');
    for (const id of SECTIONS) await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Check-up' })).toBeVisible();
  });

  test('still leads to signing in, and to the phone', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('#steps').getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Call us' }).first()).toBeVisible();
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('sections are in their end state at once', async ({ page }) => {
    await page.goto('/en', { waitUntil: 'networkidle' });
    const section = page.locator('#contact > div');
    expect(await section.evaluate((element) => getComputedStyle(element).opacity)).toBe('1');
  });
});

test.describe('when printed', () => {
  test('shows the sections below the fold too', async ({ page }) => {
    await page.goto('/en', { waitUntil: 'networkidle' });
    await page.emulateMedia({ media: 'print' });
    const section = page.locator('#contact > div');
    await expect
      .poll(() => section.evaluate((element) => getComputedStyle(element).opacity))
      .toBe('1');
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('long Arabic text does not make the page wider than the screen', async ({ page }) => {
    await page.goto('/ar/long-arabic');
    await expect(page.locator('#steps')).toBeVisible();
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });

  test('has its sections and the ways in in a menu, which closes where a person goes', async ({
    page,
  }) => {
    await page.goto('/en');
    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Services' })).toBeHidden();
    await header.getByRole('button', { name: 'Menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Menu' });
    await expect(menu.getByRole('navigation').getByRole('link')).toHaveText([
      'About us',
      'Services',
      'Our team',
      'Contact',
    ]);
    for (const [name, path] of [
      ['Create account', 'sign-up'],
      ['Sign in', 'sign-in'],
    ] as const) {
      await expect(menu.getByRole('link', { name })).toHaveAttribute(
        'href',
        `/en/${path}${BACK_TO_BOOKING}`,
      );
    }
    await expectAccessible(page, 'the menu of a phone');
    await menu.getByRole('link', { name: 'Services' }).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/\/en#services$/);
    const services = page.locator('#services');
    await expect(services).toBeInViewport();
    // A keyboard and a screen reader go on from there, and not from the menu's button.
    await expect(services).toBeFocused();
  });

  test('keeps booking within reach once the first button is out of view', async ({ page }) => {
    await page.goto('/en');
    const bar = page.locator('[data-slot="booking-bar"]');
    const book = bar.getByRole('link', { name: 'Book appointment', includeHidden: true });
    await expect(book).toBeHidden();
    await page.locator('#services').scrollIntoViewIfNeeded();
    await expect(book).toBeVisible();
    await expect(book).toHaveAttribute('href', '/en/book/al-noor');
    await expect(bar.getByRole('link', { name: 'Call us' })).toBeVisible();
    await expectAccessible(page, 'the bar for booking');

    // At the end of the page it covers nothing: the last line stands above it.
    await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    const last = page.getByRole('contentinfo').getByText('Online booking with');
    await expect(last).toBeInViewport({ ratio: 1 });
    const bottomOf = async (): Promise<number> => {
      const box = await last.boundingBox();
      return (box?.y ?? 0) + (box?.height ?? 0);
    };
    const top = (await book.boundingBox())?.y ?? 0;
    expect(await bottomOf()).toBeLessThanOrEqual(top);

    // Back at the first button, and in a low window, there is none.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await expect(book).toBeHidden();
    await page.setViewportSize({ width: 390, height: 400 });
    await page.locator('#services').scrollIntoViewIfNeeded();
    await expect(book).toBeHidden();
  });
});
