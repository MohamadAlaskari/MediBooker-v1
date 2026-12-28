import { defineConfig, devices } from '@playwright/test';
import {
  API_STUB_PORT,
  GERMAN_API_STUB_PORT,
  GERMAN_WEB_PORT,
  WEB_PORT,
} from './e2e/support/ports.ts';

const isCi = process.env.CI !== undefined && process.env.CI !== '';

/** An installation of one practice, as in production (ADR 0016), on the production build. */
function installation(slug: string, port: number, apiPort: number) {
  const site = `http://localhost:${String(port)}`;
  return {
    command: `pnpm exec next start --port ${String(port)}`,
    url: `${site}/healthz`,
    reuseExistingServer: !isCi,
    env: {
      API_INTERNAL_URL: `http://127.0.0.1:${String(apiPort)}`,
      PUBLIC_SITE_URL: site,
      APP_ENV: 'ci',
      PRACTICE_SLUG: slug,
    },
  };
}

/**
 * End-to-end tests against the production build (03 §14), one project per reading direction, each
 * with the language and time zone of a real user. Run `pnpm build` first.
 */
export default defineConfig({
  testDir: 'e2e',
  // A person's way through several pages, with axe at each state of it at two widths.
  timeout: 60_000,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  failOnFlakyTests: isCi,
  updateSnapshots: isCi ? 'none' : 'missing',
  reporter: [
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'reports/e2e-junit.xml' }],
  ],
  use: { baseURL: `http://localhost:${String(WEB_PORT)}`, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'ar-rtl',
      use: { ...devices['Desktop Chrome'], locale: 'ar-SA', timezoneId: 'Asia/Riyadh' },
    },
    {
      name: 'en-ltr',
      use: { ...devices['Desktop Chrome'], locale: 'en-GB', timezoneId: 'Europe/Berlin' },
    },
  ],
  // A stub stands in for the API, so every case exists on demand, and e2e/support/contract.ts holds
  // what crosses the proxy against the OpenAPI document. The CI job images checks the real way only
  // for reads of a practice (its page, its free times, the sitemap) and for the e-mail of a sign-up:
  // no test yet signs in, books, moves or cancels against the real API.
  webServer: [
    {
      command: 'node e2e/support/api-stub.ts',
      url: `http://127.0.0.1:${String(API_STUB_PORT)}/health`,
      reuseExistingServer: !isCi,
    },
    // The stub's other practices stay at their own paths there, for the cases they stand for.
    installation('al-noor', WEB_PORT, API_STUB_PORT),
    // One practice in Germany, for what a practice's own languages change (smoke.spec.ts).
    installation('an-der-weser', GERMAN_WEB_PORT, GERMAN_API_STUB_PORT),
  ],
});
