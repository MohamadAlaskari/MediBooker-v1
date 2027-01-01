/** A member of the practice's team in the tests of the dashboard: an account, a place, both factors. */
import { messages } from '@medibooker/i18n';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { STUB_CODE } from './auth-stub';
import { enterSignIn, hook, localeOf, newAddress, register, startOf, type Locale } from './journey';
import { expect } from './test';

/** A place as the operator's command gives it: a base role, and practice management on top (D17). */
export const PRACTICE_TEAM = { role: 'STAFF' };
export const PRACTICE_MANAGEMENT = { role: 'STAFF', manages: 'true' };

/** When the access of someone from support ends: 18:00 on the stub's today in Riyadh. */
const SUPPORT_ENDS = '2026-11-08T15:00:00Z';

/** Someone from support whom practice management let in for a time (M03 part 3b). */
export function supportWith(areas: 'SETTINGS' | 'DESK' | 'SETTINGS,DESK', ends = SUPPORT_ENDS) {
  return { role: 'STAFF', areas, ends };
}

/** A new member of the team, signed in with both factors, on the first page of the dashboard. */
export async function onTheDashboard(
  page: Page,
  testInfo: TestInfo,
  place: Record<string, string>,
  /** The page below the dashboard where signing in leads. */
  arrival = '',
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
  await expect(page).toHaveURL(`/${locale}/dashboard${arrival}`);
  return locale;
}

/** What the "…" at the end of a row offers, once it is open. */
export async function openRowMenu(row: Locator, locale: Locale): Promise<Locator> {
  const { actionsFor } = messages[locale].dashboard.team;
  await row.getByRole('button', { name: new RegExp(startOf(actionsFor)) }).click();
  return row.page().getByRole('menu');
}

/** Chooses one thing that can be done with the person of a row. */
export async function chooseInRow(row: Locator, locale: Locale, action: string): Promise<void> {
  const menu = await openRowMenu(row, locale);
  await menu.getByRole('menuitem', { name: action, exact: true }).click();
  // Its popover is a dialog too, until it has faded: what follows asks in one of its own.
  await expect(row.page().locator('[data-slot="dropdown-menu"]')).toHaveCount(0);
}
