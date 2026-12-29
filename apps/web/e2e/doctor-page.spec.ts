/** The page about a doctor on the practice's public page (08 M01 part 2, BR-24). */
import { messages } from '@medibooker/i18n';
import { DOCTOR, filled, localeOf } from './support/journey';
import { DOCTOR_ID, NURSE_ID } from './support/practices';
import { chooseLanguage, expect, expectAccessibleAtBothWidths, test } from './support/test';

const PAGE = `/en/team/${DOCTOR_ID}`;
const { doctor, hero, nav, team } = messages.en.practicePage;

test.describe('the page about a doctor (08 M01, BR-24)', () => {
  test('opens from the team, says what the doctor wrote, and leads back', async ({ page }) => {
    await page.goto('/en');
    await page.locator('#team').getByRole('link', { name: 'Dr. Lina Mansour' }).click();
    await expect(page).toHaveURL(PAGE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dr. Lina Mansour');
    const main = page.getByRole('main');
    await expect(main.getByText('General practitioner')).toBeVisible();
    await expect(main.getByText('Prevention matters most to me.')).toBeVisible();
    await expect(
      page.getByRole('region', { name: doctor.focusAreas }).getByRole('listitem'),
    ).toHaveText(['Diabetes care', 'Vaccinations']);
    await expect(
      page.getByRole('region', { name: doctor.career }).getByRole('listitem'),
    ).toHaveText(['2019 –Family doctor at Al Noor', 'Medical degree']);
    // The menu of the practice's page stays, and leads to its sections.
    await expect(
      page.getByRole('banner').getByRole('link', { name: nav.services }),
    ).toHaveAttribute('href', '/en#services');
    await main.getByRole('link', { name: team.title }).click();
    await expect(page).toHaveURL(/\/en#team$/);
    await expect(page.locator('#team')).toBeInViewport();
  });

  test('reads in the language of its path, and keeps the doctor when it changes', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await page.goto(`/${locale}/team/${DOCTOR_ID}`);
    const about = messages[locale].practicePage.doctor.about;
    await expect(
      page.getByRole('heading', { name: filled(about, { name: `⁨${DOCTOR}⁩` }) }),
    ).toBeVisible();
    await expectAccessibleAtBothWidths(page, 'the page about a doctor');
    const other = locale === 'ar' ? 'en' : 'ar';
    await chooseLanguage(page, other);
    await expect(page).toHaveURL(`/${other}/team/${DOCTOR_ID}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(DOCTOR);
  });

  test('starts a booking as the practice’s page does: signing in comes first (B07)', async ({
    page,
  }) => {
    await page.goto(PAGE);
    const main = page.getByRole('main');
    await expect(main.getByText(doctor.bookHint)).toBeVisible();
    await main.getByRole('link', { name: hero.bookAppointment }).click();
    await expect(page).toHaveURL(/\/en\/sign-in#next=/);
  });

  test('tells search engines who it is, and to keep no copy', async ({ page, baseURL }) => {
    await page.goto(PAGE);
    await expect(page).toHaveTitle(/Dr\. Lina Mansour.*Al Noor Medical Centre/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      'I listen first, and then explain each step. Prevention matters most to me.',
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noarchive/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${baseURL ?? ''}${PAGE}`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
      'href',
      `${baseURL ?? ''}/ar/team/${DOCTOR_ID}`,
    );
    const jsonLd = await page.locator('script[type="application/ld+json"]').textContent();
    expect(JSON.parse(jsonLd ?? '')).toMatchObject({
      '@type': 'Person',
      name: 'Dr. Lina Mansour',
      jobTitle: 'General practitioner',
      worksFor: { '@type': 'MedicalClinic', name: 'Al Noor Medical Centre' },
    });
  });

  test('is there only for a person who agreed to one', async ({ page, request }) => {
    for (const path of [
      // Listed on the team, without a page of their own.
      `/en/team/${NURSE_ID}`,
      '/en/team/20000000-0000-4000-8000-000000000099',
      '/en/team/lina',
      '/en/team',
      `/en/nobody/team/${DOCTOR_ID}`,
    ]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
    await page.goto(`/en/team/${NURSE_ID}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      messages.en.errorPage.notFoundTitle,
    );
    // Nothing of the person is left on it.
    await expect(page.getByText('Omar')).toHaveCount(0);
  });

  test('leads the practice’s own path to the root of its installation, for good', async ({
    request,
  }) => {
    for (const slug of ['al-noor', 'old-name']) {
      const response = await request.get(`/en/${slug}/team/${DOCTOR_ID}`, { maxRedirects: 0 });
      expect(response.status(), slug).toBe(308);
      expect(response.headers().location, slug).toMatch(new RegExp(`${PAGE}$`));
    }
  });

  test('says so when there is no answer, and is nothing to keep then', async ({ page }) => {
    await page.goto(`/en/broken/team/${DOCTOR_ID}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});
