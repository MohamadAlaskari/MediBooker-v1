/**
 * The practice's audit log against real databases (M03 part 3, W18, D18): practice management reads
 * it, narrowed by days, person, patient and group, newest first and page by page, and exports it for
 * the data protection officer; reading and exporting are audited too. Synthetic accounts only.
 */
import { PRIVACY_NOTICE_VERSION } from '@medibooker/i18n';
import type { ProvisionedPractice } from '@medibooker/db-migrate/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ClsServiceManager } from 'nestjs-cls';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '../../src/common/context/request-context.js';
import { PlatformPrismaService } from '../../src/common/database/platform-prisma.service.js';
import type { PracticeAudit } from '../../src/common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../src/common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import type { Env } from '../../src/config/env.schema.js';
import { Prisma } from '../../src/generated/practice/client.js';
import type { AuditSummaryFilterDto } from '../../src/modules/audit-log/audit-log.dto.js';
import { AuditLogFilters } from '../../src/modules/audit-log/audit-log.filters.js';
import { AuditLogLimit } from '../../src/modules/audit-log/audit-log.limit.js';
import { AuditSummary } from '../../src/modules/audit-log/audit-summary.service.js';
import {
  EXPORT_ACTIONS,
  LIST_ACTIONS,
} from '../../src/modules/audit-log/domain/audit-log.rules.js';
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

interface Summary {
  readonly from: string;
  readonly to: string;
  readonly today: string;
  readonly total: number;
  readonly unit: string;
  readonly overTime: readonly { from: string; to: string; count: number }[];
  readonly byHour: readonly number[];
  readonly groups: readonly { category: string | null; count: number }[];
  readonly recordsOpened: { patients: number; times: number; ofPatients: number };
  readonly exports: number;
  readonly outsideHours: number | null;
  readonly outsideHoursInLists: number | null;
  readonly support: number;
  readonly openHours: readonly { opensAt: string; closesAt: string }[];
  readonly hoursChangedAt: string | null;
  readonly timeZone: string;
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

  const log = (path: 'search' | 'export' | 'summary'): string =>
    `${API}/practices/${practice.practiceId}/audit-events/${path}`;
  const search = async (who: Person, body: object = {}): Promise<Page> =>
    (
      await as(request(server()).post(log('search')), who.token)
        .send(body)
        .expect(200)
    ).body as Page;
  const summarize = async (who: Person, body: object = {}): Promise<Summary> =>
    (
      await as(request(server()).post(log('summary')), who.token)
        .send(body)
        .expect(200)
    ).body as Summary;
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
  /** One of that patient's appointments, with a doctor and a service of its own. */
  const appointmentOf = async (patientId: string): Promise<string> => {
    const one = async (sql: string, values: unknown[] = []): Promise<string> =>
      (await inPractice<{ id: string }>(sql, values))[0]?.id ?? '';
    const doctor = await one(
      `INSERT INTO staff_members (first_name, last_name, is_provider)
       VALUES ('Synthetic', 'Doctor', true) RETURNING id`,
    );
    const service = await one(
      `INSERT INTO services (name, duration_minutes) VALUES ('{"en":"Check-up"}', 30) RETURNING id`,
    );
    const slot = await one(
      `INSERT INTO slots (provider_id, starts_at, ends_at, status)
       VALUES ($1, '2026-09-10T09:00:00Z', '2026-09-10T09:30:00Z', 'BOOKED') RETURNING id`,
      [doctor],
    );
    return one(
      `INSERT INTO appointments (patient_id, slot_id, service_id, booked_by_id, booked_at, status)
       VALUES ($1, $2, $3, $1, '2026-09-01T09:00:00Z', 'BOOKED') RETURNING id`,
      [patientId, slot, service],
    );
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
      expect.arrayContaining([
        'audit_events_actor_at_idx',
        'audit_events_at_id_idx',
        'audit_events_without_lists_idx',
      ]),
    );
  });

  it('is for practice management only, with both factors', async () => {
    const passwordOnly = await member({ manages: true, app: false });
    const team = await member();
    for (const path of ['search', 'export', 'summary'] as const) {
      const ask = (token?: string): request.Test => {
        const test = request(server()).post(log(path)).set('X-Forwarded-For', client);
        return (token === undefined ? test : as(test, token)).send({});
      };
      const answers = [await ask(), await ask(passwordOnly.token), await ask(team.token)];
      expect([path, ...answers.map(({ status, body }) => [status, codeOf(body)])]).toEqual([
        path,
        [401, 'UNAUTHENTICATED'],
        [403, 'MFA_REQUIRED'],
        [403, 'FORBIDDEN'],
      ]);
    }
  });

  it('names who did what to which patient, newest first, and audits its own reading once', async () => {
    const management = await member({ manages: true });
    const reception = await member();
    const sami = await patient('Readings');
    await written(reception, 'patient.read', sami, 30);
    await written(reception, 'patient.update_by_practice', sami, 20);
    const page = await search(management, { patientId: sami });
    // This look at the log is the newest row in it.
    expect(page.items.map(({ action }) => action)).toEqual([
      'audit.read',
      'patient.update_by_practice',
      'patient.read',
    ]);
    expect(page.items[0]).toMatchObject({
      category: 'AUDIT',
      actor: { membershipId: await membershipOf(management) },
      subject: { kind: 'PATIENT', id: sami, name: 'Synthetic Readings', patientId: sami },
    });
    expect(page.items[1]).toMatchObject({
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
    expect(again.items.slice(0, 2).map(({ action }) => action)).toEqual([
      'audit.read',
      'audit.read',
    ]);
  });

  it('says nothing about a patient when the whole log was read or exported', async () => {
    const management = await member({ manages: true });
    const own = { personId: await membershipOf(management) };
    await search(management, {});
    await as(request(server()).post(log('export')), management.token)
      .send({})
      .expect(200);
    const nobody = { kind: 'OTHER', id: null, name: null, patientId: null, startsAt: null };
    expect(
      (await search(management, own)).items.map(({ action, subject }) => ({ action, subject })),
    ).toEqual(
      expect.arrayContaining([
        { action: 'audit.export', subject: nobody },
        { action: 'audit.read', subject: nobody },
      ]),
    );
    const file = await as(request(server()).post(log('export')), management.token)
      .send(own)
      .expect(200);
    expect((file.body as { items: unknown[] }).items).toContainEqual(
      expect.objectContaining({ action: 'audit.read', subjectKind: 'OTHER', subjectId: null }),
    );
  });

  it('writes whose log was looked at, when it is narrowed to one member (M03 part 3b, F10)', async () => {
    const management = await member({ manages: true });
    const reception = await member();
    const receptionId = await membershipOf(reception);
    await search(management, { personId: receptionId });
    await search(management, { personId: receptionId, limit: 1 });
    await as(request(server()).post(log('export')), management.token)
      .send({ personId: receptionId })
      .expect(200);
    const mine = await search(management, {
      personId: await membershipOf(management),
      category: 'AUDIT',
    });
    const about = mine.items.filter(({ subject }) => subject.id === receptionId);
    expect(about.map(({ action }) => action).sort()).toEqual([
      'audit.export_member',
      'audit.read_member',
    ]);
    expect(about[0]?.subject).toMatchObject({ kind: 'MEMBERSHIP', name: reception.email });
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

  describe('in figures (M03 part 3c)', () => {
    let management: Person;
    let reception: Person;
    let sami: string;
    let huda: string;

    /** A row at a time of Riyadh's clock. */
    const at = async (
      local: string,
      who: Person | 'patient',
      action: string,
      subjectId: string | null = null,
      support = false,
    ): Promise<void> => {
      await inPractice(
        'INSERT INTO audit_events (at, actor, action, subject_id, support) VALUES ($1, $2, $3, $4, $5)',
        [
          `${local}+03:00`,
          `user:${who === 'patient' ? '00000000-0000-4000-8000-00000000abcd' : who.userId}`,
          action,
          subjectId,
          support,
        ],
      );
    };

    // Two weeks in September that nothing else in this file writes to. The 7th is a Monday.
    const WEEKS = { from: '2026-09-06', to: '2026-09-19' };

    beforeAll(async () => {
      clients += 1;
      client = `203.0.113.${String(clients)}`;
      clock.set(NOW);
      management = await member({ manages: true });
      reception = await member();
      sami = await patient('Counted');
      huda = await patient('Counted too');
      await at('2026-09-07T09:15:00', reception, 'patient.read', sami);
      await at('2026-09-07T09:20:00', reception, 'patient.read', sami);
      await at('2026-09-07T10:05:00', reception, 'patient.read', huda);
      await at('2026-09-07T10:05:00', reception, 'appointment.check_in');
      await at('2026-09-08T12:30:00', management, 'patient.export', sami);
      await at('2026-09-08T12:30:00', management, 'appointment.export');
      await at('2026-09-08T12:31:00', management, 'audit.export');
      await at('2026-09-08T12:31:00', management, 'audit.export_member');
      // 23:30 on Monday in UTC is Tuesday in Riyadh.
      await at('2026-09-15T02:30:00', reception, 'patient.read', huda, true);
      // An appointment opened says as much about its patient as their record.
      for (const who of [sami, await patient('Counted by an appointment')]) {
        const opened = await appointmentOf(who);
        await at('2026-09-10T11:15:00', reception, 'appointment.read', opened);
      }
      // What lists showed: by far the most rows. At night, or to support, they are worth a look.
      const names = async (local: string, count: number, support = false): Promise<void> => {
        for (const action of LIST_ACTIONS) {
          for (let n = 0; n < count; n += 1) await at(local, reception, action, sami, support);
        }
      };
      await names('2026-09-09T11:00:00', 20);
      await names('2026-09-13T23:10:00', 3);
      await names('2026-09-15T02:35:00', 1, true);
      await names('2026-09-17T11:00:00', 2, true);
      // Later than these weeks, the opening hours they are measured by changed.
      await at('2026-10-12T08:00:00', management, 'opening_hours.replace');
      // A patient books whenever they like.
      await at('2026-09-11T23:45:00', 'patient', 'appointment.book');
    });

    it('counts what happened, by day, hour and group, without what lists showed', async () => {
      const summary = await summarize(management, WEEKS);
      expect(summary).toMatchObject({
        ...WEEKS,
        today: '2026-12-01',
        total: 12,
        unit: 'DAY',
        timeZone: 'Asia/Riyadh',
        // Sami counts once, by the record and by the appointment.
        recordsOpened: { patients: 3, times: 6 },
        exports: 2,
        support: 7,
      });
      expect(summary.overTime).toHaveLength(14);
      expect(summary.overTime.filter(({ count }) => count > 0)).toEqual([
        { from: '2026-09-07', to: '2026-09-07', count: 4 },
        { from: '2026-09-08', to: '2026-09-08', count: 4 },
        { from: '2026-09-10', to: '2026-09-10', count: 2 },
        { from: '2026-09-11', to: '2026-09-11', count: 1 },
        { from: '2026-09-15', to: '2026-09-15', count: 1 },
      ]);
      expect(summary.byHour).toHaveLength(24);
      expect([2, 9, 10, 11, 12, 23].map((hour) => summary.byHour[hour])).toEqual([
        1, 2, 2, 2, 4, 1,
      ]);
      expect(summary.groups).toEqual([
        { category: 'PATIENT', count: 5 },
        { category: 'APPOINTMENT', count: 5 },
        { category: 'TEAM', count: 0 },
        { category: 'SCHEDULE', count: 0 },
        { category: 'SERVICE', count: 0 },
        { category: 'SETTINGS', count: 0 },
        { category: 'AUDIT', count: 2 },
      ]);
      const [patients] = await inPractice<{ count: string }>('SELECT count(*) FROM patients');
      expect(summary.recordsOpened.ofPatients).toBe(Number(patients?.count));
    });

    it('counts exactly the entries that the log shows when it is narrowed the same way', async () => {
      const summary = await summarize(management, WEEKS);
      const shown = async (body: object): Promise<number> =>
        (await search(management, { ...WEEKS, withoutLists: true, limit: 100, ...body })).items
          .length;
      expect(await shown({})).toBe(summary.total);
      expect(await shown({ withoutLists: false })).toBe(summary.total + 52);
      expect(await shown({ highlight: 'RECORDS_OPENED' })).toBe(summary.recordsOpened.times);
      expect(await shown({ highlight: 'EXPORTS' })).toBe(summary.exports);
      expect(await shown({ support: true, withoutLists: false })).toBe(summary.support);
      expect(await shown({ hour: 12 })).toBe(summary.byHour[12]);
      expect(await shown({ category: 'PATIENT' })).toBe(summary.groups[0]?.count);
      const names = (await search(management, { ...WEEKS, highlight: 'EXPORTS' })).items;
      expect(names.map(({ action }) => action).sort()).toEqual([...EXPORT_ACTIONS].sort());
    });

    it('shows what support read in lists, also where it did nothing else', async () => {
      const day = { from: '2026-09-17', to: '2026-09-17' };
      expect(await summarize(management, day)).toMatchObject({ total: 0, support: 4 });
      const chosen = await summarize(management, { ...day, support: true });
      expect(chosen).toMatchObject({ total: 4, support: 4 });
      expect(chosen.byHour[11]).toBe(4);
      expect(chosen.groups.filter(({ count }) => count > 0)).toEqual([
        { category: 'PATIENT', count: 2 },
        { category: 'APPOINTMENT', count: 2 },
      ]);
      const { items } = await search(management, { ...day, support: true });
      expect(items).toHaveLength(4);
    });

    it('knows what the team did outside the opening hours, also on a special day', async () => {
      const without = await summarize(management, WEEKS);
      expect(without).toMatchObject({
        outsideHours: null,
        outsideHoursInLists: null,
        openHours: [],
      });
      // Without opening hours nothing is outside them.
      const none = await search(management, { ...WEEKS, highlight: 'OUTSIDE_HOURS' });
      expect(none.items).toEqual([]);
      // Sunday to Thursday, 10:30 to 20:00; on Tuesday the 8th only until 11:00.
      for (const weekday of [7, 1, 2, 3, 4]) {
        await inPractice(
          'INSERT INTO opening_hours (weekday, opens_at, closes_at) VALUES ($1, 630, 1200)',
          [weekday],
        );
      }
      await inPractice(
        `INSERT INTO special_days (date, closed, opens_at, closes_at)
         VALUES ('2026-09-08', false, 630, 660)`,
      );
      try {
        const summary = await summarize(management, WEEKS);
        expect(summary.openHours).toEqual([{ opensAt: '10:30', closesAt: '20:00' }]);
        // Before 09:30 on the 7th, after 12:00 on the 8th, and at night on the 15th; not the patient.
        expect(summary.outsideHours).toBe(7);
        const { items } = await search(management, {
          ...WEEKS,
          withoutLists: true,
          highlight: 'OUTSIDE_HOURS',
        });
        expect(items).toHaveLength(7);
        expect(items.map(({ action }) => action)).not.toContain('appointment.book');
        expect(items[0]).toMatchObject({ action: 'patient.read', at: '2026-09-14T23:30:00Z' });
        // The names that lists showed at night have a number of their own, and are shown with it.
        expect(summary.outsideHoursInLists).toBe(8);
        const all = await search(management, {
          ...WEEKS,
          highlight: 'OUTSIDE_HOURS',
          limit: 100,
        });
        expect(all.items).toHaveLength(15);
        const chosen = await summarize(management, { ...WEEKS, highlight: 'OUTSIDE_HOURS' });
        expect(chosen).toMatchObject({ total: 15, outsideHours: 7, outsideHoursInLists: 8 });
        expect([2, 9, 12, 23].map((hour) => chosen.byHour[hour])).toEqual([3, 2, 4, 6]);
      } finally {
        await inPractice('DELETE FROM opening_hours');
        await inPractice('DELETE FROM special_days');
      }
    });

    it('says that the hours changed since, as it measures the past by those of now', async () => {
      expect((await summarize(management, WEEKS)).hoursChangedAt).toBe('2026-10-12T05:00:00Z');
      const since = { from: '2026-10-12', to: '2026-10-12', hour: 3, category: 'PATIENT' };
      expect((await summarize(management, since)).hoursChangedAt).toBe('2026-10-12T05:00:00Z');
      const after = { from: '2026-10-13', to: '2026-10-14' };
      expect((await summarize(management, after)).hoursChangedAt).toBeNull();
    });

    it('leaves the own filter of each part out', async () => {
      const summary = await summarize(management, {
        ...WEEKS,
        category: 'PATIENT',
        highlight: 'RECORDS_OPENED',
        hour: 9,
      });
      expect(summary.total).toBe(2);
      expect(summary.overTime.filter(({ count }) => count > 0)).toEqual([
        { from: '2026-09-07', to: '2026-09-07', count: 2 },
      ]);
      // Every hour, every group and every figure, each with the two others.
      expect([summary.byHour[2], summary.byHour[9], summary.byHour[10]]).toEqual([1, 2, 1]);
      expect(summary.groups.filter(({ count }) => count > 0)).toEqual([
        { category: 'PATIENT', count: 2 },
      ]);
      expect(summary.recordsOpened).toMatchObject({ patients: 1, times: 2 });
      expect(summary.exports).toBe(0);
    });

    it('says how often one record was opened, and audits the look at it once with the log', async () => {
      const one = await summarize(management, { ...WEEKS, patientId: sami });
      expect(one.recordsOpened).toMatchObject({ patients: 1, times: 3 });
      expect(one.exports).toBe(1);
      const before = await reads(management, huda);
      await search(management, { ...WEEKS, patientId: huda });
      await summarize(management, { ...WEEKS, patientId: huda });
      expect(await reads(management, huda)).toBe(before + 1);
    });

    it('stands in weeks and months for longer times', async () => {
      const quarter = await summarize(management, { from: '2026-09-01', to: '2026-10-31' });
      expect(quarter.unit).toBe('WEEK');
      expect(quarter.overTime.at(-1)).toEqual({ from: '2026-10-25', to: '2026-10-31', count: 0 });
      const year = await summarize(management, { from: '2025-12-02', to: '2026-12-01' });
      expect(year.unit).toBe('MONTH');
      expect(year.overTime).toHaveLength(13);
      expect(year.overTime.find(({ from }) => from === '2026-09-01')?.count).toBe(12);
    });

    it('gives no figure of one member of the team (RT-106)', async () => {
      const personId = await membershipOf(reception);
      const asked = [
        ['summary', { personId }],
        ['search', { personId, highlight: 'OUTSIDE_HOURS' }],
        ['search', { personId, hour: 9 }],
        ['export', { personId, highlight: 'RECORDS_OPENED' }],
        ['export', { personId, hour: 0 }],
      ] as const;
      for (const [path, body] of asked) {
        const refused = await as(request(server()).post(log(path)), management.token).send({
          ...WEEKS,
          ...body,
        });
        expect([path, refused.status, codeOf(refused.body)]).toEqual([
          path,
          400,
          'VALIDATION_FAILED',
        ]);
      }
    });

    it('takes null for no answer to a question, and refuses it like any other wrong value', async () => {
      const wrong: readonly (readonly ['summary' | 'search' | 'export', object])[] = [
        ...['from', 'to', 'patientId', 'support', 'category', 'highlight', 'hour'].map(
          (field) => ['summary', { [field]: null }] as const,
        ),
        ...['personId', 'withoutLists', 'limit', 'cursor'].map(
          (field) => ['search', { [field]: null }] as const,
        ),
        ['export', { from: null }],
        ...[{ hour: 24 }, { hour: -1 }, { hour: 1.5 }, { highlight: 'ANYTHING' }].map(
          (body) => ['summary', body] as const,
        ),
      ];
      for (const [path, body] of wrong) {
        const refused = await as(request(server()).post(log(path)), management.token).send(body);
        expect([path, body, refused.status, codeOf(refused.body)]).toEqual([
          path,
          body,
          400,
          'VALIDATION_FAILED',
        ]);
      }
    });

    describe('with many rows', () => {
      const timeZone = 'Asia/Riyadh';
      /**
       * How PostgreSQL answers a query from an index. With as few rows as here, reading the whole
       * table or the larger index costs no more: `small` takes both away, and the smaller one is
       * left if the query's condition fits it.
       */
      const planOf = async (query: Prisma.Sql, { small = false } = {}): Promise<string> => {
        const owner = await practice.connectAsOwner();
        try {
          await owner.query('BEGIN');
          await owner.query('SET LOCAL enable_seqscan = off');
          if (small) await owner.query('DROP INDEX audit_events_at_id_idx');
          const plan = await owner.query(`EXPLAIN ${query.text}`, query.values);
          return JSON.stringify(plan.rows);
        } finally {
          await owner.query('ROLLBACK');
          await owner.end();
        }
      };
      const OPEN = [7, 1, 2, 3, 4].map((weekday) => ({ weekday, opensAt: 630, closesAt: 1200 }));
      /** The plan of every query of a summary, by what its query asks for. */
      const plansOf = async (
        filter: Pick<AuditSummaryFilterDto, keyof AuditSummaryFilterDto>,
      ): Promise<Readonly<Record<string, string>>> => {
        const cls = ClsServiceManager.getClsService<RequestContext>();
        const plans: Record<string, string> = {};
        const names = [
          ['hours', 'AS day'],
          ['figures', '"recordPatients"'],
          ['hoursChanged', 'max(e.at)'],
          ['actions', 'GROUP BY 1'],
          ['outsideInLists', "e.action IN ('appointment.list', 'patient.list')"],
          ['support', 'e.support'],
        ] as const;
        const txHost = {
          tx: {
            practiceSettings: {
              findUniqueOrThrow: () =>
                Promise.resolve({ timeZone, numberingSystem: 'latn', hourCycle: 'h23' }),
            },
            openingHours: { findMany: () => Promise.resolve(OPEN) },
            specialDay: { findMany: () => Promise.resolve([]) },
            patient: { count: () => Promise.resolve(0) },
            $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
              const query = Prisma.sql(strings, ...values);
              const name = names.find(([, part]) => query.text.includes(part))?.[0] ?? query.text;
              plans[name] = await planOf(query, {
                small: query.text.includes('e.action NOT IN'),
              });
              return [];
            },
          },
        } as unknown as PracticeTransactionHost;
        const audit = {
          ipHashOf: () => Promise.resolve(null),
          recordUnlessRecent: () => Promise.resolve(),
        } as unknown as PracticeAudit;
        const summary = new AuditSummary(
          txHost,
          new AuditLogFilters(txHost, clock),
          audit,
          new AuditLogLimit({ PRACTICE_POOL_MAX: 3 } as Env, cls),
          cls,
        );
        await cls.run(() => {
          cls.set('practice', {
            practice: {
              id: practice.practiceId,
              market: 'SA',
              routeVersion: 1,
              schemaVersion: 'v',
            },
            lease: {} as never,
          });
          const actor = { userId: management.userId, sessionId: 's', amr: ['pwd', 'otp'] };
          return summary.summarize(actor, filter, undefined);
        });
        return plans;
      };

      it('reads a page of the log through the index that leaves out what lists showed', async () => {
        const [index] = await inPractice<{ indexdef: string }>(
          "SELECT indexdef FROM pg_indexes WHERE indexname = 'audit_events_without_lists_idx'",
        );
        for (const action of LIST_ACTIONS) expect(index?.indexdef).toContain(`'${action}'`);
        // The condition as the service writes it: with other words, the index would not fit.
        const filters = app.get(AuditLogFilters, { strict: false });
        const rows = await filters.rowsOf(
          { ...WEEKS, withoutLists: true },
          await filters.scopeOf(WEEKS, timeZone),
        );
        if (rows === undefined) throw new Error('no rows');
        const page = Prisma.sql`SELECT e.id FROM ${rows.from}
          WHERE ${rows.where} ORDER BY e.at DESC, e.id DESC LIMIT 51`;
        const plan = await planOf(page, { small: true });
        expect(plan).toContain('audit_events_without_lists_idx');
      });

      it('counts without reading every name in every list', async () => {
        const { support, outsideInLists, ...others } = await plansOf(WEEKS);
        expect(support).toContain('audit_events_support_idx');
        // The times the practice was closed, one by one. Which index finds them, so few rows cannot
        // say: among 1.6 million it is the one by time.
        expect(outsideInLists).toContain('Function Scan on unnest closed');
        const small = expect.stringContaining('audit_events_without_lists_idx') as unknown;
        expect(others).toEqual({
          actions: small,
          figures: small,
          hours: small,
          hoursChanged: small,
        });
      });
    });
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
