/** A member of the practice's team in the tests of the dashboard: an account, a place, both factors. */
import { messages } from '@medibooker/i18n';
import type { Page, TestInfo } from '@playwright/test';
import { STUB_CODE } from './auth-stub';
import { enterSignIn, hook, localeOf, newAddress, register, type Locale } from './journey';
import { expect } from './test';

/** A place as the operator's command gives it: a base role, and practice management on top (D17). */
export const PRACTICE_TEAM = { role: 'STAFF' };
export const PRACTICE_MANAGEMENT = { role: 'STAFF', manages: 'true' };

/** A new member of the team, signed in with both factors, on the first page of the dashboard. */
export async function onTheDashboard(
  page: Page,
  testInfo: TestInfo,
  place: Record<string, string>,
): Promise<Locale> {
  const locale = localeOf(testInfo);
  const { signIn } = messages[locale].auth;
  const email = newAddress(testInfo);
  await register(email, locale);
  await hook('staff', { email, ...place });
  await hook('second-factor', { email });
  await page.goto(`/${locale}/dashboard`);
  await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in#next=`));
  await enterSignIn(page, locale, email);
  await page.getByLabel(signIn.codeLabel, { exact: true }).fill(STUB_CODE);
  await page.getByRole('button', { name: signIn.verify }).click();
  await expect(page).toHaveURL(`/${locale}/dashboard`);
  return locale;
}
