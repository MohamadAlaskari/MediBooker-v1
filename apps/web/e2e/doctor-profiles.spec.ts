import { isolate, messages } from '@medibooker/i18n';
import type { Locator, Page } from '@playwright/test';
import { PROVIDER_ID } from './support/desk-stub';
import { filled, hook, newAddress, selected, type Locale } from './support/journey';
import { exampleFile } from './support/pictures';
import { onTheDashboard, PRACTICE_MANAGEMENT, PRACTICE_TEAM } from './support/staff';
import { expect, expectAccessibleAtBothWidths, test } from './support/test';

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

/** The profiles as practice management keeps them, and the row of one doctor. */
async function toProfiles(page: Page, locale: Locale): Promise<(name: string) => Locator> {
  const d = messages[locale].dashboard;
  await page.goto(`/${locale}/dashboard/team`);
  await page.getByRole('tab', { name: new RegExp(selected(d.team.filter, 'PROFILES')) }).click();
  const table = page.getByRole('region', { name: d.profiles.table });
  return (name) => table.getByRole('row').filter({ hasText: name });
}

const DOCTOR = { role: 'DOCTOR', provider: PROVIDER_ID };

test.describe('doctor profiles and the public-profile consent (08 M03 part 2b, BR-24)', () => {
  test('lets practice management add, correct and hide a doctor’s profile, never agree for one', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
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
    const locale = await onTheDashboard(page, testInfo, DOCTOR);
    const d = messages[locale].dashboard;
    const p = d.publicProfile;
    await page.getByRole('link', { name: d.shell.profile }).click();
    await expect(page.getByRole('heading', { level: 1, name: p.title })).toBeVisible();
    await expect(page.getByText(selected(p.listingTitle, 'other'))).toBeVisible();
    await expect(page.getByText('Dr. Lina Example')).toBeVisible();
    for (const point of [
      p.consentTitle,
      p.consentFields,
      p.consentCorrections,
      p.consentPage,
      p.consentPageChange,
      p.consentPublic,
      p.consentWithdraw,
      p.consentCopies,
    ]) {
      await expect(page.getByText(point)).toBeVisible();
    }
    await expect(page.getByRole('button', { name: p.withdraw })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'one’s own profile, not agreed');

    await page.getByRole('button', { name: p.agree }).click();
    await expect(page.getByRole('status')).toHaveText(p.agreedNews);
    await expect(page.getByText(selected(p.listingTitle, 'LISTED'))).toBeVisible();
    await expect(page.getByRole('button', { name: p.agree })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: p.consentGivenTitle })).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'one’s own profile, listed');

    await page.getByRole('button', { name: p.withdraw }).click();
    await expect(page.getByRole('status')).toHaveText(p.withdrawnNews);
    await expect(page.getByText(selected(p.listingTitle, 'other'))).toBeVisible();
  });

  test('gives a member who is no doctor no public profile', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_TEAM);
    const d = messages[locale].dashboard;
    await expect(page.getByRole('link', { name: d.shell.profile })).toHaveCount(0);
    await page.goto(`/${locale}/dashboard/profile`);
    await expect(page.getByText(d.publicProfile.noProfile)).toBeVisible();
  });
});

test.describe('the page about a doctor, as the team writes it (08 M01 part 2, BR-24)', () => {
  test('is written by practice management, and waits for the doctor', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { doctorPage: f, profiles } = messages[locale].dashboard;
    const omar = (await toProfiles(page, locale))('Omar Example');
    await expect(omar).toContainText(selected(profiles.ownPageState, 'other'));

    await omar.getByRole('button', { name: profiles.ownPage }).click();
    const form = page.getByRole('dialog', {
      name: filled(f.title, { name: isolate('Dr. Omar Example') }),
    });
    await expect(form).toContainText(f.body);
    await form.getByRole('tab', { name: ownName('en') }).click();
    await form.getByRole('textbox', { name: f.about }).fill('I take my time.');
    await form.getByRole('button', { name: f.addFocusArea }).click();
    const area = form.getByRole('textbox', { name: filled(f.focusArea, { number: '1' }) });
    await expect(area).toBeFocused();
    await area.fill('Diabetes care');
    // A row that stays empty is no mistake: it is left out.
    await form.getByRole('button', { name: f.addFocusArea }).click();
    await form.getByRole('button', { name: f.addStep }).click();
    const step = form.getByRole('textbox', { name: filled(f.step, { number: '1' }) });
    await expect(step).toBeFocused();
    await page.keyboard.type('Residency');
    await form.getByRole('textbox', { name: f.years }).fill('2012 – 2018');
    await expectAccessibleAtBothWidths(page, 'the form of a doctor’s page');

    // What is written once closes by its buttons only, and not by a press beside it.
    await page.mouse.click(5, 5);
    await expect(form).toBeVisible();

    // The default language is still missing: its tab opens, with the first field that needs it.
    await form.getByRole('button', { name: f.save }).click();
    await expect(form.getByRole('tab', { name: ownName('ar') })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(area).toBeFocused();
    await expect(area).toHaveAccessibleDescription(f.needed);
    await area.fill('متابعة السكري');
    await step.fill('الإقامة');
    await form.getByRole('button', { name: f.save }).click();
    await expect(form).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(profiles.ownPageNews, 'name'));
    await expect(omar).toContainText(selected(profiles.ownPageState, 'WAITING'));

    // Everything taken out again: there is no page any more.
    await omar.getByRole('button', { name: profiles.ownPage }).click();
    for (const language of ['ar', 'en']) {
      await form.getByRole('tab', { name: ownName(language) }).click();
      await form.getByRole('textbox', { name: f.about }).fill('');
    }
    await expect(area).toHaveValue('Diabetes care');
    await form.getByRole('button', { name: filled(f.removeFocusArea, { number: '1' }) }).click();
    await expect(form.getByRole('button', { name: f.addFocusArea })).toBeFocused();
    await form.getByRole('button', { name: filled(f.removeStep, { number: '1' }) }).click();
    await form.getByRole('button', { name: f.save }).click();
    await expect(form).toBeHidden();
    await expect(page.getByRole('status')).toContainText(around(profiles.ownPageGoneNews, 'name'));
    await expect(omar).toContainText(selected(profiles.ownPageState, 'other'));
  });

  test('is public only with the words its doctor agreed to', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, DOCTOR);
    const { doctorPage: f, publicProfile: p, shell } = messages[locale].dashboard;
    await page.getByRole('link', { name: shell.profile }).click();
    const card = page.getByRole('region', { name: p.page });
    // Every word the yes is for, in each language, before it is given.
    for (const words of [
      ['أستمع أولًا، ثم أشرح كل خطوة.', 'متابعة السكري', 'دراسة الطب'],
      ['I listen first, and then explain.', 'Diabetes care', 'Medical degree'],
    ]) {
      for (const text of words) await expect(card.getByText(text)).toBeVisible();
    }
    await expect(card.getByRole('heading', { level: 3 })).toHaveText(
      [locale, locale === 'ar' ? 'en' : 'ar'].map(ownName),
    );
    const preview = page.getByRole('region', { name: p.preview });
    await expect(preview.getByText('طب عام')).toBeVisible();
    await expect(preview.getByText('General practice')).toBeVisible();
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));
    await expect(card).toContainText(p.pageLater);

    // To agree to the profile is to agree to the page that stands above it.
    await page.getByRole('button', { name: p.agree }).click();
    await expect(card).toContainText(selected(p.pageState, 'AGREED'));
    await expect(card).not.toContainText(p.pageLater);

    // One's own words are public as soon as they are saved, which the form says before.
    await card.getByRole('button', { name: p.pageEdit }).click();
    const form = page.getByRole('dialog', { name: f.myTitle });
    await expect(form).toContainText(f.myBodyPublic);
    await form.getByRole('textbox', { name: f.about }).fill('Synthetic words about myself.');
    await form.getByRole('button', { name: f.save }).click();
    await expect(form).toBeHidden();
    await expect(page.getByRole('status')).toHaveText(p.pageNews);
    await expect(card).toContainText('Synthetic words about myself.');
    await expect(card).toContainText(selected(p.pageState, 'AGREED'));
    await page.reload();
    await expect(card).toContainText('Synthetic words about myself.');
    await expect(card).toContainText(selected(p.pageState, 'AGREED'));
  });

  test('shows the doctor what somebody else wrote before it is public', async ({
    page,
  }, testInfo) => {
    // A doctor who manages the practice as well has both ways to the same page.
    const locale = await onTheDashboard(page, testInfo, { ...DOCTOR, manages: 'true' });
    const { doctorPage: f, profiles, publicProfile: p } = messages[locale].dashboard;
    await page.goto(`/${locale}/dashboard/profile`);
    const card = page.getByRole('region', { name: p.page });
    await page.getByRole('button', { name: p.agree }).click();
    await expect(card).toContainText(selected(p.pageState, 'AGREED'));

    const lina = (await toProfiles(page, locale))('Lina Example');
    await expect(lina).toContainText(selected(profiles.ownPageState, 'AGREED'));
    await lina.getByRole('button', { name: profiles.ownPage }).click();
    const form = page.getByRole('dialog');
    await form.getByRole('textbox', { name: f.about }).fill('Words somebody else wrote.');
    await form.getByRole('button', { name: f.save }).click();
    await expect(form).toBeHidden();
    await expect(lina).toContainText(selected(profiles.ownPageState, 'WAITING'));

    await page.goto(`/${locale}/dashboard/profile`);
    await expect(card).toContainText('Words somebody else wrote.');
    await expect(card).toContainText(p.pageChanged);
    await expectAccessibleAtBothWidths(page, 'a page that waits for its doctor');

    // To write on such a page is no yes to what somebody else wrote there, and the form says so.
    await card.getByRole('button', { name: p.pageEdit }).click();
    await expect(form).toContainText(f.myBodyWaiting);
    await form.getByRole('button', { name: f.addFocusArea }).click();
    const added = filled(f.focusArea, { number: '2' });
    await form.getByRole('tab', { name: ownName('ar') }).click();
    await form.getByRole('textbox', { name: added }).fill('طب الأسرة');
    await form.getByRole('button', { name: f.save }).click();
    await expect(form).toBeHidden();
    await expect(card).toContainText('طب الأسرة');
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));

    await card.getByRole('button', { name: p.pageAgree }).click();
    await expect(card).toContainText(selected(p.pageState, 'AGREED'));
    await expect(card).not.toContainText(p.pageChanged);
  });

  test('keeps what was written when somebody else saved in the meantime', async ({
    page,
    context,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, DOCTOR);
    const { doctorPage: f, publicProfile: p } = messages[locale].dashboard;
    await page.goto(`/${locale}/dashboard/profile`);
    const card = page.getByRole('region', { name: p.page });
    await card.getByRole('button', { name: p.pageEdit }).click();
    const form = page.getByRole('dialog');
    const about = form.getByRole('textbox', { name: f.about });
    await about.fill('The words of the first tab.');

    const second = await context.newPage();
    await second.goto(`/${locale}/dashboard/profile`);
    await second.getByRole('button', { name: p.pageEdit }).click();
    const other = second.getByRole('dialog');
    await other.getByRole('textbox', { name: f.about }).fill('The words of the second tab.');
    await other.getByRole('button', { name: f.save }).click();
    await expect(other).toBeHidden();
    await second.close();

    await form.getByRole('button', { name: f.save }).click();
    await expect(form.getByRole('alert')).toHaveText(messages[locale].errors.CONFLICT);
    await expect(about).toHaveValue('The words of the first tab.');
    await expectAccessibleAtBothWidths(page, 'a page that was changed elsewhere');
    await form.getByRole('button', { name: f.cancel }).click();
    await expect(card).toContainText('The words of the second tab.');
  });
});

/** Chooses a file as a person does: the button opens the choice, and keeps the focus. */
async function choose(page: Page, button: Locator, file: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await button.click();
  await (await chooser).setFiles(file);
}

async function expectLoaded(image: Locator): Promise<void> {
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
}

test.describe('the photo of a doctor (08 M01 part 3, BR-24)', () => {
  test('is added by practice management, and waits for the doctor', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { doctorPhoto: photo, profiles } = messages[locale].dashboard;
    const name = isolate('Dr. Lina Example');
    const lina = (await toProfiles(page, locale))('Lina Example');
    await expect(lina).toContainText(selected(profiles.photoState, 'other'));
    const open = lina.getByRole('button', { name: filled(photo.title, { name }) });
    await open.click();
    const dialog = page.getByRole('dialog', { name: filled(photo.title, { name }) });
    await expect(dialog).toContainText(photo.body);
    await expect(dialog.getByRole('button', { name: photo.remove })).toHaveCount(0);

    await choose(page, dialog.getByRole('button', { name: photo.choose }), exampleFile('doctor-1'));
    await expectLoaded(dialog.locator('img'));
    await expect(dialog.getByText(selected(photo.state, 'WAITING'))).toBeVisible();
    await expect(dialog.getByRole('status')).toHaveText(filled(photo.savedNews, { name }));
    // The same button, for another one now.
    await expect(dialog.getByRole('button', { name: photo.chooseOther })).toBeFocused();
    await expectAccessibleAtBothWidths(page, 'the photo of a doctor that waits');
    // Two buttons close it: the one in its corner, and the one below.
    await dialog.getByRole('button', { name: photo.close }).last().click();
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
    await expect(lina).toContainText(selected(profiles.photoState, 'WAITING'));
    await expectLoaded(lina.locator('img'));

    await open.click();
    await dialog.getByRole('button', { name: photo.remove }).click();
    const question = page.getByRole('dialog', { name: filled(photo.removeTitle, { name }) });
    await expect(question).toContainText(photo.removeBody);
    await expectAccessibleAtBothWidths(page, 'the question before a photo is removed');
    await question.getByRole('button', { name: photo.removeKeep }).click();
    await expect(dialog.getByRole('button', { name: photo.remove })).toBeFocused();
    await dialog.getByRole('button', { name: photo.remove }).click();
    await question.getByRole('button', { name: photo.remove }).click();
    await expect(question).toBeHidden();
    await expect(dialog.getByRole('status')).toHaveText(filled(photo.removedNews, { name }));
    await expect(dialog.locator('img')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: photo.choose })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(lina).toContainText(selected(profiles.photoState, 'other'));
  });

  test('needs an account that can agree to it', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, PRACTICE_MANAGEMENT);
    const { doctorPhoto: photo } = messages[locale].dashboard;
    const title = filled(photo.title, { name: isolate('Dr. Omar Example') });
    const omar = (await toProfiles(page, locale))('Omar Example');
    await omar.getByRole('button', { name: title }).click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toContainText(photo.noAccountTitle);
    await expect(dialog).toContainText(photo.noAccountBody);
    await expect(dialog.getByRole('button', { name: photo.choose })).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'a doctor without an account');
  });

  test('is public only after its doctor agreed to this one, and gone when they withdraw', async ({
    page,
  }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, DOCTOR);
    const { myPhoto: photo, publicProfile: p } = messages[locale].dashboard;
    await page.goto(`/${locale}/dashboard/profile`);
    const card = page.getByRole('region', { name: photo.title });
    const preview = page.getByRole('region', { name: p.preview });
    await expect(card).toContainText(photo.none);
    await expect(card).not.toContainText(photo.consentTitle);

    await choose(page, card.getByRole('button', { name: photo.choose }), exampleFile('doctor-1'));
    await expectLoaded(card.locator('img'));
    await expect(page.getByRole('status')).toHaveText(photo.savedNews);
    await expect(page.getByRole('status')).toBeFocused();
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));
    await expect(card).toContainText(photo.willBeSeen);
    await expect(card).toContainText(photo.waiting);
    // What the yes means stands beside the photo it is for, before it is given.
    for (const point of [
      photo.consentTitle,
      photo.consentWhere,
      photo.consentPublic,
      photo.consentThisOne,
      photo.consentWithdraw,
      photo.consentCopies,
      photo.consentWithout,
      photo.later,
    ]) {
      await expect(card.getByText(point)).toBeVisible();
    }
    await expect(preview.locator('img')).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'one’s own photo, not agreed');

    // The yes to the profile is none to the photo, nor the other way round.
    await page.getByRole('button', { name: p.agree, exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(p.agreedNews);
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));
    await expect(card).not.toContainText(photo.later);
    await expect(preview.locator('img')).toHaveCount(0);
    await card.getByRole('button', { name: photo.agree }).click();
    await expect(card).toContainText(selected(p.pageState, 'AGREED'));
    await expect(card).toContainText(photo.seen);
    await expectLoaded(preview.locator('img'));
    await expectAccessibleAtBothWidths(page, 'one’s own photo, agreed');

    // Another photo needs a yes of its own.
    await choose(
      page,
      card.getByRole('button', { name: photo.chooseOther }),
      exampleFile('doctor-2'),
    );
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));
    await expect(preview.locator('img')).toHaveCount(0);
    await card.getByRole('button', { name: photo.agree }).click();
    await expectLoaded(preview.locator('img'));

    // Taking it back takes one press, as giving it did, and the photo goes with it.
    await card.getByRole('button', { name: photo.withdraw }).click();
    await expect(page.getByRole('status')).toHaveText(photo.removedNews);
    await expect(page.getByRole('status')).toBeFocused();
    await expect(page.getByRole('main').locator('img')).toHaveCount(0);
    await expect(card).toContainText(photo.none);
    // The profile stays on the page, with the initials.
    await expect(page.getByText(selected(p.listingTitle, 'LISTED'))).toBeVisible();
    await page.reload();
    await expect(card).toContainText(photo.none);
  });

  test('is agreed to only as the doctor saw it', async ({ page, context }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, DOCTOR);
    const { myPhoto: photo, publicProfile: p } = messages[locale].dashboard;
    await page.goto(`/${locale}/dashboard/profile`);
    const card = page.getByRole('region', { name: photo.title });
    await choose(page, card.getByRole('button', { name: photo.choose }), exampleFile('doctor-1'));
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));

    const second = await context.newPage();
    await second.goto(`/${locale}/dashboard/profile`);
    const other = second.getByRole('region', { name: photo.title });
    await choose(
      second,
      other.getByRole('button', { name: photo.chooseOther }),
      exampleFile('doctor-2'),
    );
    await expect(second.getByRole('status')).toHaveText(photo.savedNews);
    await second.close();

    // The first page still shows the photo that is gone: its yes counts for nothing.
    await card.getByRole('button', { name: photo.agree }).click();
    await expect(card.getByRole('alert')).toHaveText(messages[locale].errors.CONFLICT);
    await expect(card).toContainText(selected(p.pageState, 'WAITING'));
    await expectAccessibleAtBothWidths(page, 'a photo that was replaced elsewhere');
  });

  test('says who can help while there is nowhere to keep it', async ({ page }, testInfo) => {
    const locale = await onTheDashboard(page, testInfo, { ...DOCTOR, manages: 'true' });
    await hook('storage', { email: newAddress(testInfo), configured: 'false' });
    const { doctorPhoto, myPhoto, upload } = messages[locale].dashboard;
    await page.goto(`/${locale}/dashboard/profile`);
    const card = page.getByRole('region', { name: myPhoto.title });
    await expect(card).toContainText(upload.noStorageTitle);
    await expect(card.getByRole('button')).toHaveCount(0);
    await expectAccessibleAtBothWidths(page, 'one’s own photo without a file storage');

    const lina = (await toProfiles(page, locale))('Lina Example');
    const title = filled(doctorPhoto.title, { name: isolate('Dr. Lina Example') });
    await lina.getByRole('button', { name: title }).click();
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog).toContainText(upload.noStorageTitle);
    await expect(dialog.getByRole('button', { name: doctorPhoto.choose })).toHaveCount(0);
  });
});
