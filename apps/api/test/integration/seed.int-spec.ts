/**
 * The seed (02 §9, 08 F04): `al-noor` and `lindenhof` with fixed ids, provisioned on the full
 * path, their demo accounts (2026-12-01), and practice_template. Deterministic and idempotent: a
 * second run changes no row count. The seed practices' database names are fixed, so only this file
 * provisions them.
 */
import { practiceNames } from '@medibooker/db-migrate';
import { describe, expect, it } from 'vitest';
import { demoPasswordOf, SEED_ACCOUNTS } from '../../prisma/seed-accounts.js';
import { seed, SEED_PRACTICES, type SeedOptions } from '../../prisma/seed.js';
import { verifyPassword } from '../../src/modules/auth/domain/password.js';
import { usePracticeDatabases } from '../support/practices.js';
import { rowCounts, withClient, type Row } from './support/sql.js';

describe('the seed (08 F04)', () => {
  const databases = usePracticeDatabases({ practices: 'none' });
  for (const practice of SEED_PRACTICES) databases.dropOnTeardown(practice.id);

  /** Row counts of every table: the file's platform database and both seed practice databases. */
  async function allRowCounts(): Promise<Record<string, Record<string, number>>> {
    const counts: Record<string, Record<string, number>> = {
      platform: await rowCounts(databases.platformOwnerUrl),
    };
    for (const practice of SEED_PRACTICES) {
      const { databaseName } = practiceNames(practice.id);
      counts[practice.slug] = await rowCounts(databases.superuserUrl(databaseName));
    }
    return counts;
  }

  /**
   * What only people fill, at run time: the seed adds no patient and nothing they cause, and no
   * invitation or e-mail of the practice. Its demo accounts are the team's members (2026-12-01).
   */
  const FILLED_AT_RUN_TIME: ReadonlySet<string> = new Set([
    'patients',
    'integration_outbox',
    'audit_events',
    'appointments',
    'idempotency_keys',
    'staff_invitations',
    'notification_outbox',
  ]);

  /** P01: every other practice table has rows, and the registry names and publishes the practice. */
  async function expectPublishedAndFilled(): Promise<void> {
    const listings = await withClient(databases.platformOwnerUrl, async (platform) => {
      const result = await platform.query<Row>(
        `SELECT id, name, published_at IS NOT NULL AS published FROM practices ORDER BY id`,
      );
      return result.rows;
    });
    expect(listings).toEqual(SEED_PRACTICES.map(({ id, name }) => ({ id, name, published: true })));
    for (const practice of SEED_PRACTICES) {
      const { databaseName } = practiceNames(practice.id);
      const counts = await rowCounts(databases.superuserUrl(databaseName));
      expect(
        Object.entries(counts).filter(
          ([table, count]) => count === 0 && !FILLED_AT_RUN_TIME.has(table),
        ),
      ).toEqual([]);
      const settings = await withClient(databases.superuserUrl(databaseName), async (client) => {
        const result = await client.query<Row>(
          `SELECT time_zone AS "timeZone", default_locale AS "defaultLocale",
             supported_locales AS "supportedLocales" FROM practice_settings`,
        );
        return result.rows;
      });
      // The languages each offers: lindenhof German and English since 2026-12-01.
      expect(settings).toEqual([
        {
          timeZone: practice.timeZone,
          defaultLocale: practice.defaultLocale,
          supportedLocales: practice.supportedLocales,
        },
      ]);
    }
  }

  it('08 F04 leaves every row count unchanged when it runs a second time', async () => {
    const options: SeedOptions = {
      appEnv: 'ci',
      platformUrl: databases.platformOwnerUrl,
      provisionerUrl: databases.provisionerUrl,
      adminUrl: databases.superuserUrl(),
      secretStore: databases.secretStore,
    };
    // The global setup built a current practice_template, so the seed leaves it as it is.
    expect(await seed(options)).toEqual({ provisioned: 2, templateRefreshed: false });
    const registered = await withClient(databases.platformOwnerUrl, async (platform) => {
      const result = await platform.query<Row>(
        `SELECT s.slug, s.practice_id AS "practiceId", p.status, p.market
         FROM practice_slugs s JOIN practices p ON p.id = s.practice_id ORDER BY s.slug`,
      );
      return result.rows;
    });
    expect(registered).toEqual(
      SEED_PRACTICES.map(({ id, slug, market }) => ({
        slug,
        practiceId: id,
        status: 'ACTIVE',
        market,
      })),
    );
    await expectPublishedAndFilled();
    const afterFirstRun = await allRowCounts();

    expect(await seed(options)).toEqual({ provisioned: 0, templateRefreshed: false });
    expect(await allRowCounts()).toEqual(afterFirstRun);
  });

  it('adds the demo accounts, confirmed, in their places, with the passwords that derive', async () => {
    for (const practice of SEED_PRACTICES) {
      const accounts = SEED_ACCOUNTS[practice.slug] ?? [];
      expect(accounts.length).toBeGreaterThan(0);
      const users = await withClient(databases.platformOwnerUrl, async (platform) => {
        const result = await platform.query<{
          id: string;
          hash: string;
          confirmed: boolean;
          indexed: boolean;
        }>(
          `SELECT u.id, u.password_hash AS hash, u.email_verified_at IS NOT NULL AS confirmed,
             EXISTS (SELECT 1 FROM practice_access a WHERE a.user_id = u.id
               AND a.practice_id = $2 AND a.capacity = 'STAFF' AND a.active) AS indexed
           FROM users u WHERE u.id = ANY($1::uuid[])`,
          [accounts.map(({ id }) => id), practice.id],
        );
        return result.rows;
      });
      expect(users).toHaveLength(accounts.length);
      const { databaseName } = practiceNames(practice.id);
      const members = await withClient(databases.superuserUrl(databaseName), async (client) => {
        const result = await client.query<Row>(
          `SELECT user_id AS "userId", role, manages_practice AS "managesPractice",
             staff_member_id AS "doctorId", status FROM memberships`,
        );
        return result.rows;
      });
      for (const account of accounts) {
        const user = users.find(({ id }) => id === account.id);
        expect(user).toMatchObject({ confirmed: true, indexed: true });
        // The password is nowhere but in this derivation, and the hash answers it.
        const password = await demoPasswordOf(databases.secretStore, account);
        expect(await verifyPassword(user?.hash ?? '', password)).toBe(true);
        expect(members).toContainEqual({
          userId: account.id,
          role: account.role === 'DOCTOR' ? 'DOCTOR' : 'STAFF',
          managesPractice: account.role === 'MANAGEMENT',
          doctorId: account.staffMemberId ?? null,
          status: 'ACTIVE',
        });
      }
    }
  });
});
