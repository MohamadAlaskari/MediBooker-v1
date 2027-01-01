import { messages } from '@medibooker/i18n';
import type { Locator, Page } from '@playwright/test';
import { STUB_CODE } from './support/auth-stub';
import {
  enterSignIn,
  hook,
  localeOf,
  newAddress,
  PASSWORD,
  register,
  selected,
  startOf,
  type Locale,
} from './support/journey';
import { PRACTICE_ID } from './support/practices';
import {
  chooseInRow,
  onTheDashboard,
  openRowMenu,
  PRACTICE_MANAGEMENT,
  supportWith,
} from './support/staff';
import { SUPPORT_PERSON } from './support/support-access-stub';
import { expect, expectAccessibleAtBothWidths, test } from './support/test';

const REASON = 'The opening hours on Friday look wrong.';
/** The stub's clock: 10:00 on its today in Riyadh (desk-stub.ts). */
const NOW = new Date('2026-11-08T07:00:00Z');
/** What the dashboard asks to know whether somebody may open it. */
const MEMBERSHIP = '**/me/membership';

/** The longer side of a sentence's one placeholder: the part of it a test can match on. */
function around(message: string, placeholder: string): string {
  const [before = '', rest = ''] = message.split(`{${placeholder}}`).map((part) => part.trim());
  return before.length >= rest.length ? before : rest;
}

function supportTab(page: Page, locale: Locale): Locator {
  return page.getByRole('tab', {
    name: new RegExp(selected(messages[locale].dashboard.team.tab, 'SUPPORT')),
  });
}

/** The bar on top of every page of someone from support. */
function supportBar(page: Page, locale: Locale): Locator {
  return page.getByRole('region', { name: messages[locale].dashboard.supportBar.label });
}

test.describe('support access, as practice management grants it (08 M03 part 3b, W15, W25)', () => {
  test('grants an access, sends its e-mail again and withdraws it', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const d = messages[locale].dashboard;
    const s = d.supportAccess;
    const f = d.supportForm;
    const address = `support-${newAddress(testInfo)}`;
    await page.goto(`/${locale}/dashboard/team`);
    await supportTab(page, locale).click();
    await expect(page.getByText(s.emptyTitle)).toBeVisible();
    await expect(page.getByText(s.hintBody)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'no support access yet');

    await page.getByRole('button', { name: s.grant }).click();
    const form = page.getByRole('dialog', { name: f.title });
    await form.getByRole('button', { name: f.send }).click();
    for (const wrong of [f.invalidEmail, f.reasonMissing, f.areasMissing]) {
      await expect(form.getByText(wrong)).toBeVisible();
    }
    const email = form.getByLabel(f.email);
    await expect(email).toBeFocused();
    await expectAccessibleAtBothWidths(page, 'the form of an access with mistakes');
    await form.getByLabel(f.reason).fill(REASON);
    await form.getByText(selected(s.area, 'SETTINGS'), { exact: true }).click();
    await expect(form.getByText(f.areasMissing)).toBeHidden();

    // A member of the team is no support, and the form says so in its own words.
    await email.fill('sara.example@example.test');
    await form.getByRole('button', { name: f.send }).click();
    await expect(form.getByRole('alert')).toContainText(f.memberTitle);
    await email.fill(address);
    await expect(form.getByRole('alert')).toHaveCount(0);
    await form.getByRole('button', { name: new RegExp(f.duration) }).click();
    await page.getByRole('option').first().click();
    await expect(form.getByText(new RegExp(`^${startOf(f.ends)}`))).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'the form of an access');
    await form.getByRole('button', { name: f.send }).click();
    await expect(form).toBeHidden();

    const news = page.getByRole('status');
    await expect(news).toContainText(around(s.grantedNews, 'email'));
    const row = page.getByRole('row').filter({ hasText: address });
    await expect(row).toContainText(REASON);
    await expect(row).toContainText(selected(s.area, 'SETTINGS'));
    await expect(row).toContainText(selected(s.state, 'INVITED'));
    await expect(row).toContainText(s.notAccepted);
    await expectAccessibleAtBothWidths(page, 'an access that waits');

    // One open access per address.
    await page.getByRole('button', { name: s.grant }).click();
    await form.getByLabel(f.email).fill(address);
    await form.getByLabel(f.reason).fill(REASON);
    await form.getByText(selected(s.area, 'DESK'), { exact: true }).click();
    await form.getByRole('button', { name: f.send }).click();
    await expect(form.getByRole('alert')).toContainText(f.invitedTitle);
    await form.getByRole('button', { name: f.cancel }).click();
    await expect(form).toBeHidden();

    const question = page.getByRole('dialog');
    await chooseInRow(row, locale, s.resend);
    await expect(question).toContainText(d.supportConfirm.resendBody);
    await question.getByRole('button', { name: d.supportConfirm.resend }).click();
    await expect(question).toBeHidden();
    await expect(news).toContainText(around(s.resentNews, 'email'));

    await chooseInRow(row, locale, s.withdraw);
    await expect(question).toContainText(d.supportConfirm.withdrawBody);
    await expectAccessibleAtBothWidths(page, 'withdrawing an access');
    await question.getByRole('button', { name: d.supportConfirm.keep }).click();
    await expect(question).toBeHidden();
    await expect(row).toContainText(selected(s.state, 'INVITED'));
    await chooseInRow(row, locale, s.withdraw);
    await question.getByRole('button', { name: d.supportConfirm.withdraw }).click();
    await expect(question).toBeHidden();
    await expect(news).toContainText(around(s.withdrawnNews, 'email'));
    // It stays in the list, and there is nothing left to do with it.
    await expect(row).toContainText(selected(s.state, 'other'));
    await expect(row).toContainText(s.neverAccepted);
    await expect(row.getByRole('button')).toHaveCount(0);
  });

  test('shows someone from support in the list of the team, and ends the access there', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const d = messages[locale].dashboard;
    const s = d.supportAccess;
    const email = newAddress(testInfo);
    await hook('support-access', { email, state: 'ACTIVE' });
    await hook('support-access', { email, state: 'ENDED', reason: 'unreadable' });
    await page.goto(`/${locale}/dashboard/team`);

    // Last in the list, and counted as nobody of the team.
    const people = page.getByRole('table').getByRole('rowheader');
    await expect(people).toHaveCount(5);
    await expect(people.last()).toContainText(SUPPORT_PERSON.name);
    await expect(
      page.getByRole('button', { name: new RegExp(`${selected(d.team.filter, 'other')} \\(4\\)`) }),
    ).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: SUPPORT_PERSON.name });
    await expect(row).toContainText(d.shell.support);
    await expect(row).toContainText(startOf(d.team.until).trim());
    await expectAccessibleAtBothWidths(page, 'the team with someone from support');
    const menu = await openRowMenu(row, locale);
    await expect(menu.getByRole('menuitem')).toHaveText([d.team.endSupport]);
    await page.keyboard.press('Escape');
    await chooseInRow(row, locale, d.team.endSupport);
    const question = page.getByRole('dialog');
    await expect(question).toContainText(SUPPORT_PERSON.name);
    await question.getByRole('button', { name: d.supportConfirm.end }).click();
    await expect(question).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(s.endedNews, 'name'));
    await expect(people).toHaveCount(4);

    // What was is still there to read, also where the installation allows no access any more.
    await hook('support-access', { email, enabled: 'false' });
    await page.reload();
    await supportTab(page, locale).click();
    await expect(page.getByText(s.offTitle)).toBeVisible();
    await expect(page.getByRole('button', { name: s.grant })).toHaveCount(0);
    const over = page.getByRole('row').filter({ hasText: SUPPORT_PERSON.name });
    await expect(over).toHaveCount(2);
    await expect(over.first()).toContainText(selected(s.state, 'other'));
    // A reason that cannot be opened any more hides nothing else.
    await expect(over.last()).toContainText(s.reasonUnreadable);
    await expectAccessibleAtBothWidths(page, 'the history of support');
  });
});

test.describe('the dashboard of someone from support (08 M03 part 3b)', () => {
  test('opens the settings and the services, and nothing that holds patients', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, supportWith('SETTINGS'), '/services');
    const d = messages[locale].dashboard;
    const bar = supportBar(page, locale);
    await expect(bar).toContainText('18:00');
    await expect(bar).toContainText(d.supportBar.recorded);
    await expect(page.getByRole('button', { name: d.services.add })).toBeVisible();
    const nav = page.getByRole('navigation', { name: d.shell.nav });
    await expect(nav.getByRole('link')).toHaveText([d.shell.services, d.shell.settings]);
    await expect(page.getByRole('complementary')).toContainText(d.shell.support);
    await expectAccessibleAtBothWidths(page, 'the services for support');

    await nav.getByRole('link', { name: d.shell.settings }).click();
    await expect(page.getByRole('heading', { level: 1, name: d.settings.title })).toBeVisible();
    // The audit log is for practice management alone, and so is publishing the page.
    await expect(page.getByRole('link', { name: d.auditLog.title })).toHaveCount(0);
    await page.goto(`/${locale}/dashboard/settings/page`);
    await expect(page.getByText(d.page.onlyManagement)).toBeVisible();
    await expect(page.getByRole('button', { name: d.page.takeOffline })).toHaveCount(0);

    for (const path of ['/patients', '/calendar', '/team', '/settings/audit-log']) {
      await page.goto(`/${locale}/dashboard${path}`);
      await expect(
        page.getByRole('heading', { level: 1, name: d.supportOutside.title }),
      ).toBeVisible();
      await expect(page.getByRole('table')).toHaveCount(0);
      await expect(bar).toBeVisible();
    }
    await expectAccessibleAtBothWidths(page, 'a page that support may not open');
    await page.getByRole('link', { name: d.supportOutside.toServices }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard/services`);
  });

  test('opens the desk as the practice team has it, without the settings', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, supportWith('DESK'));
    const d = messages[locale].dashboard;
    await expect(supportBar(page, locale)).toBeVisible();
    await expect(page.getByRole('row', { name: /Omar Beispiel/ })).toBeVisible();
    const nav = page.getByRole('navigation', { name: d.shell.nav });
    await expect(nav.getByRole('link', { name: d.shell.team, exact: true })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'the day for support');

    await nav.getByRole('link', { name: d.shell.services }).click();
    await expect(page.getByText(d.services.readOnly)).toBeVisible();
    await nav.getByRole('link', { name: d.shell.settings }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard/settings/hours`);
    // The other settings lead there too, as for the practice team.
    await page.goto(`/${locale}/dashboard/settings/appearance`);
    await expect(page).toHaveURL(`/${locale}/dashboard/settings/hours`);
    await page.goto(`/${locale}/dashboard/team`);
    await expect(
      page.getByRole('heading', { level: 1, name: d.supportOutside.title }),
    ).toBeVisible();
    await page.getByRole('link', { name: d.supportOutside.toToday }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard`);
  });

  test('closes by itself when the access is over', async ({ page }, testInfo) => {
    await page.clock.install({ time: NOW });
    const locale = await onTheDashboard(
      page,
      testInfo,
      supportWith('DESK', '2026-11-08T07:05:00Z'),
    );
    const d = messages[locale].dashboard;
    await expect(page.getByRole('row', { name: /Omar Beispiel/ })).toBeVisible();
    await hook('end-support', { email: newAddress(testInfo) });
    await page.clock.fastForward('05:02');
    await expect(page.getByRole('heading', { level: 1, name: d.supportEnded.title })).toBeVisible();
    // Nothing of the practice's patients stays on the screen.
    await expect(page.getByText(/Omar Beispiel/)).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'an access that is over');
    await page.getByRole('button', { name: messages[locale].auth.account.signOut }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in`));
  });

  test('closes for a patient of the practice too, after an answer that failed, and for good', async ({
    page,
  }, testInfo) => {
    await page.clock.install({ time: NOW });
    const locale = await onTheDashboard(
      page,
      testInfo,
      supportWith('DESK', '2026-11-08T07:05:00Z'),
    );
    const patient = page.getByRole('row', { name: /Omar Beispiel/ });
    await expect(patient).toBeVisible();
    await hook('end-support', { email: newAddress(testInfo), patient: 'true' });
    const unavailable = { status: 503, contentType: 'application/problem+json', body: '{}' };
    await page.route(MEMBERSHIP, (route) => route.fulfill(unavailable), { times: 1 });
    const failed = page.waitForResponse(MEMBERSHIP);
    await page.clock.fastForward('05:02');
    expect((await failed).status()).toBe(503);
    await expect(patient).toBeVisible();

    // Asked again half a minute later, and then never: no other answer brings the practice back.
    await page.clock.fastForward('00:31');
    const ended = page.getByRole('heading', {
      level: 1,
      name: messages[locale].dashboard.supportEnded.title,
    });
    await expect(ended).toBeVisible();
    let questions = 0;
    await page.route(MEMBERSHIP, (route) => {
      questions += 1;
      return route.fulfill(unavailable);
    });
    await page.clock.fastForward('02:00');
    await page.evaluate(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(ended).toBeVisible();
    await expect(patient).toHaveCount(0);
    expect(questions).toBe(0);
  });

  test('lets the person accept from the link of the e-mail (W26, E16)', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const a = messages[locale].auth;
    const t = a.supportInvitation;
    const email = newAddress(testInfo);
    await register(email, locale);
    await hook('second-factor', { email });
    const answer = await hook('support-invite', { email, areas: 'SETTINGS' });
    const { token } = (await answer.json()) as { token: string };

    await page.goto(
      `/${locale}/staff-invitation#practice=${PRACTICE_ID}&token=${token}&kind=support`,
    );
    await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible();
    await expect(page).toHaveURL(`/${locale}/staff-invitation`);
    await expectAccessibleAtBothWidths(page, 'an invitation to support access, signed out');
    await page.getByRole('link', { name: a.staffInvitation.signIn }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in#next=`));
    await enterSignIn(page, locale, email);
    await page.getByLabel(a.signIn.codeLabel, { exact: true }).fill(STUB_CODE);
    await page.getByRole('button', { name: a.signIn.verify }).click();

    // Signing in came back to the invitation, still the one of support: that it ends comes first.
    await expect(page).toHaveURL(`/${locale}/staff-invitation`);
    await expect(page.getByRole('note')).toContainText(t.alertTitle);
    await expect(page.getByText(email)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'an invitation to support access, signed in');
    await page.getByLabel(a.passwordLabel, { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: t.accept }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard/services`);
    await expect(supportBar(page, locale)).toBeVisible();
  });
});
