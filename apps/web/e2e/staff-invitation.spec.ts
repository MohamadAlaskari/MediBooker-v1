import { messages } from '@medibooker/i18n';
import type { Page, TestInfo } from '@playwright/test';
import { STUB_CODE } from './support/auth-stub';
import { API_STUB_PORT } from './support/ports';
import { PRACTICE_ID } from './support/practices';
import { chooseInRow } from './support/staff';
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

/** An address of this test alone, in the characters a new account may have. */
function addressOf({ project, testId, repeatEachIndex, retry }: TestInfo, who: string): string {
  return `${project.name}-${testId}-${who}-${String(repeatEachIndex)}-${String(retry)}@example.test`;
}

async function register(testInfo: TestInfo, email: string): Promise<void> {
  await fetch(`${STUB}/api/v1/auth/register`, {
    method: 'POST',
    body: JSON.stringify({ email, password: PASSWORD, locale: localeOf(testInfo) }),
  });
}

/** A member of practice management, signed in with both factors, on the team page. */
async function asManagement(page: Page, testInfo: TestInfo): Promise<Locale> {
  const locale = localeOf(testInfo);
  const a = messages[locale].auth;
  const email = addressOf(testInfo, 'manager');
  await register(testInfo, email);
  const query = `email=${encodeURIComponent(email)}`;
  await fetch(`${STUB}/__staff?${query}&role=STAFF&manages=true`);
  await fetch(`${STUB}/__second-factor?${query}`);
  await page.goto(`/${locale}/dashboard`);
  await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in#next=`));
  await page.getByLabel(a.emailLabel, { exact: true }).fill(email);
  await page.getByLabel(a.passwordLabel, { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: a.signIn.submit }).click();
  await page.getByLabel(a.signIn.codeLabel, { exact: true }).fill(STUB_CODE);
  await page.getByRole('button', { name: a.signIn.verify }).click();
  await expect(page).toHaveURL(`/${locale}/dashboard`);
  await page.goto(`/${locale}/dashboard/team`);
  await expect(
    page.getByRole('heading', { level: 1, name: messages[locale].dashboard.team.title }),
  ).toBeVisible();
  return locale;
}

/** An invitation practice management sent, and the token of its e-mail's link. */
async function invited(
  email: string,
  place = 'role=STAFF',
): Promise<{ readonly token: string; readonly link: string }> {
  const answer = await fetch(`${STUB}/__invite?email=${encodeURIComponent(email)}&${place}`);
  const { token } = (await answer.json()) as { token: string };
  return { token, link: `#practice=${PRACTICE_ID}&token=${token}` };
}

test.describe('invitations to the team (08 M03 part 2, W16, E09)', () => {
  test('lets practice management invite, send again and withdraw', async ({ page }, testInfo) => {
    const locale = await asManagement(page, testInfo);
    const d = messages[locale].dashboard;
    const errors = messages[locale].errors;
    const address = addressOf(testInfo, 'new');

    await page.getByRole('button', { name: d.team.invite }).click();
    const form = page.getByRole('dialog', { name: d.inviteForm.title });
    const email = form.getByLabel(d.inviteForm.email);
    await email.fill('not an address');
    await form.getByRole('button', { name: d.inviteForm.send }).click();
    await expect(form.getByText(d.inviteForm.invalidEmail)).toBeVisible();
    await email.fill(address);
    await form.getByText(d.inviteForm.doctor, { exact: true }).click();
    await form.getByRole('button', { name: new RegExp(d.inviteForm.doctorLink) }).click();
    // Another account is Lina already: one account per doctor.
    await expect(page.getByRole('option', { name: /Dr\. Lina Example/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.getByRole('option', { name: 'Dr. Omar Example' }).click();
    await expectAccessibleAtBothWidths(page, 'the invitation form');
    await form.getByRole('button', { name: d.inviteForm.send }).click();
    await expect(form).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(d.team.invitedNews, 'email'));

    // The view of the invitations opens with the new one, its doctor and how long it works.
    await expect(
      page.getByRole('tab', { name: new RegExp(selected(d.team.tab, 'INVITATIONS')) }),
    ).toHaveAttribute('aria-selected', 'true');
    const row = page.getByRole('row').filter({ hasText: address });
    await expect(row).toContainText('Dr. Omar Example');
    await expect(row).toContainText('2026');
    await expectAccessibleAtBothWidths(page, 'the open invitations');

    // A second invitation of the address is a resend of the first; a member is not invited.
    for (const [to, code] of [
      [address, 'ALREADY_INVITED'],
      ['sara.example@example.test', 'ALREADY_A_MEMBER'],
    ] as const) {
      await page.getByRole('button', { name: d.team.invite }).click();
      await form.getByLabel(d.inviteForm.email).fill(to);
      await form.getByRole('button', { name: d.inviteForm.send }).click();
      await expect(form.getByRole('alert')).toHaveText(errors[code]);
      await form.getByRole('button', { name: d.inviteForm.cancel }).click();
      await expect(form).toBeHidden();
    }

    const confirm = page.getByRole('dialog');
    await chooseInRow(row, locale, d.invitations.resend);
    await expect(confirm).toContainText(d.invitationConfirm.resendBody);
    await confirm.getByRole('button', { name: d.invitations.resend }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(d.team.resentNews, 'email'));

    await chooseInRow(row, locale, d.invitations.withdraw);
    await expectAccessibleAtBothWidths(page, 'withdrawing an invitation');
    await confirm.getByRole('button', { name: d.invitations.withdraw }).click();
    await expect(confirm).toBeHidden();
    // Its row leaves the list, and the page still says what happened.
    await expect(page.getByRole('status')).toContainText(around(d.team.withdrawnNews, 'email'));
    await expect(row).toHaveCount(0);
    await expect(page.getByText(d.invitations.empty)).toBeVisible();
  });

  test('takes a new person from the link through signing up to setting up two-step sign-in', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const a = messages[locale].auth;
    const address = addressOf(testInfo, 'joiner');
    const { link } = await invited(address, 'role=STAFF&manages=true');

    await page.goto(`/${locale}/staff-invitation${link}`);
    await expect(
      page.getByRole('heading', { level: 1, name: a.staffInvitation.title }),
    ).toBeVisible();
    // The token leaves the address bar and the history at once.
    await expect(page).toHaveURL(`/${locale}/staff-invitation`);
    await expect(page.getByText(a.staffInvitation.signedOutBody)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'an invitation, signed out');

    await page.getByRole('link', { name: a.staffInvitation.signUp }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-up#next=`));
    // On this way there are no patient details to give: no steps, and a word about the invitation.
    await expect(page.getByText(a.signUp.invitedBody)).toBeVisible();
    await expect(page.getByText(a.signUp.stepDetails, { exact: true })).toHaveCount(0);
    await page.getByLabel(a.emailLabel, { exact: true }).fill(address);
    await page.getByLabel(a.passwordLabel, { exact: true }).fill(PASSWORD);
    await page.getByText(a.signUp.consent, { exact: true }).click();
    await page.getByRole('button', { name: a.signUp.submit }).click();

    await expect(page).toHaveURL(`/${locale}/staff-invitation`);
    await expect(page.getByText(address)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'an invitation, signed in');
    // The link proves the mailbox, the password who signed up: a wrong one does nothing.
    const password = page.getByLabel(a.passwordLabel, { exact: true });
    await password.fill('not the password');
    await page.getByRole('button', { name: a.staffInvitation.accept }).click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(
      messages[locale].errors.INVALID_CREDENTIALS,
    );
    await password.fill(PASSWORD);
    await page.getByRole('button', { name: a.staffInvitation.accept }).click();
    await expect(page).toHaveURL(`/${locale}/dashboard`);
    await expect(page.getByRole('heading', { level: 1, name: a.twoFactor.title })).toBeVisible();
  });

  test('says an invitation cannot be used with another account, and a link without its token', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    const a = messages[locale].auth;
    const someoneElse = addressOf(testInfo, 'other');
    await register(testInfo, someoneElse);
    const { link } = await invited(addressOf(testInfo, 'invited'));

    await page.goto(`/${locale}/staff-invitation${link}`);
    await page.getByRole('link', { name: a.staffInvitation.signIn }).click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/sign-in#next=`));
    await page.getByLabel(a.emailLabel, { exact: true }).fill(someoneElse);
    await page.getByLabel(a.passwordLabel, { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: a.signIn.submit }).click();
    // Signing in came back to the invitation, which names the account it would accept with.
    await expect(page).toHaveURL(`/${locale}/staff-invitation`);
    await expect(page.getByText(someoneElse)).toBeVisible();
    await page.getByLabel(a.passwordLabel, { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: a.staffInvitation.accept }).click();
    // In the page: Next.js has an alert of its own, the announcer of a new route.
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      a.staffInvitation.unusableTitle,
    );
    await expectAccessibleAtBothWidths(page, 'an invitation that cannot be used');

    // A new document: the page reads a link once per load.
    await page.goto('about:blank');
    await page.goto(`/${locale}/staff-invitation#practice=${PRACTICE_ID}`);
    await expect(
      page.getByRole('heading', { level: 1, name: a.staffInvitation.incompleteTitle }),
    ).toBeVisible();
  });
});
