/**
 * The seed (02 §9, 08 F04): `al-noor` and `lindenhof` with fixed ids, provisioned on the full
 * path, their demo accounts (2026-12-01), their pictures (08 M01 part 3), and practice_template.
 * Deterministic and idempotent: a second run changes no row count. The seed practices' database
 * names are fixed, so only this file provisions them.
 */
import { practiceNames } from '@medibooker/db-migrate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoPasswordOf, SEED_ACCOUNTS } from '../../prisma/seed-accounts.js';
import { SEED_PICTURES } from '../../prisma/seed-pictures.js';
import { seed, SEED_PRACTICES, type SeedOptions } from '../../prisma/seed.js';
import { SystemClock } from '../../src/common/time/system-clock.js';
import { verifyPassword } from '../../src/modules/auth/domain/password.js';
import { filePathOf } from '../../src/modules/pictures/domain/picture.rules.js';
import { ObjectKey } from '../../src/modules/storage/object-key.js';
import { ObjectStorageError } from '../../src/modules/storage/object-storage.js';
import { UnconfiguredObjectStorage } from '../../src/modules/storage/unconfigured-object-storage.js';
import { InMemoryObjectStorage } from '../support/in-memory-object-storage.js';
import { usePracticeDatabases } from '../support/practices.js';
import { rowCounts, withClient, type Row } from './support/sql.js';

describe('the seed (08 F04)', () => {
  const databases = usePracticeDatabases({ practices: 'none' });
  for (const practice of SEED_PRACTICES) databases.dropOnTeardown(practice.id);
  const storage = new InMemoryObjectStorage(new SystemClock());

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function withoutStorage(): SeedOptions {
    return {
      appEnv: 'ci',
      platformUrl: databases.platformOwnerUrl,
      provisionerUrl: databases.provisionerUrl,
      adminUrl: databases.superuserUrl(),
      secretStore: databases.secretStore,
    };
  }

  function options(): SeedOptions {
    return { ...withoutStorage(), storage };
  }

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
    // The global setup built a current practice_template, so the seed leaves it as it is.
    expect(await seed(options())).toEqual({
      provisioned: 2,
      pictures: 12,
      templateRefreshed: false,
    });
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

    expect(await seed(options())).toEqual({
      provisioned: 0,
      pictures: 0,
      templateRefreshed: false,
    });
    expect(await allRowCounts()).toEqual(afterFirstRun);
  });

  it('08 M01 part 3 stores each picture as an upload would be, and one photo waits for its doctor', async () => {
    const photos: Row[] = [];
    for (const { id: practiceId, slug } of SEED_PRACTICES) {
      const { databaseName } = practiceNames(practiceId);
      const rows = await withClient(databases.superuserUrl(databaseName), async (client) => {
        const result = await client.query<{
          id: string;
          kind: string;
          widths: number[];
          doctor: string;
          agreed: boolean;
        }>(
          `SELECT p.id, p.kind, p.widths, s.first_name AS doctor, c.id IS NOT NULL AS agreed
           FROM pictures p
           LEFT JOIN staff_members s ON s.id = p.staff_member_id
           LEFT JOIN staff_consents c ON c.picture_id = p.id AND c.withdrawn_at IS NULL
           WHERE p.stored_at IS NOT NULL AND p.removed_at IS NULL ORDER BY p.id`,
        );
        return result.rows;
      });
      expect(rows.map(({ id }) => id)).toEqual((SEED_PICTURES[slug] ?? []).map(({ id }) => id));
      for (const { id, widths } of rows) {
        for (const width of widths) {
          const file = await storage.head(ObjectKey.of(practiceId, filePathOf(id, width)));
          expect(file?.contentType).toBe('image/webp');
        }
      }
      photos.push(
        ...rows
          .filter(({ kind }) => kind === 'DOCTOR_PHOTO')
          .map(({ doctor, agreed }) => ({ doctor, agreed })),
      );
    }
    expect(photos).toEqual([
      { doctor: 'سارة', agreed: true },
      { doctor: 'عمر', agreed: false },
    ]);
  });

  it('gives a practice of before its pictures, and is complete without a storage', async () => {
    const { databaseName } = practiceNames(SEED_PRACTICES[1].id);
    await withClient(databases.superuserUrl(databaseName), (client) =>
      client.query('DELETE FROM pictures'),
    );
    const nothing = { provisioned: 0, pictures: null, templateRefreshed: false };
    expect(await seed(withoutStorage())).toEqual(nothing);
    const unconfigured = new UnconfiguredObjectStorage(new SystemClock());
    expect(await seed({ ...withoutStorage(), storage: unconfigured })).toEqual(nothing);

    // A storage that is away leaves no row behind, so the next run starts again.
    vi.spyOn(storage, 'put').mockRejectedValueOnce(new ObjectStorageError('UNAVAILABLE'));
    await expect(seed(options())).rejects.toThrow('UNAVAILABLE');
    expect(await seed(options())).toEqual({ ...nothing, pictures: 3 });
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
