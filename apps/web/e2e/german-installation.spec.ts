/**
 * An installation of a practice in Germany (ADR 0016): its own languages everywhere, and the state
 * every new practice starts in, before its practice page is public (M01).
 */
import { BRAND_PRESETS } from '@medibooker/design-tokens';
import { messages } from '@medibooker/i18n';
import { newAddress, signedIn } from './support/journey';
import { LOGO } from './support/pictures';
import { GERMAN_API_STUB_PORT, GERMAN_WEB_PORT } from './support/ports';
import { onTheDashboard, PRACTICE_TEAM } from './support/staff';
import {
  brandOf,
  expect,
  expectAccessible,
  expectAccessibleAtBothWidths,
  languageSwitch,
  test,
} from './support/test';

const NAME = 'Praxis an der Weser';
const de = messages.de;

test.use({ baseURL: `http://localhost:${String(GERMAN_WEB_PORT)}` });
// One after the other and in one project only: some take the page of this installation offline.
test.describe.configure({ mode: 'serial' });
test.skip(({ locale }) => locale !== 'en-GB', 'its state is the same for every browser');

async function tellStub(what: string): Promise<void> {
  const answer = await fetch(`http://127.0.0.1:${String(GERMAN_API_STUB_PORT)}/__${what}`);
  expect(answer.ok).toBe(true);
}

async function publish(isPublic: boolean): Promise<void> {
  await tellStub(`publication?published=${String(isPublic)}`);
}

/** What the API says from now on when a page asks whose installation this is. */
async function answerFrames(refusal: 'NOT_FOUND' | 'SERVICE_UNAVAILABLE' | 'none'): Promise<void> {
  await tellStub(`installation?refusal=${refusal}`);
}

test.describe('a practice in Germany (2026-12-01)', () => {
  test('has its pages in German, and offers only its own languages', async ({ page }) => {
    await page.goto('/de/sign-in');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('heading', { level: 1, name: de.auth.signIn.title })).toBeVisible();
    await expect(page.getByLabel(de.auth.passwordLabel, { exact: true })).toBeVisible();
    // The switch names the code it shows; its menu each language in itself, German checked.
    await languageSwitch(page).click();
    await expect(page.getByRole('button', { name: 'DE – Deutsch, Sprache ändern' })).toBeVisible();
    await expect(page.getByRole('menuitemradio')).toHaveText([/DE$/, /EN$/]);
    await expect(page.getByRole('menuitemradio', { name: 'Deutsch DE' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expectAccessible(page, 'the open language menu');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expectAccessibleAtBothWidths(page, 'the German sign-in page');

    await page.goto('/de');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NAME);
    await expectAccessibleAtBothWidths(page, 'the German practice page');
  });

  test('leads a visitor without one of its languages to German', async ({ request }) => {
    for (const [path, language, target] of [
      ['/', 'de-AT,de;q=0.9', '/de'],
      ['/', 'en', '/en'],
      ['/', 'ar', '/de'],
      ['/ar', 'ar', '/de'],
      ['/ar/sign-in', 'ar', '/de/sign-in'],
    ] as const) {
      const response = await request.get(path, {
        headers: { 'Accept-Language': language },
        maxRedirects: 0,
      });
      expect(response.status(), `${path} for ${language}`).toBe(307);
      expect(response.headers().location).toMatch(new RegExp(`${target}$`));
    }
  });

  test('has its logo beside its name in the frame of every page (08 M01 part 3)', async ({
    page,
  }) => {
    const mark = page.locator('[data-slot="practice-mark"]').filter({ visible: true }).first();
    for (const path of ['/de/sign-in', '/de/gibt-es-nicht']) {
      await page.goto(path);
      const logo = mark.locator('img');
      // From an address of its own, which also answers while the practice page is not public.
      await expect(logo, path).toHaveAttribute(
        'src',
        `/api/v1/public/installation/logo/${LOGO.id}/512`,
      );
      await expect
        .poll(() => logo.evaluate((image) => (image as HTMLImageElement).naturalWidth), path)
        .toBeGreaterThan(0);
      // The name beside it says whose it is.
      await expect(mark).toHaveAttribute('aria-hidden', 'true');
      await expect(page.getByText(NAME).filter({ visible: true }).first()).toBeVisible();
    }
    await expectAccessibleAtBothWidths(page, 'a frame with a logo');
  });

  test('names search engines its page in its own languages', async ({ request, baseURL }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const locale of ['de', 'en']) {
      expect(sitemap).toContain(`<loc>${baseURL ?? ''}/${locale}</loc>`);
    }
    expect(sitemap).not.toContain('/ar<');
    expect(sitemap).not.toContain('hreflang="ar"');
  });
});

test.describe('a practice whose page is not public yet, as every new one (08 M01)', () => {
  test.beforeEach(() => publish(false));
  test.afterEach(() => publish(true));

  test('shows a page that does not exist, with the way in for its team and patients', async ({
    page,
    request,
  }) => {
    const answer = await page.goto('/de');
    expect(answer?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: de.errorPage.notFoundTitle }),
    ).toBeVisible();
    await expect(page.getByText(NAME)).toBeVisible();
    await expect(page.getByRole('link', { name: de.errorPage.backHome })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'the page that does not exist');
    expect(await (await request.get('/sitemap.xml')).text()).not.toContain('<loc>');
    await page.getByRole('link', { name: de.errorPage.signIn }).click();
    await expect(page).toHaveURL('/de/sign-in');
    await expect(page.getByText(NAME).first()).toBeVisible();

    // Its privacy policy is on that page too: until then the notice is the product's own.
    await page.goto('/de/privacy');
    await expect(page.getByText(de.privacyPage.body)).toBeVisible();
    await expect(page.getByRole('link', { name: de.privacyPage.practiceLink })).toHaveCount(0);
  });

  test('lets patients in, without a way to book online', async ({ page }, testInfo) => {
    const { nav } = messages.en.portal;
    await signedIn(page, 'en', newAddress(testInfo));
    const ways = page.getByRole('navigation', { name: nav.label });
    await expect(ways.getByRole('link', { name: nav.appointments })).toBeVisible();
    await expect(ways.getByRole('link', { name: nav.book })).toHaveCount(0);
    await expect(page.locator('a[href*="/book/"]')).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'the home without online booking');
    await ways.getByRole('link', { name: nav.appointments }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href*="/book/"]')).toHaveCount(0);
  });
});

test.describe('while the API gives no answer about the practice (08 M01)', () => {
  test.afterEach(() => answerFrames('none'));

  test('keeps its name, its colours and its languages on every page', async ({ page, request }) => {
    await page.goto('/de/sign-in');
    expect(await brandOf(page)).toBe(BRAND_PRESETS.ocean[600]);
    await answerFrames('SERVICE_UNAVAILABLE');
    await page.reload();
    await expect(page.getByText(NAME).first()).toBeVisible();
    expect(await brandOf(page)).toBe(BRAND_PRESETS.ocean[600]);
    const arabic = await request.get('/ar/sign-in', { maxRedirects: 0 });
    expect(arabic.status()).toBe(307);
    expect(arabic.headers().location).toMatch(/\/de\/sign-in$/);
  });

  test('says in the dashboard that there is no answer, not that there is no practice', async ({
    page,
  }, testInfo) => {
    const { auth, common, dashboard, errors } = messages.en;
    await onTheDashboard(page, testInfo, PRACTICE_TEAM);
    await answerFrames('NOT_FOUND');
    await page.reload();
    await expect(page.getByText(auth.dashboard.noPractice)).toBeVisible();

    // The web server knows no practice now, as after a start during an outage.
    await answerFrames('SERVICE_UNAVAILABLE');
    await page.reload();
    const problem = page.getByRole('alert').filter({ hasText: errors.SERVICE_UNAVAILABLE });
    await expect(problem).toBeVisible();
    await expect(page.getByText(auth.dashboard.noPractice)).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'the way in without an answer');
    const retry = page.getByRole('button', { name: common.retry });
    await retry.click();
    await expect(retry).toBeFocused();
    await expect(problem).toBeVisible();

    await answerFrames('none');
    await retry.click();
    await expect(page.getByRole('navigation', { name: dashboard.shell.nav })).toBeVisible();
    await expect(page.getByText(NAME).filter({ visible: true }).first()).toBeVisible();
  });
});
