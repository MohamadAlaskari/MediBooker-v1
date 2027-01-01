/**
 * The practice's audit log against real databases (M03 part 3, W18, D18): practice management reads
 * it, narrowed by days, person, patient and group, newest first and page by page, and exports it for
 * the data protection officer; reading and exporting are audited too. Synthetic accounts only.
 */
import { PRIVACY_NOTICE_VERSION } from '@medibooker/i18n';
import type { ProvisionedPractice } from '@medibooker/db-migrate/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PlatformPrismaService } from '../../src/common/database/platform-prisma.service.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import { StaffRoles } from '../../src/modules/staff/staff-roles.js';
import { createTestApp } from '../support/create-test-app.js';
import { usePracticeDatabases } from '../support/practices.js';
import { withClient } from './support/sql.js';

const API = '/api/v1';
const NOW = Temporal.Instant.from('2026-12-01T09:00:00Z');
const PASSWORD = 'synthetic correct horse battery';
const SLUG = 'audit-practice';

interface Person {
  readonly userId: string;
  readonly email: string;
  readonly token: string;
}

interface Event {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  readonly category: string | null;
  readonly actor: {
    kind: string;
    membershipId: string | null;
    name: string | null;
    email: string | null;
  };
  readonly subject: {
    kind: string;
    id: string | null;
    name: string | null;
    patientId: string | null;
  };
}

interface Page {
  readonly items: Event[];
  readonly nextCursor: string | null;
  readonly from: string;
  readonly to: string;
}

describe('the audit log on real databases (M03 part 3, W18)', () => {
  const databases = usePracticeDatabases({ practices: 'none' });
  const clock = new FixedClock(NOW);
  let app: NestExpressApplication;
  let practice: ProvisionedPractice;
  let people = 0;
  let clients = 0;
  let client = '';

  const server = (): ReturnType<NestExpressApplication['getHttpServer']> => app.getHttpServer();
  const platform = (): PlatformPrismaService => app.get(PlatformPrismaService);
  const inPractice = async <T>(sql: string, values: unknown[] = []): Promise<T[]> => {
    const owner = await practice.connectAsOwner();
    try {
      return (await owner.query(sql, values)).rows as T[];
    } finally {
      await owner.end();
    }
  };
  const as = (test: request.Test, token: string): request.Test =>
    test.set('X-Forwarded-For', client).set('Authorization', `Bearer ${token}`);
  const codeOf = (body: unknown): string | undefined => (body as { code?: string }).code;
  const tokenOf = (response: request.Response): string =>
    (response.body as { tokens: { accessToken: string } }).tokens.accessToken;

  /** A confirmed account with its place in the team; with `app`, its authenticator app set up. */
  const member = async ({
    manages = false,
    app: withApp = true,
  }: { readonly manages?: boolean; readonly app?: boolean } = {}): Promise<Person> => {
    people += 1;
    const email = `audit-${String(people)}@example.test`;
    await request(server())
      .post(`${API}/auth/register`)
      .set('X-Forwarded-For', client)
      .send({
        email,
        password: PASSWORD,
        locale: 'en',
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      })
      .expect(202);
    const { id: userId } = await platform().user.update({
      where: { email },
      data: { emailVerifiedAt: new Date(NOW.epochMilliseconds) },
      select: { id: true },
    });
    await app.get(StaffRoles).setRole(email, 'STAFF', 'local:test', { managesPractice: manages });
    const signedIn = await request(server())
      .post(`${API}/auth/login`)
      .set('X-Forwarded-For', client)
      .send({ email, password: PASSWORD, delivery: 'body' })
      .expect(200);
    const password = tokenOf(signedIn);
    if (!withApp) return { userId, email, token: password };
    const start = await as(request(server()).post(`${API}/me/mfa/totp`), password).expect(200);
    const { secret } = start.body as { secret: string };
    const confirmed = await as(request(server()).post(`${API}/me/mfa/totp/confirm`), password)
      .send({ code: hotp(base32Decode(secret), stepOf(clock.now())) })
      .expect(200);
    return { userId, email, token: tokenOf(confirmed) };
  };

  const log = (path: 'search' | 'export'): string =>
    `${API}/practices/${practice.practiceId}/audit-events/${path}`;
  const search = async (who: Person, body: object = {}): Promise<Page> =>
    (
      await as(request(server()).post(log('search')), who.token)
        .send(body)
        .expect(200)
    ).body as Page;
  const membershipOf = async (who: Person): Promise<string> => {
    const [row] = await inPractice<{ id: string }>(
      'SELECT id FROM memberships WHERE user_id = $1',
      [who.userId],
    );
    return row?.id ?? '';
  };
  /** A synthetic patient of the practice, kept without an account. */
  const patient = async (lastName: string): Promise<string> => {
    const [row] = await inPractice<{ id: string }>(
      `INSERT INTO patients (first_name, last_name, date_of_birth, insurance_type)
       VALUES ('Synthetic', $1, '1990-01-01', 'PUBLIC') RETURNING id`,
      [lastName],
    );
    return row?.id ?? '';
  };
  /** A row as the API writes them, at a time before now. */
  const written = async (
    who: Person,
    action: string,
    subjectId: string | null,
    minutesAgo: number,
  ) => {
    await inPractice(
      'INSERT INTO audit_events (at, actor, action, subject_id) VALUES ($1, $2, $3, $4)',
      [
        new Date(NOW.subtract({ minutes: minutesAgo }).epochMilliseconds),
        `user:${who.userId}`,
        action,
        subjectId,
      ],
    );
  };
  const reads = async (who: Person, subjectId: string | null): Promise<number> => {
    const [row] = await inPractice<{ count: string }>(
      `SELECT count(*) FROM audit_events
       WHERE actor = $1 AND action = 'audit.read' AND subject_id IS NOT DISTINCT FROM $2`,
      [`user:${who.userId}`, subjectId],
    );
    return Number(row?.count ?? 0);
  };

  beforeAll(async () => {
    practice = await databases.provision({ market: 'SA', timeZone: 'Asia/Riyadh' });
    // The installation's practice (ADR 0016), where the operator's command places the team.
    await withClient(databases.platformOwnerUrl, async (owner) => {
      await owner.query('INSERT INTO practice_slugs (slug, practice_id) VALUES ($1, $2)', [
        SLUG,
        practice.practiceId,
      ]);
    });
    app = await createTestApp({
      env: { ...databases.apiEnv, TRUST_PROXY_HOPS: '1', PRACTICE_SLUG: SLUG },
      clock,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    clients += 1;
    client = `203.0.113.${String(clients)}`;
    clock.set(NOW);
  });

  it('has its indexes for the newest first and for one person', async () => {
    const indexes = await inPractice<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE tablename = 'audit_events' ORDER BY indexname",
    );
    expect(indexes.map(({ indexname }) => indexname)).toEqual(
      expect.arrayContaining(['audit_events_actor_at_idx', 'audit_events_at_id_idx']),
    );
  });

  it('is for practice management only, with both factors', async () => {
    const passwordOnly = await member({ manages: true, app: false });
    const response = await as(request(server()).post(log('search')), passwordOnly.token).send({});
    expect(codeOf(response.body)).toBe('MFA_REQUIRED');
    const team = await member();
    await as(request(server()).post(log('search')), team.token)
      .send({})
      .expect(403);
    await as(request(server()).post(log('export')), team.token)
      .send({})
      .expect(403);
  });

  it('names who did what to which patient, newest first, and audits its own reading once', async () => {
    const management = await member({ manages: true });
    const reception = await member();
    const sami = await patient('Readings');
    await written(reception, 'patient.read', sami, 30);
    await written(reception, 'patient.update_by_practice', sami, 20);
    const page = await search(management, { patientId: sami });
    expect(page.items.map(({ action }) => action)).toEqual([
      'patient.update_by_practice',
      'patient.read',
    ]);
    expect(page.items[0]).toMatchObject({
      category: 'PATIENT',
      actor: {
        kind: 'MEMBER',
        membershipId: await membershipOf(reception),
        email: reception.email,
        role: 'STAFF',
        managesPractice: false,
      },
      subject: { kind: 'PATIENT', id: sami, name: 'Synthetic Readings', patientId: sami },
    });
    // The page counts its days from the practice's today and writes the times on its clock.
    expect(page).toMatchObject({
      from: '2026-11-25',
      to: '2026-12-01',
      today: '2026-12-01',
      timeZone: 'Asia/Riyadh',
    });
    expect(await reads(management, sami)).toBe(1);
    // Paged through and narrowed again within minutes, it is one read; later, another.
    await search(management, { patientId: sami, limit: 1 });
    expect(await reads(management, sami)).toBe(1);
    clock.advance({ minutes: 11 });
    const again = await search(management, { patientId: sami });
    expect(await reads(management, sami)).toBe(2);
    // The read before is in the log now, under the same patient.
    expect(again.items[0]).toMatchObject({ action: 'audit.read', category: 'AUDIT' });
  });

  it('narrows to a person and a group, and pages with a cursor', async () => {
    const management = await member({ manages: true });
    const reception = await member();
    const someone = await patient('Paging');
    await written(reception, 'patient.read', someone, 3);
    await written(reception, 'slot.block', null, 2);
    await written(management, 'service.update', null, 1);
    const receptionId = await membershipOf(reception);
    const mine = await search(management, { personId: receptionId });
    expect(mine.items.every(({ actor }) => actor.membershipId === receptionId)).toBe(true);
    expect(mine.items.map(({ action }) => action)).toEqual(
      expect.arrayContaining(['patient.read', 'slot.block']),
    );
    const schedule = await search(management, { personId: receptionId, category: 'SCHEDULE' });
    expect(schedule.items.map(({ action }) => action)).toEqual(['slot.block']);
    const first = await search(management, { personId: receptionId, limit: 1 });
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await search(management, {
      personId: receptionId,
      limit: 1,
      cursor: first.nextCursor,
    });
    const [newer] = first.items;
    const [older] = second.items;
    expect(older?.id).not.toBe(newer?.id);
    expect(Date.parse(older?.at ?? '')).toBeLessThanOrEqual(Date.parse(newer?.at ?? ''));
    // A membership that is none answers an empty log.
    expect(
      (await search(management, { personId: '10000000-0000-4000-8000-0000000000ff' })).items,
    ).toEqual([]);
  });

  it('exports for the data protection officer, the team by name and patients by id, audited', async () => {
    const management = await member({ manages: true });
    const reception = await member();
    const huda = await patient('Exported');
    await written(reception, 'patient.read', huda, 5);
    const response = await as(request(server()).post(log('export')), management.token)
      .send({ patientId: huda })
      .expect(200);
    const file = response.body as { items: Record<string, unknown>[]; timeZone: string };
    expect(file.timeZone).toBe('Asia/Riyadh');
    expect(file.items).toContainEqual(
      expect.objectContaining({
        action: 'patient.read',
        actorKind: 'MEMBER',
        actorMembershipId: await membershipOf(reception),
        subjectKind: 'PATIENT',
        subjectId: huda,
        patientId: huda,
      }),
    );
    expect(JSON.stringify(file)).not.toContain('Exported');
    const [exports] = await inPractice<{ count: string }>(
      "SELECT count(*) FROM audit_events WHERE action = 'audit.export' AND subject_id = $1",
      [huda],
    );
    expect(Number(exports?.count)).toBe(1);
  });

  it('refuses a span of more than a year and a cursor it did not write', async () => {
    const management = await member({ manages: true });
    const refusals = [
      await as(request(server()).post(log('search')), management.token).send({
        from: '2025-11-01',
        to: '2026-12-01',
      }),
      // "not a position", encoded as a cursor is.
      await as(request(server()).post(log('search')), management.token).send({
        cursor: 'bm90IGEgcG9zaXRpb24',
      }),
      await as(request(server()).post(log('export')), management.token).send({
        category: 'NOT_A_GROUP',
      }),
    ];
    expect(
      refusals.map(({ status, body }) => [
        status,
        codeOf(body),
        (body as { errors?: { field: string }[] }).errors?.[0]?.field,
      ]),
    ).toEqual([
      [400, 'VALIDATION_FAILED', 'to'],
      [400, 'VALIDATION_FAILED', 'cursor'],
      [400, 'VALIDATION_FAILED', 'category'],
    ]);
  });
});
