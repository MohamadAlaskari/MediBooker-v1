/**
 * The seed (02 §9, 08 F04): `al-noor` and `lindenhof` with fixed ids, provisioned on the full
 * path, their demo accounts (2026-12-01), their pictures (08 M01 part 3), their patients
 * (2027-01-01), and practice_template. Idempotent: a second run changes no row count. What the seed
 * seals, the API opens. The seed practices' database names are fixed, so only this file provisions
 * them.
 */
import { practiceNames } from '@medibooker/db-migrate';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { demoPasswordOf, SEED_ACCOUNTS } from '../../prisma/seed-accounts.js';
import { SEED_PATIENTS, type SeedPatient } from '../../prisma/seed-patient-data.js';
import { SEED_PICTURES } from '../../prisma/seed-pictures.js';
import { seed, SEED_PRACTICES, type SeedOptions } from '../../prisma/seed.js';
import { secretStoreFor } from '../../src/common/database/secret-store.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import { SystemClock } from '../../src/common/time/system-clock.js';
import { parseEnv } from '../../src/config/env.schema.js';
import { verifyPassword } from '../../src/modules/auth/domain/password.js';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import { filePathOf } from '../../src/modules/pictures/domain/picture.rules.js';
import { ObjectKey } from '../../src/modules/storage/object-key.js';
import { ObjectStorageError } from '../../src/modules/storage/object-storage.js';
import { UnconfiguredObjectStorage } from '../../src/modules/storage/unconfigured-object-storage.js';
import { createTestApp } from '../support/create-test-app.js';
import { InMemoryObjectStorage } from '../support/in-memory-object-storage.js';
import { usePracticeDatabases } from '../support/practices.js';
import { TEST_ENV } from '../support/test-env.js';
import { rowCounts, withClient, type Row } from './support/sql.js';

/** A Sunday at 11:20 in Riyadh, a working day there; in Berlin the practice is closed. */
const NOW = Temporal.Instant.from('2027-01-03T08:20:00Z');

describe('the seed (08 F04)', () => {
  const databases = usePracticeDatabases({ practices: 'none' });
  for (const practice of SEED_PRACTICES) databases.dropOnTeardown(practice.id);
  const storage = new InMemoryObjectStorage(new SystemClock());
  const clock = new FixedClock(NOW);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function withoutStorage(): SeedOptions {
    // The API's own environment: what it reads there, it opens.
    const env = parseEnv({ ...TEST_ENV, ...databases.apiEnv });
    return {
      appEnv: 'ci',
      platformUrl: databases.platformOwnerUrl,
      provisionerUrl: databases.provisionerUrl,
      adminUrl: databases.superuserUrl(),
      secretStore: databases.secretStore,
      keys: {
        store: secretStoreFor(env),
        fieldKeyRefs: env.FIELD_ENCRYPTION_KEY_REFS,
        blindIndexKeyRef: env.BLIND_INDEX_KEY_REF,
      },
      clock,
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

  /** What only people fill, at run time: no invitation, no e-mail and nothing on its way. */
  const FILLED_AT_RUN_TIME: ReadonlySet<string> = new Set([
    'integration_outbox',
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
      patients: 40,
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
      patients: 0,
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
    const nothing = { provisioned: 0, patients: 0, pictures: null, templateRefreshed: false };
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

  describe('the patients of a demo practice (2027-01-01)', () => {
    /** What a copy of a patient's data (Art. 15) says about them, as far as the test looks. */
    interface PatientCopy {
      readonly patient: { readonly id: string; readonly insuranceNumber: string | null };
      readonly appointments: readonly {
        readonly patientNote: string | null;
        readonly cancelReason: string | null;
        readonly limitOverrideReason: string | null;
      }[];
    }
    const API = '/api/v1';
    const [AL_NOOR, LINDENHOF] = SEED_PRACTICES;
    const PRACTICE = `${API}/practices/${AL_NOOR.id}`;
    let app: NestExpressApplication;
    let requests = 0;

    beforeAll(async () => {
      app = await createTestApp({ env: { ...databases.apiEnv, TRUST_PROXY_HOPS: '1' }, clock });
    });
    afterAll(async () => {
      await app.close();
    });

    const ownRows = <T extends Row>(practiceId: string, sql: string): Promise<T[]> =>
      withClient(
        databases.superuserUrl(practiceNames(practiceId).databaseName),
        async (client) => (await client.query<T>(sql)).rows,
      );
    const people = (slug: string): readonly SeedPatient[] => SEED_PATIENTS[slug]?.patients ?? [];
    const tokenOf = (response: request.Response): string =>
      (response.body as { tokens: { accessToken: string } }).tokens.accessToken;
    /** Each from an address of its own, because the routes count by the address and not the person. */
    const send = (method: 'get' | 'post', path: string, token?: string): request.Test => {
      requests += 1;
      const test = request(app.getHttpServer())[method](path);
      test.set('X-Forwarded-For', `10.0.0.${String(requests)}`);
      return token === undefined ? test : test.set('Authorization', `Bearer ${token}`);
    };
    /** With the address and the password that the menu shows. */
    const signIn = async (
      account: { readonly id: string; readonly email: string } | null | undefined,
    ): Promise<string> => {
      if (account === null || account === undefined) throw new Error('nobody to sign in');
      const password = await demoPasswordOf(databases.secretStore, account);
      return tokenOf(
        await send('post', `${API}/auth/login`)
          .send({ email: account.email, password, delivery: 'body' })
          .expect(200),
      );
    };
    const read = async <T>(path: string, token: string): Promise<T> =>
      (await send('get', path, token).expect(200)).body as T;
    const ask = async <T>(path: string, token: string, body: object): Promise<T> =>
      (await send('post', path, token).send(body).expect(200)).body as T;
    /** Practice management with its authenticator app, set up as at a first sign-in. */
    const signInAsManagement = async (): Promise<string> => {
      const token = await signIn(
        SEED_ACCOUNTS[AL_NOOR.slug]?.find(({ role }) => role === 'MANAGEMENT'),
      );
      const { secret } = await ask<{ secret: string }>(`${API}/me/mfa/totp`, token, {});
      return tokenOf(
        await send('post', `${API}/me/mfa/totp/confirm`, token)
          .send({ code: hotp(base32Decode(secret), stepOf(clock.now())) })
          .expect(200),
      );
    };

    it('are 20 in each, most with an account, with visits before today, today and to come', async () => {
      for (const practice of SEED_PRACTICES) {
        const [patients] = await ownRows<{ all: number; own: number; kept: number }>(
          practice.id,
          `SELECT count(*)::int AS all, count(user_id)::int AS own, count(added_by_id)::int AS kept
           FROM patients`,
        );
        expect(patients).toEqual({ all: 20, own: 14, kept: 6 });
        const statuses = await ownRows<{ status: string; ahead: boolean }>(
          practice.id,
          `SELECT DISTINCT a.status, s.starts_at > '${NOW.toString()}' AS ahead
           FROM appointments a JOIN slots s ON s.id = a.slot_id ORDER BY ahead, status`,
        );
        expect(statuses).toEqual(
          expect.arrayContaining([
            { status: 'COMPLETED', ahead: false },
            { status: 'NO_SHOW', ahead: false },
            { status: 'CANCELLED', ahead: false },
            { status: 'BOOKED', ahead: true },
            { status: 'CANCELLED', ahead: true },
          ]),
        );
        expect(statuses).not.toContainEqual({ status: 'BOOKED', ahead: false });
      }
    });

    it('can sign in, without a second factor, and see their visits and details', async () => {
      const [first] = people(AL_NOOR.slug);
      const token = await signIn(first?.account);

      const { items } = await read<{ items: object[] }>(`${API}/me/appointments`, token);
      expect(items.length).toBeGreaterThan(0);
      const past = await read<{ items: object[] }>(`${PRACTICE}/me/appointments?scope=past`, token);
      expect(past.items.length).toBeGreaterThan(0);
      expect(await read(`${API}/me/profile`, token)).toMatchObject({
        firstName: first?.firstName,
        lastName: first?.lastName,
        insuranceNumberEnd: first?.insurance?.number.slice(-4),
      });
    });

    it('hold one who has just joined and has nothing booked yet', async () => {
      const token = await signIn(people(AL_NOOR.slug).find(({ isNew }) => isNew)?.account);
      expect(await read(`${API}/me/appointments`, token)).toMatchObject({ items: [] });
      expect(await read(`${API}/me/practices`, token)).toMatchObject({
        items: [{ slug: AL_NOOR.slug, capacity: 'PATIENT' }],
      });
    });

    it('fill the day, the search and the log of the team, which opens what the seed sealed', async () => {
      const token = await signInAsManagement();
      const day = await read<{ items: { status: string }[] }>(`${PRACTICE}/desk/day`, token);
      expect(day.items.length).toBeGreaterThanOrEqual(6);
      // In the middle of the day: some are over, one nobody came to, the others are to come.
      expect(day.items.map(({ status }) => status)).toEqual(
        expect.arrayContaining(['COMPLETED', 'NO_SHOW', 'BOOKED']),
      );

      // By the blind index: the seed derives it as the API does.
      const insured = people(AL_NOOR.slug).filter(({ insurance }) => insurance !== null);
      for (const { id, insurance } of insured) {
        const found = await ask<{ items: { id: string }[] }>(
          `${PRACTICE}/desk/patients/search`,
          token,
          { query: insurance?.number },
        );
        expect(found.items.map((patient) => patient.id)).toEqual([id]);
      }

      // A copy of their data holds the whole number and every text, each opened with the key of the
      // practice and in its own place.
      const copies: PatientCopy[] = [];
      for (const { id } of people(AL_NOOR.slug)) {
        copies.push(await read<PatientCopy>(`${PRACTICE}/desk/patients/${id}/export`, token));
      }
      expect(
        copies.map(({ patient }) => ({ id: patient.id, number: patient.insuranceNumber })),
      ).toEqual(
        people(AL_NOOR.slug).map(({ id, insurance }) => ({
          id,
          number: insurance?.number ?? null,
        })),
      );
      const texts = copies.flatMap(({ appointments }) => appointments);
      const said = (field: keyof (typeof texts)[number]): readonly string[] => [
        ...new Set(texts.flatMap((visit) => visit[field] ?? [])),
      ];
      const expected = SEED_PATIENTS[AL_NOOR.slug]?.texts;
      expect(said('patientNote').toSorted()).toEqual(expected?.notes.toSorted());
      expect(expected?.cancelReasons).toEqual(expect.arrayContaining([...said('cancelReason')]));
      expect(said('cancelReason').length).toBeGreaterThan(0);
      expect(said('limitOverrideReason')).toEqual([expected?.limitOverrideReason]);

      const summary = await ask<Record<string, unknown>>(
        `${PRACTICE}/audit-events/summary`,
        token,
        {},
      );
      // The three records opened late in the evening.
      expect(summary).toMatchObject({ outsideHours: 3, support: 0 });
      expect(summary.recordsOpened).toMatchObject({ ofPatients: 20 });
    });

    it('come to a practice of before, next to the patients somebody added there', async () => {
      const { databaseName } = practiceNames(LINDENHOF.id);
      await withClient(databases.superuserUrl(databaseName), async (client) => {
        await client.query(`UPDATE slots SET status = 'OPEN', held_by_id = NULL`);
        await client.query('DELETE FROM appointments');
        await client.query('DELETE FROM patients');
        await client.query(
          `INSERT INTO patients (first_name, last_name, date_of_birth, insurance_type)
           VALUES ('Synthetic', 'Person', '1990-01-01', 'SELF_PAY')`,
        );
      });
      expect(await seed(withoutStorage())).toMatchObject({ provisioned: 0, patients: 20 });
      const [patients] = await ownRows<{ all: number }>(
        LINDENHOF.id,
        'SELECT count(*)::int AS all FROM patients',
      );
      expect(patients).toEqual({ all: 21 });
      expect(await seed(withoutStorage())).toMatchObject({ provisioned: 0, patients: 0 });
    });
  });
});
