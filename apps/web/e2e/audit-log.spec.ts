import { readFile } from 'node:fs/promises';
import { messages } from '@medibooker/i18n';
import type { Locator, Page, TestInfo } from '@playwright/test';
import type { AuditLogSearchDto, AuditSummaryFilterDto } from '@medibooker/api-client';
import { hook, newAddress, selected, type Locale } from './support/journey';
import { onTheDashboard, PRACTICE_MANAGEMENT, PRACTICE_TEAM } from './support/staff';
import { SUPPORT_PERSON } from './support/support-access-stub';
import { expect, expectAccessible, expectAccessibleAtBothWidths, test } from './support/test';

const SEARCH = '**/audit-events/search';
const SUMMARY = '**/audit-events/summary';
/** A page of the log, and the row with the names of its columns. */
const FIRST_PAGE = 51;
/** The entries of the stub's last seven days without what a list only showed, and that row. */
const ALL = 64;
/** What a list only showed: by day, at night, and to support. */
const SEEN_IN_A_LIST = 3 + 2 + 1;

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

/** What the page asks for next for its overview. */
async function askedForOverview(page: Page): Promise<AuditSummaryFilterDto> {
  const request = await page.waitForRequest(SUMMARY);
  return request.postDataJSON() as AuditSummaryFilterDto;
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
    expect(await byGroup).toEqual({ category: 'TEAM', withoutLists: true, limit: 50 });
    await expect(rows).toHaveCount(3);
    await choose(page, t.group, t.allGroups);
    await choose(page, t.person, 'Lina Example');
    await expect(rows).toHaveCount(3);
    const bySupport = asked(page);
    await choose(page, t.person, t.anySupport);
    // What a list showed someone from support is part of the answer.
    expect(await bySupport).toEqual({ support: true, limit: 50 });
    const withLists = page.getByRole('checkbox', { name: t.withLists });
    await expect(withLists).toBeChecked();
    await expect(rows).toHaveCount(3);
    await expect(rows.last()).toContainText('Anna Example');
    await choose(page, t.person, t.everyone);
    await expect(withLists).not.toBeChecked();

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
    // For one patient it matters who came across them in a list too.
    await expect(withLists).toBeChecked();
    await page.getByRole('button', { name: t.clearPatient }).click();
    await expect(patient).toHaveValue('');
    await expect(patient).toBeFocused();
    await expect(withLists).not.toBeChecked();
    await expect(rows.nth(1)).toContainText(selected(t.groupName, 'AUDIT'));

    // Typed, and left without choosing anybody: the field says again what the log is narrowed to.
    await patient.pressSequentially('nobody');
    await expect(page.getByText(t.noPatient)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(patient).toHaveValue('');

    // Nothing for these filters, and the way back.
    await choose(page, t.group, selected(t.groupName, 'SERVICE'));
    await expect(page.getByText(t.emptyBody)).toBeVisible();
    await expect(page.getByText(t.emptyLists)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'an audit log without entries');
    await page.getByText(t.withLists).click();
    await expect(page.getByText(t.emptyBody)).toBeVisible();
    await expect(page.getByText(t.emptyLists)).toHaveCount(0);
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
    expect(await own).toEqual({
      from: '2026-10-20',
      to: '2026-11-01',
      withoutLists: true,
      limit: 50,
    });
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
    // The name says what is missing, for whoever gets the file without having seen the page.
    const { name, filtered, withoutLists } = d.auditFile;
    expect(file.suggestedFilename()).toBe(`${name}-2026-11-02-2026-11-08-${withoutLists}.csv`);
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

    await choose(page, t.person, t.anySupport);
    const ofSupport = page.waitForEvent('download');
    await page.getByRole('button', { name: t.export }).click();
    expect((await ofSupport).suggestedFilename()).toBe(
      `${name}-2026-11-02-2026-11-08-${filtered}.csv`,
    );
    await choose(page, t.person, t.everyone);

    await choose(page, t.period, selected(t.periodOption, 'MONTHS_12'));
    await expect(rowsOf(page)).toHaveCount(FIRST_PAGE);
    await page.getByRole('button', { name: t.export }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(t.tooLargeBody);
    await expectAccessibleAtBothWidths(page, 'an export of too many entries');
    // Other filters: what was refused was the choice before.
    await choose(page, t.period, selected(t.periodOption, 'DAYS_30'));
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  });

  test('leaves out what a list only showed, until it is asked for', async ({ page }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const d = messages[locale].dashboard;
    const t = d.auditLog;
    await expect(page.getByText(t.exportWithoutLists)).toBeVisible();
    const everything = asked(page);
    await page.getByText(t.withLists).click();
    expect(await everything).toEqual({ limit: 50 });
    await expect(page.getByText(t.exportWithoutLists)).toHaveCount(0);
    await page.getByRole('button', { name: t.more }).click();
    await expect(rowsOf(page)).toHaveCount(ALL + SEEN_IN_A_LIST);
    await expect(
      rowsOf(page).filter({
        hasText: new RegExp(`${d.auditEvents.patient_list}|${d.auditEvents.appointment_list}`),
      }),
    ).toHaveCount(SEEN_IN_A_LIST);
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
    // Also the names that a list showed them.
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(rowsOf(page).last()).toContainText('Anna Example');
    await expect(rowsOf(page).last()).toContainText(d.auditEvents.appointment_list);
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

test.describe('the overview above the audit log (08 M03 part 3c, W18)', () => {
  /** The columns of the stub's seven days from 2 to 8 November: nothing on the 2nd, 3rd and 6th. */
  const FOURTH = 2;
  const FIFTH = 3;

  function columnsOf(page: Page): Locator {
    return page.getByRole('toolbar').getByRole('button');
  }

  /** The title of the diagram: how many entries the numbers are about. */
  function titleOf(page: Page): Locator {
    return page.getByRole('heading', { level: 3 }).first();
  }

  function figure(page: Page, label: string): Locator {
    return page.getByRole('button', { name: new RegExp(`^${label}`) });
  }

  test('counts what happened, and leads from each number to its entries', async ({
    page,
  }, testInfo) => {
    const overview = askedForOverview(page);
    const locale = await onTheLog(page, testInfo);
    const d = messages[locale].dashboard;
    const t = d.auditLog;
    const o = d.auditOverview;
    // On the days of the log, whatever the clock says by then.
    expect(await overview).toEqual({ from: '2026-11-02', to: '2026-11-08' });
    await expect(titleOf(page)).toContainText('63');
    await expect(page.getByText(o.withoutLists)).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'the overview');

    const rows = rowsOf(page);
    const narrowed = asked(page);
    await figure(page, o.exports).click();
    expect(await narrowed).toEqual({ highlight: 'EXPORTS', withoutLists: true, limit: 50 });
    await expect(rows).toHaveCount(2);
    await expect(rows.last()).toContainText('Yusuf Example');
    await expect(figure(page, o.exports)).toHaveAttribute('aria-pressed', 'true');
    await expectAccessibleAtBothWidths(page, 'the entries of one figure');
    // The other figures still say what they would show. At night it was one entry, and two names in a
    // list: the log shows both, and the diagram counts them.
    const atNight = asked(page);
    await figure(page, o.outsideHours).click();
    expect(await atNight).toEqual({ highlight: 'OUTSIDE_HOURS', limit: 50 });
    await expect(rows).toHaveCount(4);
    await expect(rows.last()).toContainText('Lina Example');
    await expect(rows.last()).toContainText('23:30');
    await expect(rows.nth(1)).toContainText(d.auditEvents.patient_list);
    await expect(titleOf(page)).toContainText('3');
    await expect(page.getByText(o.withLists)).toBeVisible();

    // What was pressed stands beside the entries too, and goes from there.
    await page
      .getByRole('button', { name: t.removeFilter.replace('{filter}', o.outsideHours) })
      .click();
    await expect(page.getByRole('heading', { level: 2, name: t.entries })).toBeFocused();
    await expect(rows).toHaveCount(FIRST_PAGE);

    // Support and the groups are filters of the page: both say the same.
    await figure(page, o.support).click();
    await expect(page.getByRole('button', { name: new RegExp(t.anySupport) })).toBeVisible();
    await expect(rows).toHaveCount(3);
    await figure(page, o.support).click();
    await expect(page.getByRole('button', { name: new RegExp(t.everyone) })).toBeVisible();
    await figure(page, selected(t.groupName, 'TEAM')).click();
    await expect(
      page.getByRole('button', {
        name: new RegExp(`${selected(t.groupName, 'TEAM')}.*${t.group}$`),
      }),
    ).toBeVisible();
    await expect(rows).toHaveCount(3);
  });

  test('opens a day and an hour of it, and finds the way back', async ({ page }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const o = messages[locale].dashboard.auditOverview;
    const rows = rowsOf(page);
    await expect(columnsOf(page)).toHaveCount(7);
    await expect(columnsOf(page).first()).toBeDisabled();
    const ofTheDay = asked(page);
    await columnsOf(page).nth(FOURTH).click();
    expect(await ofTheDay).toEqual({
      from: '2026-11-04',
      to: '2026-11-04',
      withoutLists: true,
      limit: 50,
    });
    await expect(rows).toHaveCount(2);
    const back = page.getByRole('button', { name: new RegExp(o.back.replace('{days}', '')) });
    await expect(back).toBeFocused();
    // A single day shows its hours, and when the practice was open.
    await expect(columnsOf(page)).toHaveCount(24);
    await expect(page.getByText(o.openingHours, { exact: true })).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'the hours of a day');

    const ofTheHour = asked(page);
    await columnsOf(page).nth(23).click();
    expect((await ofTheHour).hour).toBe(23);
    await expect(columnsOf(page).nth(23)).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(2);

    await back.click();
    await expect(titleOf(page)).toBeFocused();
    await expect(titleOf(page)).toContainText('63');
    await expect(columnsOf(page)).toHaveCount(7);
    await expect(rows).toHaveCount(FIRST_PAGE);
  });

  test('says that the opening hours changed since, and keeps a figure the log hides', async ({
    page,
  }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const d = messages[locale].dashboard;
    const t = d.auditLog;
    const o = d.auditOverview;
    const [changed = ''] = o.hoursChanged.split('{at}');
    await expect(page.getByText(changed)).toHaveCount(0);
    await choose(page, t.period, selected(t.periodOption, 'DAYS_30'));
    await expect(page.getByText(changed)).toContainText('2026');
    await expectAccessibleAtBothWidths(page, 'the overview of changed hours');

    // In this group support has nothing but names that a list showed. The log hides them when it is
    // told to, and the figure still counts them.
    await choose(page, t.period, selected(t.periodOption, 'DAYS_7'));
    await choose(page, t.person, t.anySupport);
    await choose(page, t.group, selected(t.groupName, 'APPOINTMENT'));
    await expect(rowsOf(page)).toHaveCount(2);
    await page.getByText(t.withLists).click();
    await expect(page.getByText(t.emptyLists)).toBeVisible();
    await expect(figure(page, o.support)).toContainText('1');
  });

  test('says each number to the pointer and the keyboard, and all of them as a table', async ({
    page,
  }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const o = messages[locale].dashboard.auditOverview;
    const tooltip = page.getByRole('tooltip');
    await page.mouse.move(1, 1);
    await columnsOf(page).nth(5).hover();
    await expect(tooltip).toContainText('52');
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
    await page.mouse.move(1, 1);

    // One stop for the keyboard: the arrows move in the reading direction, over what is empty.
    await page.getByRole('radio', { name: o.overTime }).focus();
    await page.keyboard.press('Tab');
    await expect(columnsOf(page).nth(FOURTH)).toBeFocused();
    await expect(tooltip).toBeVisible();
    await expectAccessible(page, 'the tooltip of a column');
    const next = locale === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.press(next);
    await expect(columnsOf(page).nth(FIFTH)).toBeFocused();
    await page.keyboard.press(next);
    await expect(tooltip).toContainText('52');

    await page.getByRole('button', { name: o.showNumbers }).click();
    const numbers = page.getByRole('table').first().getByRole('row');
    await expect(numbers).toHaveCount(8);
    await expect(numbers.nth(6)).toContainText('52');
    await expectAccessibleAtBothWidths(page, 'the numbers of the diagram');
    await numbers.nth(4).getByRole('button').click();
    await expect(page.getByRole('table').first().getByRole('row')).toHaveCount(25);
    await page.getByRole('button', { name: o.showChart }).click();
    await expect(columnsOf(page)).toHaveCount(24);
  });

  test('has none for one person, and says why', async ({ page }, testInfo) => {
    const locale = await onTheLog(page, testInfo);
    const t = messages[locale].dashboard.auditLog;
    const o = messages[locale].dashboard.auditOverview;
    await figure(page, o.opened).click();
    await expect(rowsOf(page)).toHaveCount(4);
    const summaries: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/summary')) summaries.push(request.url());
    });
    const ofOnePerson = asked(page);
    await choose(page, t.person, 'Sara Example');
    const { personId, ...rest } = await ofOnePerson;
    expect(personId).toMatch(/^80000000-/);
    // What was pressed in the overview goes with it.
    expect(rest).toEqual({ withoutLists: true, limit: 50 });
    await expect(page.getByText(o.onePersonBody)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(FIRST_PAGE);
    await expectAccessibleAtBothWidths(page, 'the log of one person');
    expect(summaries).toEqual([]);
  });

  test('leaves the log as it is when it cannot be loaded, and tries again', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const t = messages[locale].dashboard.auditLog;
    const o = messages[locale].dashboard.auditOverview;
    await page.route(SUMMARY, (route) => route.abort(), { times: 1 });
    await page.goto(`/${locale}/dashboard/settings/audit-log`);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(o.failedTitle);
    await expect(rowsOf(page)).toHaveCount(FIRST_PAGE);
    await expectAccessibleAtBothWidths(page, 'an overview that could not be loaded');
    await page.getByRole('button', { name: t.retry }).click();
    await expect(titleOf(page)).toContainText('63');
    await expect(page.getByRole('heading', { level: 2, name: t.entries })).toBeFocused();
  });
});
