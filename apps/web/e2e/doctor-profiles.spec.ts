import { messages } from '@medibooker/i18n';
import type { Page, TestInfo } from '@playwright/test';
import { STUB_CODE } from './support/auth-stub';
import { PROVIDER_ID } from './support/desk-stub';
import { API_STUB_PORT } from './support/ports';
import { expect, expectAccessibleAtBothWidths, test } from './support/test';

const STUB = `http://127.0.0.1:${String(API_STUB_PORT)}`;
const PASSWORD = 'a synthetic passphrase';

type Locale = 'ar' | 'en';

function localeOf({ project }: TestInfo): Locale {
  return project.name.startsWith('ar') ? 'ar' : 'en';
}

/** The words of one case of an ICU select, as a screen shows them. */
function selected(message: string, key: string): string {
  return new RegExp(`${key} \\{([^}]*)\\}`).exec(message)?.[1] ?? key;
}

/** The longer side of a sentence's one placeholder: the part of it a test can match on. */
function around(message: string, placeholder: string): string {
  const [before = '', rest = ''] = message.split(`{${placeholder}}`).map((part) => part.trim());
  return before.length >= rest.length ? before : rest;
}

/** A language as the page names it. */
function languageIn(locale: Locale, code: string): string {
  return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
}

/** A language as its own speakers name it, as the specialty fields do. */
function ownName(code: string): string {
  return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
}

function addressOf({ project, testId, repeatEachIndex, retry }: TestInfo, who: string): string {
  return `${project.name}-${testId}-${who}-${String(repeatEachIndex)}-${String(retry)}@example.test`;
}

/** A member of the team in the place given, signed in with both factors, on the dashboard. */
async function signedIn(page: Page, testInfo: TestInfo, place: string): Promise<Locale> {
  const locale = localeOf(testInfo);
  const a = messages[locale].auth;
  const email = addressOf(testInfo, 'member');
  await fetch(`${STUB}/api/v1/auth/register`, {
    method: 'POST',
    body: JSON.stringify({ email, password: PASSWORD, locale }),
  });
  const query = `email=${encodeURIComponent(email)}`;
  await fetch(`${STUB}/__staff?${query}&${place}`);
  await fetch(`${STUB}/__second-factor?${query}`);
  await page.goto(`/${locale}/dashboard`);
  await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in#next=`));
  await page.getByLabel(a.emailLabel, { exact: true }).fill(email);
  await page.getByLabel(a.passwordLabel, { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: a.signIn.submit }).click();
  await page.getByLabel(a.signIn.codeLabel, { exact: true }).fill(STUB_CODE);
  await page.getByRole('button', { name: a.signIn.verify }).click();
  await expect(page).toHaveURL(`/${locale}/dashboard`);
  return locale;
}

test.describe('doctor profiles and the public-profile consent (08 M03 part 2b, BR-24)', () => {
  test('lets practice management add, correct and hide a doctor’s profile, never agree for one', async ({
    page,
  }, testInfo) => {
    const locale = await signedIn(page, testInfo, 'role=STAFF&manages=true');
    const d = messages[locale].dashboard;
    await page.goto(`/${locale}/dashboard/team`);
    await page.getByRole('tab', { name: new RegExp(selected(d.team.filter, 'PROFILES')) }).click();
    const table = page.getByRole('region', { name: d.profiles.table });
    const lina = table.getByRole('row').filter({ hasText: 'Lina Example' });
    await expect(lina).toContainText(selected(d.profiles.listing, 'LISTED'));
    await expect(lina).toContainText('lina.example@example.test');
    const omar = table.getByRole('row').filter({ hasText: 'Omar Example' });
    await expect(omar).toContainText(selected(d.profiles.listing, 'other'));
    await expect(omar).toContainText(d.profiles.noAccount);
    await expect(page.getByText(d.profiles.consentHintBody)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'the doctors’ profiles');

    // A new doctor: both names first; the page lists nobody before their own consent.
    await page.getByRole('button', { name: d.profiles.add }).click();
    const form = page.getByRole('dialog', { name: d.profileForm.addTitle });
    await form.getByRole('button', { name: d.profileForm.add }).click();
    await expect(form.getByText(d.profileForm.required)).toHaveCount(2);
    await form.getByLabel(d.profileForm.title).fill('Dr.');
    await form.getByLabel(d.profileForm.firstName).fill('Sara');
    await form.getByLabel(d.profileForm.lastName).fill('Sample');
    await form
      .getByLabel(d.profileForm.specialty.replace('{language}', ownName('en')))
      .fill('Paediatrics');
    await form
      .getByLabel(d.profileForm.specialty.replace('{language}', ownName('ar')))
      .fill('طب الأطفال');
    await form.getByText(languageIn(locale, 'fr'), { exact: true }).click();
    await expectAccessibleAtBothWidths(page, 'the profile form');
    await form.getByRole('button', { name: d.profileForm.add }).click();
    await expect(form).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(d.profiles.addedNews, 'name'));
    const sara = table.getByRole('row').filter({ hasText: 'Sara Sample' });
    await expect(sara).toContainText(selected(d.profiles.listing, 'other'));
    await expect(sara).toContainText(languageIn(locale, 'fr'));

    // A correction keeps what was not changed.
    await omar.getByRole('button', { name: d.profiles.edit }).click();
    const edit = page.getByRole('dialog');
    await edit.getByLabel(d.profileForm.title).fill('');
    await edit.getByRole('button', { name: d.profileForm.save }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(d.profiles.savedNews, 'name'));
    await expect(table.getByRole('row').filter({ hasText: 'Omar Example' })).not.toContainText(
      'Dr.',
    );

    // Hiding asks first, and takes a consented profile off the page whatever the doctor agreed.
    await lina.getByRole('button', { name: d.profiles.hide }).click();
    const confirm = page.getByRole('dialog');
    await expect(confirm).toContainText(d.profileConfirm.hideBody);
    await confirm.getByRole('button', { name: d.profiles.hide }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(d.profiles.hiddenNews, 'name'));
    await expect(lina).toContainText(selected(d.profiles.listing, 'HIDDEN'));
    await expect(lina.getByRole('button', { name: d.profiles.show })).toBeVisible();
    // Nobody but the doctor agrees: the profile's form has no consent in it.
    await lina.getByRole('button', { name: d.profiles.edit }).click();
    await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(12);
    await page.getByRole('dialog').getByRole('button', { name: d.profileForm.cancel }).click();
  });

  test('lets a doctor agree to the listing and withdraw it, after reading what it means', async ({
    page,
  }, testInfo) => {
    const locale = await signedIn(page, testInfo, `role=DOCTOR&provider=${PROVIDER_ID}`);
    const d = messages[locale].dashboard;
    const p = d.publicProfile;
    await page.getByRole('link', { name: d.shell.profile }).click();
    await expect(page.getByRole('heading', { level: 1, name: p.title })).toBeVisible();
    await expect(page.getByText(selected(p.listingTitle, 'other'))).toBeVisible();
    await expect(page.getByText('Dr. Lina Example')).toBeVisible();
    for (const point of [p.consentFields, p.consentPublic, p.consentWithdraw, p.consentCopies]) {
      await expect(page.getByText(point)).toBeVisible();
    }
    await expect(page.getByRole('button', { name: p.withdraw })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'one’s own profile, not agreed');

    await page.getByRole('button', { name: p.agree }).click();
    await expect(page.getByRole('status')).toHaveText(p.agreedNews);
    await expect(page.getByText(selected(p.listingTitle, 'LISTED'))).toBeVisible();
    await expect(page.getByRole('button', { name: p.agree })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'one’s own profile, listed');

    await page.getByRole('button', { name: p.withdraw }).click();
    await expect(page.getByRole('status')).toHaveText(p.withdrawnNews);
    await expect(page.getByText(selected(p.listingTitle, 'other'))).toBeVisible();
  });

  test('gives a member who is no doctor no public profile', async ({ page }, testInfo) => {
    const locale = await signedIn(page, testInfo, 'role=STAFF');
    const d = messages[locale].dashboard;
    await expect(page.getByRole('link', { name: d.shell.profile })).toHaveCount(0);
    await page.goto(`/${locale}/dashboard/profile`);
    await expect(page.getByText(d.publicProfile.noProfile)).toBeVisible();
  });
});
