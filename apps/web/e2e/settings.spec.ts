import { BRAND_PRESETS } from '@medibooker/design-tokens';
import { messages } from '@medibooker/i18n';
import type { Locator, Page } from '@playwright/test';
import { otherThan, selected, type Locale } from './support/journey';
import { WEB_PORT } from './support/ports';
import { onTheDashboard, PRACTICE_MANAGEMENT, PRACTICE_TEAM } from './support/staff';
import {
  expect,
  expectAccessible,
  expectAccessibleAtBothWidths,
  languageSwitch,
  test,
} from './support/test';

const PHONE = { width: 390, height: 844 };

function texts(locale: Locale) {
  return messages[locale].dashboard;
}

/** What a page of settings says in its save bar, and to a screen reader about what it did. */
function news(page: Page, text: string): Locator {
  return page.getByRole('status').filter({ hasText: text });
}

/** Opens a page of the settings and waits until it shows what is saved. */
async function toSettings(page: Page, locale: Locale, path = ''): Promise<void> {
  await page.goto(`/${locale}/dashboard/settings${path}`);
  await expect(news(page, texts(locale).saveBar.saved)).toBeVisible();
}

async function save(page: Page, locale: Locale): Promise<void> {
  await page.getByRole('button', { name: texts(locale).saveBar.save }).click();
}

function linkToToday(page: Page, locale: Locale): Locator {
  const { shell } = texts(locale);
  return page.getByRole('navigation', { name: shell.nav }).getByRole('link', { name: shell.today });
}

/** What the browser asks by itself from now on; the answer is always to stay. */
function questionsOfTheBrowser(page: Page): string[] {
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.dismiss();
  });
  return asked;
}

/** Every change the page sends from now on. */
function changesSent(page: Page): unknown[] {
  const changes: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') changes.push(request.postDataJSON());
  });
  return changes;
}

test.describe('the settings of the practice (08 M01, W17, W19, W20, W22)', () => {
  test('leads practice management through its four pages', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { shell, settings: s, general, page: p, appearance } = texts(locale);
    await page
      .getByRole('navigation', { name: shell.nav })
      .getByRole('link', { name: shell.settings })
      .click();
    const pages = page.getByRole('navigation', { name: s.tabs });
    for (const [tab, path, card] of [
      [s.tabGeneral, '', general.clinicTitle],
      [s.tabHours, '/hours', s.hoursTitle],
      [s.tabPage, '/page', p.publicTitle],
      [s.tabAppearance, '/appearance', appearance.colourTitle],
    ] as const) {
      await pages.getByRole('link', { name: tab }).click();
      await expect(page).toHaveURL(`/${locale}/dashboard/settings${path}`);
      await expect(page.getByRole('heading', { level: 1, name: s.title })).toBeVisible();
      await expect(pages.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { level: 2, name: card, exact: true })).toBeVisible();
      await expectAccessibleAtBothWidths(page, tab);
    }
  });

  test('leads the rest of the team to the opening hours, all it sees of them (D17)', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_TEAM);
    const { settings: s } = texts(locale);
    for (const path of ['', '/page', '/appearance']) {
      await page.goto(`/${locale}/dashboard/settings${path}`);
      await expect(page).toHaveURL(`/${locale}/dashboard/settings/hours`);
      await expect(page.getByRole('region', { name: s.hoursTitle })).toBeVisible();
      await expect(page.getByRole('navigation', { name: s.tabs })).toHaveCount(0);
    }
  });

  test('saves only what changed, and says at the field what is wrong', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { general: g, saveBar } = texts(locale);
    const { VALIDATION_FAILED: attention } = messages[locale].errors;
    await toSettings(page, locale);
    const changes = changesSent(page);
    const phone = page.getByLabel(g.phone, { exact: true });

    // The API's own schema refuses this in the browser: nobody asks the API.
    await phone.fill('call us');
    await expect(news(page, saveBar.unsaved)).toBeVisible();
    await save(page, locale);
    await expect(phone).toBeFocused();
    await expect(phone).toHaveAccessibleDescription(g.phoneInvalid);
    await expect(news(page, attention)).toBeVisible();
    expect(changes).toEqual([]);
    await phone.fill('+966 11 000 0001');
    await expect(news(page, saveBar.unsaved)).toBeVisible();

    // The API refuses this: a language needs the practice's name in it. The page opens its tab.
    const languages = page.getByRole('group', { name: g.languagesTitle });
    await languages.getByText('Deutsch', { exact: true }).click();
    await save(page, locale);
    const name = page.getByRole('textbox', { name: g.name });
    await expect(page.getByRole('tab', { name: 'Deutsch' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute('lang', 'de');
    await expect(name).toHaveAccessibleDescription(g.nameMissing);
    await expect(news(page, attention)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'a language without a name');

    await name.fill('Medizinisches Zentrum Al Noor');
    await save(page, locale);
    await expect(news(page, saveBar.saved)).toBeVisible();
    expect(changes.at(-1)).toEqual({
      phone: '+966 11 000 0001',
      name: {
        ar: 'مركز النور الطبي',
        de: 'Medizinisches Zentrum Al Noor',
        en: 'Al Noor Medical Centre',
      },
      supportedLocales: ['ar', 'de', 'en'],
    });

    await toSettings(page, locale);
    await expect(phone).toHaveValue('+966 11 000 0001');
    await phone.fill('0');
    await page.getByRole('button', { name: saveBar.discard }).click();
    await expect(phone).toHaveValue('+966 11 000 0001');
    await expect(news(page, saveBar.saved)).toBeVisible();
    await expect(page.getByRole('button', { name: saveBar.save })).toBeFocused();
  });

  test('asks before unsaved changes are lost, but keeps nobody from signing out', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { general: g, saveBar } = texts(locale);
    const asked = questionsOfTheBrowser(page);
    await toSettings(page, locale);
    const phone = page.getByLabel(g.phone, { exact: true });
    const today = linkToToday(page, locale);
    const question = page.getByRole('dialog', { name: saveBar.leaveTitle });

    await phone.fill('+966 11 000 0002');
    await today.click();
    await expect(question).toContainText(saveBar.leaveBody);
    await expectAccessibleAtBothWidths(page, 'the question before unsaved changes are lost');
    await question.getByRole('button', { name: saveBar.stay }).click();
    await expect(question).toBeHidden();
    await expect(today).toBeFocused();
    await expect(phone).toHaveValue('+966 11 000 0002');

    // Another language is a way off this page too.
    await languageSwitch(page).click();
    await page.getByRole('menuitemradio', { checked: false }).click();
    await expect(question).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(question).toBeHidden();
    expect(asked).toEqual([]);

    // To reload is the browser's own, and so is its question.
    await page.evaluate(() => {
      window.location.reload();
    });
    await expect.poll(() => asked).toEqual(['beforeunload']);
    await expect(phone).toHaveValue('+966 11 000 0002');

    await today.click();
    await question.getByRole('button', { name: saveBar.leave }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard`);

    // On a shared computer nobody may find what the person before had open.
    await toSettings(page, locale);
    await phone.fill('+966 11 000 0002');
    await page.getByRole('button', { name: messages[locale].auth.account.signOut }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
    expect(asked).toHaveLength(1);
  });

  test('signs out after 15 minutes also while it asks about unsaved changes', async ({
    page,
  }, testInfo) => {
    await page.clock.install();
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { general: g, saveBar } = texts(locale);
    const asked = questionsOfTheBrowser(page);
    await toSettings(page, locale);
    await page.getByLabel(g.phone, { exact: true }).fill('+966 11 000 0002');
    await linkToToday(page, locale).click();
    await expect(page.getByRole('dialog', { name: saveBar.leaveTitle })).toBeVisible();
    await page.clock.fastForward('15:01');
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
    expect(asked).toEqual([]);
  });

  test('goes on in the default language when the practice gives up the one of this page', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const other = otherThan(locale);
    const { general: g } = texts(locale);
    await toSettings(page, locale);
    const own = { ar: 'العربية', en: 'English' }[locale];
    await page
      .getByRole('group', { name: g.languagesTitle })
      .getByText(own, { exact: true })
      .click();
    // The last language stays.
    await expect(
      page
        .getByRole('group', { name: g.languagesTitle })
        .getByRole('checkbox', { name: { ar: 'العربية', en: 'English' }[other] }),
    ).toBeDisabled();
    await save(page, locale);
    await expect(page).toHaveURL(`/${other}/dashboard/settings`);
    await expect(news(page, texts(other).saveBar.saved)).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(1);
  });
});

test.describe('the practice page and its publication (08 M01, W20, BR-22)', () => {
  test('goes offline and public again, each after a question', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { page: p } = texts(locale);
    await toSettings(page, locale, '/page');
    const card = page.getByRole('region', { name: p.publicTitle });
    await expect(card.getByText(p.public, { exact: true })).toBeVisible();
    await expect(card.getByText(`localhost:${String(WEB_PORT)}`)).toBeVisible();
    await expect(page.getByRole('link', { name: p.openPage })).toHaveAttribute(
      'href',
      `/${locale}`,
    );

    await card.getByRole('button', { name: p.takeOffline }).click();
    const offline = page.getByRole('dialog', { name: p.offlineTitle });
    await expect(offline).toContainText(p.offlineBody);
    await expectAccessibleAtBothWidths(page, 'the question before the page goes offline');
    await offline.getByRole('button', { name: p.offlineKeep }).click();
    await expect(offline).toBeHidden();
    await expect(card.getByText(p.public, { exact: true })).toBeVisible();

    await card.getByRole('button', { name: p.takeOffline }).click();
    await offline.getByRole('button', { name: p.takeOffline }).click();
    await expect(offline).toBeHidden();
    await expect(news(page, p.offlineNews)).toHaveCount(1);
    await expect(card.getByText(p.notPublic, { exact: true })).toBeVisible();
    await expect(card).toContainText(p.publicBodyLater);
    await expect(card).toContainText(p.notPublicHint);
    await expect(page.getByRole('link', { name: p.openPage })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'a page that is not public');

    await card.getByRole('button', { name: p.publish }).click();
    const publish = page.getByRole('dialog', { name: p.publishTitle });
    await expect(publish).toContainText(p.publishBody);
    await publish.getByRole('button', { name: p.publish }).click();
    await expect(publish).toBeHidden();
    await expect(news(page, p.publishedNews)).toHaveCount(1);
    await expect(card.getByText(p.public, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: p.openPage })).toBeVisible();
  });

  test('is public only with the legal pages its country asks for', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { page: p, saveBar } = texts(locale);
    await toSettings(page, locale, '/page');
    const card = page.getByRole('region', { name: p.publicTitle });
    const privacy = page.getByLabel(p.privacyPolicy, { exact: true });

    // A public page keeps the one it has.
    await privacy.fill('');
    await save(page, locale);
    await expect(privacy).toBeFocused();
    await expect(privacy).toHaveAccessibleDescription(p.privacyPolicyHint);

    await card.getByRole('button', { name: p.takeOffline }).click();
    await page.getByRole('dialog').getByRole('button', { name: p.takeOffline }).click();
    await expect(card.getByText(p.notPublic, { exact: true })).toBeVisible();
    await save(page, locale);
    await expect(card).toContainText(p.needsPrivacy);
    await expect(news(page, saveBar.saved)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'a page that lacks its privacy policy');

    // Asked to publish without it, the page goes to the field instead of the question.
    await card.getByRole('button', { name: p.publish }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(privacy).toBeFocused();
    await expect(privacy).toHaveAccessibleDescription(p.linkInvalid);
    await privacy.fill('http://al-noor.example/privacy');
    await card.getByRole('button', { name: p.publish }).click();
    await expect(card.getByText(p.saveFirst)).toBeVisible();
    await save(page, locale);
    await expect(privacy).toBeFocused();
    await expect(privacy).toHaveAccessibleDescription(p.linkInvalid);

    await privacy.fill('https://al-noor.example/privacy');
    await save(page, locale);
    await expect(card).not.toContainText(p.needsPrivacy);
    await card.getByRole('button', { name: p.publish }).click();
    await page.getByRole('dialog').getByRole('button', { name: p.publish }).click();
    await expect(card.getByText(p.public, { exact: true })).toBeVisible();
  });

  test('copies its address, and says so', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { page: p } = texts(locale);
    await toSettings(page, locale, '/page');
    await page.getByRole('button', { name: p.copy }).click();
    await expect(news(page, p.copied)).toHaveCount(1);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `http://localhost:${String(WEB_PORT)}`,
    );

    // A browser that refuses: the person can still copy it by hand.
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
    });
    await page.getByRole('button', { name: p.copy }).click();
    await expect(page.getByText(p.copyFailed)).toBeVisible();
  });

  test('takes the texts and the sections of the page', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { page: p, saveBar } = texts(locale);
    await toSettings(page, locale, '/page');
    const changes = changesSent(page);
    const about = page.getByRole('textbox', { name: p.description });
    await about.fill('Synthetic words about the practice.');
    await expect(page.getByText('35 / 500')).toBeVisible();
    await page
      .getByRole('group', { name: p.shownTitle })
      .getByText(p.team, { exact: true })
      .click();
    await save(page, locale);
    await expect(news(page, saveBar.saved)).toBeVisible();
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      about: { [locale]: 'Synthetic words about the practice.' },
      showTeam: false,
    });
    expect(Object.keys(changes[0] as object).toSorted()).toEqual(['about', 'showTeam']);
    // No doctor shows on a page without its team, whatever each of them decided.
    const team = page.getByRole('region', { name: p.teamTitle });
    await expect(team.getByText(p.shown, { exact: true })).toHaveCount(0);
  });
});

test.describe('the look of the practice (08 M01, W19, BR-23)', () => {
  const brandOf = (page: Page): Promise<string> =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim(),
    );

  test('shows a colour on the whole page at once, and takes it back', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { appearance: a, saveBar } = texts(locale);
    await toSettings(page, locale, '/appearance');
    const presets = page.getByRole('radiogroup', { name: a.colourTitle });
    await presets.getByText(selected(a.preset, 'OCEAN'), { exact: true }).click();
    await expect.poll(() => brandOf(page)).toBe(BRAND_PRESETS.ocean[600]);
    await expectAccessibleAtBothWidths(page, 'another preset');
    await page.getByRole('button', { name: saveBar.discard }).click();
    await expect.poll(() => brandOf(page)).toBe(BRAND_PRESETS.teal[600]);
  });

  test('takes an own colour, makes it readable, and refuses half a code', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { appearance: a, saveBar } = texts(locale);
    await toSettings(page, locale, '/appearance');
    const changes = changesSent(page);
    await page
      .getByRole('radiogroup', { name: a.colourTitle })
      .getByText(selected(a.preset, 'other'), { exact: true })
      .click();
    const code = page.getByLabel(a.ownLabel, { exact: true });
    await expect(code).toHaveValue(BRAND_PRESETS.teal[600].toUpperCase());

    await code.fill('#12');
    await save(page, locale);
    await expect(code).toBeFocused();
    await expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(changes).toEqual([]);

    await code.fill('#E8B400');
    await expect(page.getByText(a.darkerTitle)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'an own colour that was made darker');
    await save(page, locale);
    await expect(news(page, saveBar.saved)).toBeVisible();
    expect(changes).toEqual([{ preset: 'CUSTOM', customColor: '#e8b400' }]);
    await toSettings(page, locale, '/appearance');
    await expect(code).toHaveValue('#E8B400');
  });

  test('puts the practice’s own initials beside its name', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { appearance: a, saveBar } = texts(locale);
    await toSettings(page, locale, '/appearance');
    const initials = page.getByRole('textbox', { name: a.initials, exact: true });
    await initials.fill('A-1');
    await save(page, locale);
    await expect(initials).toBeFocused();
    await expect(initials).toHaveAccessibleDescription(a.initialsInvalid);
    await initials.fill('QN');
    await save(page, locale);
    await expect(news(page, saveBar.saved)).toBeVisible();
    await expect(page.getByRole('complementary')).toContainText('QN');
  });
});

test.describe('the dashboard on a phone (08 M01)', () => {
  test('keeps its pages in a menu and the page of the settings in view', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { shell, settings: s } = texts(locale);
    const { common } = messages[locale];
    await page.setViewportSize(PHONE);
    const last = page
      .getByRole('navigation', { name: s.tabs })
      .getByRole('link', { name: s.tabAppearance });
    // The row goes on past the edge, and one sees that it does.
    await toSettings(page, locale);
    await expect(last).toBeInViewport();
    await toSettings(page, locale, '/appearance');
    // Whole, but for the part of a pixel that a scroll position rounds away.
    await expect(last).toBeInViewport({ ratio: 0.99 });
    // Also after the window changed its width with the page open.
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.setViewportSize(PHONE);
    await expect(last).toBeInViewport({ ratio: 0.99 });

    const menu = page.getByRole('button', { name: common.menu, exact: true });
    await menu.click();
    const drawer = page.getByRole('dialog', { name: common.menu });
    await expect(drawer.getByRole('link', { name: shell.settings })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(drawer).toContainText(shell.management);
    await expectAccessible(page, 'the open menu');
    await drawer.getByRole('button', { name: common.closeMenu }).click();
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.click();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await menu.click();
    await drawer.getByRole('link', { name: shell.today }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard`);
  });
});
