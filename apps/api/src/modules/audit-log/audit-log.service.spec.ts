import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import { type RawQuery, rawQueryOf } from '../../../test/support/raw-sql.js';
import type { RequestContext } from '../../common/context/request-context.js';
import type { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { encodeCursor } from '../../common/http/cursor-page.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import type { Env } from '../../config/env.schema.js';
import type { AuditLogFilterDto, AuditLogSearchDto } from './audit-log.dto.js';
import { AuditLogFilters } from './audit-log.filters.js';
import { AuditLogLimit } from './audit-log.limit.js';
import { AuditLog } from './audit-log.service.js';
import { LIST_ACTIONS, MAX_EXPORT_ROWS, positionOf } from './domain/audit-log.rules.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
// 15:00 in Riyadh: the practice's today is 2026-12-01.
const NOW = Temporal.Instant.from('2026-12-01T12:00:00Z');

const MANAGER_USER = '00000000-0000-4000-8000-000000000001';
const NOUR_USER = '00000000-0000-4000-8000-000000000002';
const HUDA_USER = '00000000-0000-4000-8000-000000000003';
const PLAIN_USER = '00000000-0000-4000-8000-000000000004';
const DELETED_USER = '00000000-0000-4000-8000-000000000005';
const STRANGER_USER = '00000000-0000-4000-8000-000000000006';
const M_MANAGER = '10000000-0000-4000-8000-000000000001';
const M_NOUR = '10000000-0000-4000-8000-000000000002';
const M_PLAIN = '10000000-0000-4000-8000-000000000003';
const M_DELETED = '10000000-0000-4000-8000-000000000004';
const P_SAMI = '20000000-0000-4000-8000-000000000001';
const P_HUDA = '20000000-0000-4000-8000-000000000002';
const P_NOUR = '20000000-0000-4000-8000-000000000003';
const A_SAMI = '30000000-0000-4000-8000-000000000001';
const DOCTOR = '40000000-0000-4000-8000-000000000001';
const INVITATION = '50000000-0000-4000-8000-000000000001';
const SERVICE = '60000000-0000-4000-8000-000000000001';
const ACTOR = { userId: MANAGER_USER, sessionId: 's', amr: ['pwd', 'otp'] };

interface Row {
  readonly id: string;
  readonly at: Date;
  readonly actor: string;
  readonly action: string;
  readonly subjectId: string | null;
  readonly support: boolean;
}

function eventId(n: number): string {
  return `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function row(
  n: number,
  actor: string,
  action: string,
  subjectId: string | null,
  support = false,
): Row {
  const at = new Date(Date.UTC(2026, 11, 1, 11 - n));
  return { id: eventId(n), at, actor, action, subjectId, support };
}

const ROWS: readonly Row[] = [
  row(0, `user:${MANAGER_USER}`, 'appointment.cancel_by_practice', A_SAMI),
  row(1, `user:${HUDA_USER}`, 'appointment.book', A_SAMI),
  // A member who is also a patient books for themselves as the patient, and reads as the team.
  row(2, `user:${NOUR_USER}`, 'appointment.book', A_SAMI),
  row(3, `user:${NOUR_USER}`, 'patient.read', P_SAMI),
  row(4, 'operator:local:somebody', 'staff.role.set', M_NOUR),
  row(5, `user:${STRANGER_USER}`, 'staff.invitation.create', INVITATION),
  row(6, `user:${MANAGER_USER}`, 'staff.profile.hide', DOCTOR),
  row(7, `user:${MANAGER_USER}`, 'service.update', SERVICE),
  row(8, `user:${MANAGER_USER}`, 'audit.read', null),
  row(9, 'anonymous', 'something.new', M_DELETED),
  row(10, `user:${MANAGER_USER}`, 'staff.deactivate', M_PLAIN),
  row(11, `user:${MANAGER_USER}`, 'staff.deactivate', M_DELETED),
  row(12, `user:${MANAGER_USER}`, 'appointment.read', '30000000-0000-4000-8000-0000000000ff'),
];

function setUp({ rows = ROWS }: { readonly rows?: readonly Row[] } = {}) {
  const queries: RawQuery[] = [];
  /** What the log audited and read, in this order. */
  const order: string[] = [];
  const practiceDb = {
    $queryRaw: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
      queries.push(rawQueryOf(strings, values));
      order.push('read');
      return Promise.resolve(rows);
    }),
    // Sunday to Thursday, 09:00 to 20:00.
    openingHours: {
      findMany: vi
        .fn()
        .mockResolvedValue(
          [7, 1, 2, 3, 4].map((weekday) => ({ weekday, opensAt: 540, closesAt: 1200 })),
        ),
    },
    specialDay: { findMany: vi.fn().mockResolvedValue([]) },
    practiceSettings: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        timeZone: 'Asia/Riyadh',
        numberingSystem: 'latn',
        hourCycle: 'h23',
      }),
    },
    membership: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === M_NOUR ? { userId: NOUR_USER } : null),
      ),
      findMany: vi.fn().mockResolvedValue([
        { id: M_MANAGER, userId: MANAGER_USER, role: 'DOCTOR', managesPractice: true },
        { id: M_NOUR, userId: NOUR_USER, role: 'STAFF', managesPractice: false },
        { id: M_PLAIN, userId: PLAIN_USER, role: 'STAFF', managesPractice: false },
        { id: M_DELETED, userId: DELETED_USER, role: 'STAFF', managesPractice: false },
      ]),
    },
    appointment: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: A_SAMI, patientId: P_SAMI, slot: { startsAt: new Date('2026-12-03T07:00:00Z') } },
        ]),
    },
    patient: {
      findMany: vi.fn().mockResolvedValue([
        { id: P_SAMI, userId: null, relationship: 'SELF', firstName: 'Sami', lastName: 'Haddad' },
        {
          id: P_HUDA,
          userId: HUDA_USER,
          relationship: 'SELF',
          firstName: 'Huda',
          lastName: 'Amin',
        },
        { id: P_NOUR, userId: NOUR_USER, relationship: 'SELF', firstName: 'Nour', lastName: 'K.' },
      ]),
    },
    staffMember: {
      findMany: vi
        .fn()
        .mockResolvedValue([{ id: DOCTOR, title: 'Dr.', firstName: 'Lina', lastName: 'Mansour' }]),
    },
    staffInvitation: {
      findMany: vi.fn().mockResolvedValue([{ id: INVITATION, email: 'new.person@example.test' }]),
    },
  };
  const platform = {
    user: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: MANAGER_USER,
          email: 'rania@example.test',
          profile: { firstName: 'Rania', lastName: 'Saad' },
        },
        {
          id: NOUR_USER,
          email: 'nour@example.test',
          profile: { firstName: 'Nour', lastName: 'Khalil' },
        },
        { id: PLAIN_USER, email: 'plain@example.test', profile: null },
      ]),
    },
  };
  const audit = {
    record: vi.fn(({ action }: { action: string }) => {
      order.push(action);
      return Promise.resolve();
    }),
    recordUnlessRecent: vi.fn(({ action }: { action: string }) => {
      order.push(action);
      return Promise.resolve();
    }),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const txHost = { tx: practiceDb } as unknown as PracticeTransactionHost;
  const log = new AuditLog(
    txHost,
    platform as unknown as PlatformPrismaService,
    new AuditLogFilters(txHost, new FixedClock(NOW)),
    audit as unknown as PracticeAudit,
    new AuditLogLimit({ PRACTICE_POOL_MAX: 3 } as Env, cls),
    cls,
  );
  const inPractice = <T>(work: () => Promise<T>) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: M_MANAGER,
          role: 'STAFF',
          managesPractice: true,
          providerId: null,
          support: null,
        },
      });
      return work();
    });
  return { log, practiceDb, audit, queries, order, inPractice };
}

const search = (fields: Partial<AuditLogSearchDto> = {}): AuditLogSearchDto => ({
  limit: 20,
  ...fields,
});

describe('AuditLog.search (W18, D18)', () => {
  it('names who did what to which record, newest first, never what a visit was for', async () => {
    const { log, inPractice } = setUp();
    const page = await inPractice(() => log.search(ACTOR, search(), '203.0.113.1'));
    expect(page).toMatchObject({
      nextCursor: null,
      from: '2026-11-25',
      to: '2026-12-01',
      today: '2026-12-01',
      timeZone: 'Asia/Riyadh',
      numberingSystem: 'latn',
      hourCycle: 'h23',
    });
    const [cancel, book, nourBooks, nourReads, operator, stranger, profile, service, read] =
      page.items;
    expect(cancel).toEqual({
      id: eventId(0),
      at: '2026-12-01T11:00:00Z',
      action: 'appointment.cancel_by_practice',
      category: 'APPOINTMENT',
      support: false,
      actor: {
        kind: 'MEMBER',
        membershipId: M_MANAGER,
        patientId: null,
        name: 'Rania Saad',
        email: 'rania@example.test',
        role: 'DOCTOR',
        managesPractice: true,
      },
      subject: {
        kind: 'APPOINTMENT',
        id: A_SAMI,
        name: 'Sami Haddad',
        patientId: P_SAMI,
        startsAt: '2026-12-03T07:00:00Z',
      },
    });
    expect(book?.actor).toEqual({
      kind: 'PATIENT',
      membershipId: null,
      patientId: P_HUDA,
      name: 'Huda Amin',
      email: null,
      role: null,
      managesPractice: false,
    });
    expect(nourBooks?.actor).toMatchObject({ kind: 'PATIENT', patientId: P_NOUR });
    expect(nourReads?.actor).toMatchObject({ kind: 'MEMBER', membershipId: M_NOUR });
    expect(nourReads?.subject).toMatchObject({
      kind: 'PATIENT',
      name: 'Sami Haddad',
      patientId: P_SAMI,
    });
    expect(operator?.actor).toEqual({
      kind: 'OPERATOR',
      membershipId: null,
      patientId: null,
      name: null,
      email: null,
      role: null,
      managesPractice: false,
    });
    expect(operator?.subject).toMatchObject({ kind: 'MEMBERSHIP', name: 'Nour Khalil' });
    expect(stranger?.actor.kind).toBe('UNKNOWN');
    expect(stranger?.subject.name).toBe('new.person@example.test');
    expect(profile?.subject).toMatchObject({ kind: 'DOCTOR', name: 'Dr. Lina Mansour' });
    expect(service?.subject).toEqual({
      kind: 'SERVICE',
      id: SERVICE,
      name: null,
      patientId: null,
      startsAt: null,
    });
    expect(read?.subject).toMatchObject({ kind: 'PATIENT', id: null, patientId: null });
    const [unknown, plain, deleted, gone] = page.items.slice(9);
    expect(unknown).toMatchObject({ category: null, actor: { kind: 'UNKNOWN' } });
    expect(unknown?.subject.kind).toBe('OTHER');
    // An account without a name is its address; a deleted one names nobody.
    expect(plain?.subject.name).toBe('plain@example.test');
    expect(deleted?.subject.name).toBeNull();
    // An appointment that is gone keeps its id.
    expect(gone?.subject).toMatchObject({ kind: 'APPOINTMENT', name: null, patientId: null });
  });

  it('says what support did, and who let it in (ADR 0005 §9.4)', async () => {
    const { log, inPractice } = setUp({
      rows: [
        // Nour looked in as support then; that the account is a patient and a member now does not count.
        row(0, `user:${NOUR_USER}`, 'appointment.list', A_SAMI, true),
        row(1, `user:${DELETED_USER}`, 'service.update', SERVICE, true),
        row(2, `user:${NOUR_USER}`, 'staff.support.accept', INVITATION, true),
        row(3, `user:${MANAGER_USER}`, 'staff.support.grant', INVITATION, true),
        row(4, 'operator:local:somebody', 'staff.support.end', INVITATION, true),
      ],
    });
    const { items } = await inPractice(() => log.search(ACTOR, search(), undefined));
    expect(items.map(({ support }) => support)).toEqual([true, true, true, true, true]);
    expect(items.map(({ actor }) => actor.kind)).toEqual([
      'SUPPORT',
      'SUPPORT',
      'SUPPORT',
      'MEMBER',
      'OPERATOR',
    ]);
    expect(items[0]?.actor).toEqual({
      kind: 'SUPPORT',
      membershipId: M_NOUR,
      patientId: null,
      name: 'Nour Khalil',
      email: 'nour@example.test',
      role: null,
      managesPractice: false,
    });
    // The account is gone: still support, but nobody by name.
    expect(items[1]?.actor).toMatchObject({ membershipId: null, name: null, email: null });
    expect(items[3]?.subject).toMatchObject({
      kind: 'INVITATION',
      name: 'new.person@example.test',
    });
  });

  it('narrows to what people from support did, without the steps of the practice', async () => {
    const { log, queries, inPractice } = setUp();
    await inPractice(() => log.search(ACTOR, search({ support: true }), undefined));
    expect(queries[0]?.sql).toContain('e.support AND e.action <> ALL(?::text[])');
    expect(queries[0]?.values).toContainEqual([
      'staff.support.grant',
      'staff.support.resend',
      'staff.support.withdraw',
      'staff.support.end',
    ]);
    await inPractice(() => log.search(ACTOR, search({ support: false }), undefined));
    expect(queries[1]?.sql).not.toContain('e.action <> ALL');
  });

  it('leaves out what a list showed, in the words of its index', async () => {
    const { log, queries, inPractice } = setUp();
    await inPractice(() => log.search(ACTOR, search({ withoutLists: true }), undefined));
    await inPractice(() => log.search(ACTOR, search({ withoutLists: false }), undefined));
    expect(LIST_ACTIONS.every((action) => queries[0]?.sql.includes(`'${action}'`))).toBe(true);
    expect(queries[1]?.sql).not.toContain('NOT IN');
  });

  it('narrows to what the summary counts: records opened and exports', async () => {
    const { log, practiceDb, queries, inPractice } = setUp();
    await inPractice(() =>
      log.search(ACTOR, search({ highlight: 'RECORDS_OPENED', hour: 22 }), undefined),
    );
    await inPractice(() => log.search(ACTOR, search({ highlight: 'EXPORTS' }), undefined));
    expect(queries[0]?.values).toContainEqual(['patient.read', 'appointment.read']);
    // On the practice's clock.
    expect(queries[0]?.sql).toContain('extract(hour FROM e.at AT TIME ZONE ?) = ?');
    expect(queries[0]?.values.slice(-2)).toEqual([22, 21]);
    expect(queries[1]?.values).toContainEqual(['patient.export', 'audit.export']);
    // Neither is ever in a list, and the smaller index answers.
    expect(queries.every(({ sql }) => sql.includes('e.action NOT IN'))).toBe(true);
    expect(practiceDb.openingHours.findMany).not.toHaveBeenCalled();
  });

  it('narrows to what the team did outside the opening hours, never what a patient did', async () => {
    const { log, practiceDb, queries, inPractice } = setUp();
    await inPractice(() =>
      log.search(
        ACTOR,
        search({ highlight: 'OUTSIDE_HOURS', from: '2026-11-27', to: '2026-11-29' }),
        undefined,
      ),
    );
    expect(queries[0]?.sql).toContain('NOT (e.at <@ ?::tstzmultirange)');
    // Only the rows of those times are read: from the days asked for, what is ordinary is taken out.
    expect(queries[0]?.sql).toContain('unnest(?::tstzmultirange - ?::tstzmultirange)');
    expect(queries[0]?.values).toContain('{[2026-11-26T21:00:00Z,2026-11-29T21:00:00Z)}');
    // Friday and Saturday are closed; Sunday is ordinary from 08:00 to 21:00 in Riyadh, as are the
    // Thursday before these days and the Monday after them.
    expect(queries[0]?.values).toContain(
      '{[2026-11-26T05:00:00Z,2026-11-26T18:00:00Z),[2026-11-29T05:00:00Z,2026-11-29T18:00:00Z),' +
        '[2026-11-30T05:00:00Z,2026-11-30T18:00:00Z)}',
    );
    expect(queries[0]?.values).toContainEqual(expect.arrayContaining(['appointment.book']));
    practiceDb.openingHours.findMany.mockResolvedValue([]);
    await inPractice(() => log.search(ACTOR, search({ highlight: 'OUTSIDE_HOURS' }), undefined));
    // Without opening hours nothing is outside them.
    expect(queries[1]?.sql).toContain('FALSE');
    expect(queries[1]?.sql).not.toContain('tstzmultirange');
  });

  it('audits the read before it reads, so that whoever looks finds their own look', async () => {
    const { log, order, inPractice } = setUp();
    await inPractice(() => log.search(ACTOR, search(), undefined));
    expect(order).toEqual(['audit.read', 'read']);
  });

  it('audits, in a row that names them, that the log was narrowed to a member (M03 part 3b, F10)', async () => {
    const { log, audit, order, inPractice } = setUp();
    await inPractice(() =>
      log.search(ACTOR, search({ personId: M_NOUR.toUpperCase() }), undefined),
    );
    expect(order).toEqual(['audit.read', 'audit.read_member', 'read']);
    expect(audit.recordUnlessRecent).toHaveBeenLastCalledWith({
      userId: MANAGER_USER,
      action: 'audit.read_member',
      subjectId: M_NOUR,
      ipHash: 'ip-hash',
      minutes: 10,
    });
  });

  it('audits the read, once for a patient within some minutes', async () => {
    const { log, audit, inPractice } = setUp();
    await inPractice(() =>
      log.search(ACTOR, search({ patientId: P_SAMI.toUpperCase() }), undefined),
    );
    expect(audit.recordUnlessRecent).toHaveBeenCalledWith({
      userId: MANAGER_USER,
      action: 'audit.read',
      subjectId: P_SAMI,
      ipHash: 'ip-hash',
      minutes: 10,
    });
  });

  it('narrows to days, a person, a patient and a group of actions', async () => {
    const { log, queries, inPractice } = setUp();
    await inPractice(() =>
      log.search(
        ACTOR,
        search({
          from: '2026-11-01',
          to: '2026-11-30',
          personId: M_NOUR,
          patientId: P_SAMI,
          category: 'SCHEDULE',
        }),
        undefined,
      ),
    );
    const [query] = queries;
    expect(query?.sql).toContain('e.actor = ?');
    expect(query?.sql).toContain('SELECT a.id FROM appointments a WHERE a.patient_id = ?::uuid');
    expect(query?.sql).toContain('starts_with(e.action, ?) OR starts_with(e.action, ?)');
    expect(query?.values).toContain(`user:${NOUR_USER}`);
    expect(query?.values).toContain('working_hours.');
    // From the start of the first day to the end of the last, in Riyadh.
    expect(query?.values).toContainEqual(new Date('2026-10-31T21:00:00Z'));
    expect(query?.values).toContainEqual(new Date('2026-11-30T21:00:00Z'));
  });

  it('answers an empty page for a person who is no member, and still audits the read', async () => {
    const { log, audit, queries, inPractice } = setUp();
    const page = await inPractice(() =>
      log.search(ACTOR, search({ personId: '10000000-0000-4000-8000-0000000000ff' }), undefined),
    );
    expect(page.items).toEqual([]);
    expect(queries).toEqual([]);
    expect(audit.recordUnlessRecent).toHaveBeenCalledOnce();
  });

  it('gives no figure and no hour of one member, and audits no such look (RT-106)', async () => {
    const { log, audit, queries, inPractice } = setUp();
    for (const pressed of [{ highlight: 'EXPORTS' }, { hour: 0 }] as const) {
      const fields = { personId: M_NOUR, ...pressed };
      for (const look of [
        () => log.search(ACTOR, search(fields), undefined),
        () => log.export(ACTOR, fields, undefined),
      ]) {
        const refusal = await inPractice<unknown>(look).catch((error: unknown) => error);
        expect((refusal as DomainException).fieldErrors?.[0]?.field).toBe('personId');
      }
    }
    expect(queries).toEqual([]);
    expect(audit.record).not.toHaveBeenCalled();
    expect(audit.recordUnlessRecent).not.toHaveBeenCalled();
  });

  it('leaves a connection to the front desk: too many looks at a time are refused', async () => {
    const { log, audit, practiceDb, inPractice } = setUp();
    const waiting = Promise.withResolvers<readonly Row[]>();
    practiceDb.$queryRaw.mockReturnValue(waiting.promise);
    const running = [1, 2].map(() => inPractice(() => log.search(ACTOR, search(), undefined)));
    await expect(
      inPractice(() => log.export(ACTOR, { patientId: P_SAMI }, undefined)),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(audit.record).not.toHaveBeenCalled();
    waiting.resolve([]);
    await Promise.all(running);
    await inPractice(() => log.export(ACTOR, { patientId: P_SAMI }, undefined));
    expect(audit.record).toHaveBeenCalledOnce();
  });

  it('pages: the next cursor starts after the last row', async () => {
    const { log, queries, inPractice } = setUp();
    const first = await inPractice(() => log.search(ACTOR, search({ limit: 3 }), undefined));
    expect(first.items).toHaveLength(3);
    const third = ROWS[2];
    expect(first.nextCursor).toBe(third === undefined ? null : encodeCursor(positionOf(third)));
    await inPractice(() =>
      log.search(ACTOR, search({ limit: 3, cursor: first.nextCursor ?? '' }), undefined),
    );
    expect(queries[1]?.sql).toContain('(e.at, e.id) < (?::timestamptz, ?::uuid)');
  });

  it.each([
    [{ cursor: encodeCursor('not a position') }, 'cursor'],
    [{ from: '2026-12-02', to: '2026-12-01' }, 'to'],
    [{ from: '2025-11-30', to: '2026-12-01' }, 'to'],
    [{ from: '2026-02-31' }, 'from'],
  ])('refuses %j', async (fields, field) => {
    const { log, inPractice } = setUp();
    const refusal = await inPractice(() => log.search(ACTOR, search(fields), undefined)).catch(
      (error: unknown) => error,
    );
    expect(refusal).toBeInstanceOf(DomainException);
    expect((refusal as DomainException).fieldErrors?.[0]?.field).toBe(field);
  });
});

describe('AuditLog.export (D18)', () => {
  const filter = (fields: Partial<AuditLogFilterDto> = {}): AuditLogFilterDto => fields;

  it('names the team by name and every patient by id only, and audits the export', async () => {
    const { log, audit, inPractice } = setUp();
    const file = await inPractice(() =>
      log.export(ACTOR, filter({ patientId: P_SAMI }), '203.0.113.1'),
    );
    expect(file).toMatchObject({ from: '2026-11-25', to: '2026-12-01', timeZone: 'Asia/Riyadh' });
    expect(file.items[0]).toEqual({
      id: eventId(0),
      at: '2026-12-01T11:00:00Z',
      action: 'appointment.cancel_by_practice',
      category: 'APPOINTMENT',
      support: false,
      actorKind: 'MEMBER',
      actorMembershipId: M_MANAGER,
      actorName: 'Rania Saad',
      subjectKind: 'APPOINTMENT',
      subjectId: A_SAMI,
      patientId: P_SAMI,
    });
    // A patient who acted is named by nothing but the kind.
    expect(file.items[1]).toMatchObject({ actorKind: 'PATIENT', actorName: null });
    expect(JSON.stringify(file)).not.toContain('Sami');
    expect(audit.record).toHaveBeenCalledWith({
      userId: MANAGER_USER,
      action: 'audit.export',
      subjectId: P_SAMI,
      ipHash: 'ip-hash',
    });
  });

  it('audits, in a row that names them, that the file is about a member', async () => {
    const { log, audit, order, inPractice } = setUp();
    await inPractice(() => log.export(ACTOR, filter({ personId: M_NOUR }), undefined));
    expect(order).toEqual(['read', 'audit.export', 'audit.export_member']);
    expect(audit.record).toHaveBeenLastCalledWith({
      userId: MANAGER_USER,
      action: 'audit.export_member',
      subjectId: M_NOUR,
      ipHash: 'ip-hash',
    });
  });

  it('names support by name too, and says so', async () => {
    const { log, inPractice } = setUp({
      rows: [row(0, `user:${NOUR_USER}`, 'patient.read', P_SAMI, true)],
    });
    const file = await inPractice(() => log.export(ACTOR, filter(), undefined));
    expect(file.items[0]).toMatchObject({
      support: true,
      actorKind: 'SUPPORT',
      actorName: 'Nour Khalil',
      patientId: P_SAMI,
    });
  });

  it('refuses more rows than one export holds, before it audits anything', async () => {
    const many = Array.from({ length: MAX_EXPORT_ROWS + 1 }, (_, n) =>
      row(n % 10, `user:${MANAGER_USER}`, 'patient.read', P_SAMI),
    );
    const { log, audit, inPractice } = setUp({ rows: many });
    await expect(inPractice(() => log.export(ACTOR, filter(), undefined))).rejects.toMatchObject({
      code: 'AUDIT_EXPORT_TOO_LARGE',
      params: { max: MAX_EXPORT_ROWS },
    });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('exports nothing for a person who is no member', async () => {
    const { log, queries, inPractice } = setUp();
    const file = await inPractice(() =>
      log.export(ACTOR, filter({ personId: '10000000-0000-4000-8000-0000000000ff' }), undefined),
    );
    expect(file.items).toEqual([]);
    expect(queries).toEqual([]);
  });
});
