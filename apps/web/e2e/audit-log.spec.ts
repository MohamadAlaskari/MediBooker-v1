import { readFile } from 'node:fs/promises';
import { messages } from '@medibooker/i18n';
import type { Locator, Page, TestInfo } from '@playwright/test';
import type { AuditLogSearchDto } from '@medibooker/api-client';
import { hook, newAddress, selected, type Locale } from './support/journey';
import { onTheDashboard, PRACTICE_MANAGEMENT, PRACTICE_TEAM } from './support/staff';
import { SUPPORT_PERSON } from './support/support-access-stub';
import { expect, expectAccessibleAtBothWidths, test } from './support/test';

const SEARCH = '**/audit-events/search';
/** A page of the log, and the row with the names of its columns. */
const FIRST_PAGE = 51;
/** All entries of the stub's last seven days, and that row. */
const ALL = 61;

/** The audit log of practice management, read once. */
async function onTheLog(page: Page, testInfo: TestInfo): Promise<Locale> {
  const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
  await page.goto(`/${locale}/dashboard/settings/audit-log`);
  await expect(rowsOf(page)).toHaveCount(FIRST_PAGE);
  return locale;
}

function rowsOf(page: Page): Locator {
  return page.getByRole('table').getByRole('row');
}

/** Chooses a value of one of the filters, named by its label. */
async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`${label}$`) }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** What the page asks the API for next. */
async function asked(page: Page): Promise<AuditLogSearchDto> {
  const request = await page.waitForRequest(SEARCH);
  return request.postDataJSON() as AuditLogSearchDto;
}

test.describe('the audit log (08 M03 part 3b, W18, D18)', () => {
  test('shows practice management who did what, a page after the other', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const d = messages[locale].dashboard;
    const t = d.auditLog;
    await page.goto(`/${locale}/dashboard/settings`);
    await page.getByRole('link', { name: t.title }).click();
    await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible();
    const rows = rowsOf(page);
    await expect(rows).toHaveCount(FIRST_PAGE);

    const read = rows.filter({ hasText: 'Mona Example' });
    await expect(read).toContainText('Sara Example');
    await expect(read).toContainText(selected(t.who, 'STAFF'));
    await expect(read).toContainText(selected(t.groupName, 'PATIENT'));
    await expect(read).toContainText(d.auditEvents.patient_read);
    await expect(read).toContainText('09:41');
    // A patient's own cancellation: the patient did it, and the record is the appointment.
    const cancelled = rows.filter({ hasText: 'Yusuf Example' });
    await expect(cancelled).toContainText(selected(t.who, 'PATIENT'));
    await expect(cancelled).toContainText('11:30');
    // Someone from support chooses their name: the address that was let in stands below it.
    const bySupport = rows.filter({ hasText: SUPPORT_PERSON.name });
    await expect(bySupport).toContainText(selected(t.who, 'SUPPORT'));
    await expect(bySupport).toContainText(SUPPORT_PERSON.email);
    await expect(rows.filter({ hasText: selected(t.who, 'OPERATOR') })).toHaveCount(1);
    // An event this page does not know yet still shows, by its code.
    await expect(rows.filter({ hasText: 'later.than.this-page' })).toContainText(
      selected(t.who, 'other'),
    );
    await expectAccessibleAtBothWidths(page, 'the audit log');

    await page.getByRole('button', { name: t.more }).click();
    await expect(rows).toHaveCount(ALL);
    // The reading goes on with the first of the new ones.
    await expect(rows.nth(FIRST_PAGE)).toBeFocused();
    await expect(page.getByRole('button', { name: t.more })).toHaveCount(0);
  });

  test('narrows the log to a group, a person and a patient, with nothing of it in an address', async ({
    page,
  }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const t = messages[locale].dashboard.auditLog;
    const rows = rowsOf(page);
    const urls: string[] = [];
    page.on('request', (request) => {
      urls.push(decodeURIComponent(request.url()));
    });

    const byGroup = asked(page);
    await choose(page, t.group, selected(t.groupName, 'TEAM'));
    expect(await byGroup).toEqual({ category: 'TEAM', limit: 50 });
    await expect(rows).toHaveCount(3);
    await choose(page, t.group, t.allGroups);
    await choose(page, t.person, 'Lina Example');
    await expect(rows).toHaveCount(2);
    const bySupport = asked(page);
    await choose(page, t.person, t.anySupport);
    expect(await bySupport).toEqual({ support: true, limit: 50 });
    await expect(rows).toHaveCount(2);
    await expect(rows.last()).toContainText('Anna Example');
    await choose(page, t.person, t.everyone);

    // A patient is found as in the list of patients, also without the marks of a name.
    const patient = page.getByRole('combobox', { name: t.patient });
    await patient.pressSequentially('سارة');
    const option = page.getByRole('option', { name: /سارة مثال/ });
    await expect(option).toBeVisible();
    // While its list is open React Aria shows a screen reader the field and the list alone. What is
    // hidden meanwhile can be focused only once the list has closed: Tab closes it first.
    await expectAccessibleAtBothWidths(page, 'the patients found', ['aria-hidden-focus']);
    const byPatient = asked(page);
    await option.click();
    expect((await byPatient).patientId).toMatch(/^50000000-/);
    await expect(patient).toHaveValue('سارة مثال');
    await expect(rows.nth(1)).toContainText('سارة مثال');
    await page.getByRole('button', { name: t.clearPatient }).click();
    await expect(patient).toHaveValue('');
    await expect(patient).toBeFocused();
    await expect(rows.nth(1)).toContainText(selected(t.groupName, 'AUDIT'));

    // Typed, and left without choosing anybody: the field says again what the log is narrowed to.
    await patient.pressSequentially('nobody');
    await expect(page.getByText(t.noPatient)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(patient).toHaveValue('');

    // Nothing for these filters, and the way back.
    await choose(page, t.group, selected(t.groupName, 'SERVICE'));
    await expect(page.getByText(t.emptyBody)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'an audit log without entries');
    await page.getByRole('button', { name: t.clearFilters }).click();
    await expect(rows).toHaveCount(FIRST_PAGE);
    expect(urls.filter((url) => /سار|nobody|50000000-|80000000-/u.test(url))).toEqual([]);
  });

  test('takes days of one’s own, and says what is wrong with them', async ({ page }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const t = messages[locale].dashboard.auditLog;
    await choose(page, t.period, selected(t.periodOption, 'other'));
    const from = page.getByLabel(t.from, { exact: true });
    const to = page.getByLabel(t.to, { exact: true });
    // It starts with the days shown until now.
    await expect(from).toHaveValue('2026-11-02');
    await expect(to).toHaveValue('2026-11-08');
    await to.fill('2026-11-01');
    await expect(page.getByRole('main').getByRole('alert')).toContainText('366');
    await expect(from).toHaveAttribute('aria-invalid', 'true');
    await expectAccessibleAtBothWidths(page, 'days that cannot be');
    const own = asked(page);
    await from.fill('2026-10-20');
    expect(await own).toEqual({ from: '2026-10-20', to: '2026-11-01', limit: 50 });
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(rowsOf(page).last()).toContainText(selected(t.groupName, 'SERVICE'));
  });

  test('saves the log for the data protection officer, and refuses too much at once', async ({
    page,
  }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const d = messages[locale].dashboard;
    const t = d.auditLog;
    const started = page.waitForEvent('download');
    await page.getByRole('button', { name: t.export }).click();
    const file = await started;
    expect(file.suggestedFilename()).toBe(`${d.auditFile.name}-2026-11-02-2026-11-08.csv`);
    const text = await readFile(await file.path(), 'utf8');
    const lines = text.trim().split('\r\n');
    // Every entry of the days, not only the page that is shown, under the names of the columns.
    expect(lines).toHaveLength(ALL);
    expect(lines[0]).toContain('Asia/Riyadh');
    expect(text).toContain('2026-11-08 09:41:00');
    expect(text).toContain('Sara Example');
    // Patients by their id alone.
    expect(text).toContain('50000000-0000-4000-8000-000000000002');
    expect(text).not.toMatch(/Mona|Yusuf|سارة/u);

    await choose(page, t.period, selected(t.periodOption, 'MONTHS_12'));
    await expect(rowsOf(page)).toHaveCount(FIRST_PAGE);
    await page.getByRole('button', { name: t.export }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(t.tooLargeBody);
    await expectAccessibleAtBothWidths(page, 'an export of too many entries');
    // Other filters: what was refused was the choice before.
    await choose(page, t.period, selected(t.periodOption, 'DAYS_30'));
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  });

  test('says when the log could not be loaded, and tries again', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const t = messages[locale].dashboard.auditLog;
    await page.route(SEARCH, (route) => route.abort(), { times: 1 });
    await page.goto(`/${locale}/dashboard/settings/audit-log`);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(t.failedTitle);
    await expectAccessibleAtBothWidths(page, 'an audit log that could not be loaded');
    await page.getByRole('button', { name: t.retry }).click();
    await expect(rowsOf(page)).toHaveCount(FIRST_PAGE);
  });

  test('opens from the support accesses with what support did', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const d = messages[locale].dashboard;
    await hook('support-access', { email: newAddress(testInfo), state: 'ACTIVE' });
    await page.goto(`/${locale}/dashboard/team`);
    await page.getByRole('tab', { name: new RegExp(selected(d.team.tab, 'SUPPORT')) }).click();
    await page.getByRole('link', { name: d.supportAccess.showLog }).click();
    await expect(
      page.getByRole('button', { name: new RegExp(d.auditLog.anySupport) }),
    ).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(rowsOf(page).last()).toContainText('Anna Example');
  });

  test('keeps the log to practice management', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_TEAM);
    const urls: string[] = [];
    page.on('request', (request) => {
      urls.push(request.url());
    });
    await page.goto(`/${locale}/dashboard/settings/audit-log`);
    // As from every page of the settings that is not for them: to the opening hours.
    await expect(page).toHaveURL(`/${locale}/dashboard/settings/hours`);
    expect(urls.filter((url) => url.includes('audit-events'))).toEqual([]);
  });
});
