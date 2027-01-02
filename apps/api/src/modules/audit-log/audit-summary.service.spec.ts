import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import { type RawQuery, rawQueryOf } from '../../../test/support/raw-sql.js';
import type { RequestContext } from '../../common/context/request-context.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import type { Env } from '../../config/env.schema.js';
import type { AuditSummaryFilterDto } from './audit-log.dto.js';
import { AuditLogFilters } from './audit-log.filters.js';
import { AuditLogLimit } from './audit-log.limit.js';
import { AuditSummary } from './audit-summary.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
// 15:00 in Riyadh: the practice's today is Tuesday, 2026-12-01.
const NOW = Temporal.Instant.from('2026-12-01T12:00:00Z');
const MANAGER_USER = '00000000-0000-4000-8000-000000000001';
const PATIENT = '20000000-0000-4000-8000-000000000001';
const ACTOR = { userId: MANAGER_USER, sessionId: 's', amr: ['pwd', 'otp'] };

/** The parts of a summary, each a query, and what tells it from the others. */
const PARTS = {
  hours: 'AS day',
  actions: 'SELECT e.action',
  figures: '"recordPatients"',
  outsideInLists: "e.action IN ('appointment.list', 'patient.list')",
  hoursChanged: 'max(e.at)',
  support: 'e.support',
} as const;
type Part = keyof typeof PARTS;

const ANSWERS: Readonly<Record<Part, readonly unknown[]>> = {
  hours: [
    { day: '2026-11-25', hour: 9, count: 4 },
    { day: '2026-12-01', hour: 9, count: 10 },
    { day: '2026-12-01', hour: 22, count: 1 },
  ],
  actions: [
    { action: 'patient.read', count: 9 },
    { action: 'appointment.check_in', count: 6 },
  ],
  figures: [{ recordPatients: 5, recordTimes: 9, exports: 2, outsideHours: 1 }],
  outsideInLists: [{ count: 412 }],
  hoursChanged: [{ at: null }],
  support: [{ count: 37 }],
};

function partOf({ sql }: RawQuery): Part {
  const part = (Object.keys(PARTS) as Part[]).find((each) => sql.includes(PARTS[each]));
  if (part === undefined) throw new Error('a query of no part');
  return part;
}

function setUp({
  open = true,
  answers = {},
}: {
  readonly open?: boolean;
  readonly answers?: Partial<Record<Part, readonly unknown[]>>;
} = {}) {
  const queries: RawQuery[] = [];
  const order: string[] = [];
  const practiceDb = {
    $queryRaw: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
      const query = rawQueryOf(strings, values);
      const part = partOf(query);
      queries.push(query);
      order.push(part);
      return Promise.resolve(answers[part] ?? ANSWERS[part]);
    }),
    practiceSettings: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        timeZone: 'Asia/Riyadh',
        numberingSystem: 'latn',
        hourCycle: 'h23',
      }),
    },
    // Sunday to Thursday, 09:00 to 13:00 and 16:00 to 20:00; on Monday the 30th until noon.
    openingHours: {
      findMany: vi.fn().mockResolvedValue(
        open
          ? [7, 1, 2, 3, 4].flatMap((weekday) => [
              { weekday, opensAt: 540, closesAt: 780 },
              { weekday, opensAt: 960, closesAt: 1200 },
            ])
          : [],
      ),
    },
    specialDay: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { date: new Date('2026-11-30T00:00:00Z'), closed: false, opensAt: 540, closesAt: 720 },
        ]),
    },
    patient: { count: vi.fn().mockResolvedValue(120) },
  };
  const audit = {
    recordUnlessRecent: vi.fn(({ action }: { action: string }) => {
      order.push(action);
      return Promise.resolve();
    }),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const txHost = { tx: practiceDb } as unknown as PracticeTransactionHost;
  const summary = new AuditSummary(
    txHost,
    new AuditLogFilters(txHost, new FixedClock(NOW)),
    audit as unknown as PracticeAudit,
    new AuditLogLimit({ PRACTICE_POOL_MAX: 3 } as Env, cls),
    cls,
  );
  const summarize = (filter: AuditSummaryFilterDto = {}) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: '10000000-0000-4000-8000-000000000001',
          role: 'STAFF',
          managesPractice: true,
          providerId: null,
          support: null,
        },
      });
      return summary.summarize(ACTOR, filter, '203.0.113.1');
    });
  /** The rows that a part of the last summary asked for: its FROM and its WHERE. */
  const rowsOf = (part: Part): string => {
    const { sql } = queries.findLast((query) => partOf(query) === part) ?? { sql: '' };
    return sql.slice(sql.indexOf('FROM '.concat(sql.includes('FROM unnest') ? 'unnest' : 'audit')));
  };
  return { summarize, practiceDb, audit, queries, order, rowsOf };
}

describe('AuditSummary (M03 part 3c, W18)', () => {
  it('says how much happened, when, and of which kind, over the last week', async () => {
    const { summarize } = setUp();
    const summary = await summarize();
    expect(summary).toMatchObject({
      from: '2026-11-25',
      to: '2026-12-01',
      today: '2026-12-01',
      total: 15,
      unit: 'DAY',
      recordsOpened: { patients: 5, times: 9, ofPatients: 120 },
      exports: 2,
      outsideHours: 1,
      outsideHoursInLists: 412,
      support: 37,
      openHours: [{ opensAt: '09:00', closesAt: '20:00' }],
      hoursChangedAt: null,
      timeZone: 'Asia/Riyadh',
      numberingSystem: 'latn',
      hourCycle: 'h23',
    });
    expect(summary.overTime).toHaveLength(7);
    expect(summary.overTime[0]).toEqual({ from: '2026-11-25', to: '2026-11-25', count: 4 });
    expect(summary.overTime[6]).toEqual({ from: '2026-12-01', to: '2026-12-01', count: 11 });
    expect(summary.byHour.map((count, hour) => [hour, count]).filter(([, count]) => count)).toEqual(
      [
        [9, 14],
        [22, 1],
      ],
    );
    expect(summary.groups.slice(0, 3)).toEqual([
      { category: 'PATIENT', count: 9 },
      { category: 'APPOINTMENT', count: 6 },
      { category: 'TEAM', count: 0 },
    ]);
  });

  it('counts what lists showed only for support and outside the opening hours', async () => {
    const { summarize, rowsOf } = setUp();
    const leaveListsOut = (): Part[] =>
      (Object.keys(PARTS) as Part[]).filter((part) => rowsOf(part).includes('e.action NOT IN'));
    await summarize();
    expect(leaveListsOut()).toEqual(['hours', 'actions', 'figures', 'hoursChanged']);
    // Chosen, the diagrams count them too, as the log then shows them.
    await summarize({ support: true });
    expect(leaveListsOut()).toEqual(['figures', 'hoursChanged']);
    await summarize({ highlight: 'OUTSIDE_HOURS' });
    expect(leaveListsOut()).toEqual(['figures', 'hoursChanged']);
    await summarize({ highlight: 'EXPORTS' });
    expect(leaveListsOut()).toEqual(
      ['hours', 'actions', 'figures', 'support', 'hoursChanged'].sort(
        (a, b) => Object.keys(PARTS).indexOf(a) - Object.keys(PARTS).indexOf(b),
      ),
    );
  });

  it('reads what lists showed outside the opening hours by its time, not every row', async () => {
    const { summarize, rowsOf } = setUp();
    await summarize();
    const byTime = 'unnest(?::tstzmultirange - ?::tstzmultirange)';
    expect(rowsOf('outsideInLists')).toContain(byTime);
    expect(rowsOf('hours')).not.toContain(byTime);
    await summarize({ highlight: 'OUTSIDE_HOURS' });
    expect(rowsOf('hours')).toContain(byTime);
    expect(rowsOf('actions')).toContain(byTime);
  });

  it('leaves the own filter of each part out, so that it says what choosing it would show', async () => {
    const { summarize, rowsOf } = setUp();
    const summary = await summarize({ category: 'PATIENT', highlight: 'RECORDS_OPENED', hour: 9 });
    const narrowed = {
      category: 'starts_with(e.action, ?)',
      highlight: 'e.action = ANY(?::text[])',
      hour: 'extract(hour FROM e.at AT TIME ZONE ?) = ?',
    };
    const filtersOf = (part: Part): string[] =>
      Object.entries(narrowed).flatMap(([name, text]) =>
        rowsOf(part).includes(text) ? [name] : [],
      );
    expect(filtersOf('hours')).toEqual(['category', 'highlight']);
    expect(filtersOf('actions')).toEqual(['highlight', 'hour']);
    expect(filtersOf('figures')).toEqual(['category', 'hour']);
    expect(filtersOf('outsideInLists')).toEqual(['category', 'hour']);
    // Support goes with any of the figures.
    expect(filtersOf('support')).toEqual(['category', 'highlight', 'hour']);
    // The hours of the day stay whole; the total and the days hold the chosen hour alone.
    expect(summary.byHour[22]).toBe(1);
    expect(summary.total).toBe(14);
    expect(summary.overTime.at(-1)?.count).toBe(10);
  });

  it('says when the opening hours last changed, whatever else it is narrowed to', async () => {
    const at = new Date('2026-11-30T23:10:00Z');
    const { summarize, queries } = setUp({ answers: { hoursChanged: [{ at }] } });
    const summary = await summarize({ category: 'PATIENT', hour: 9, patientId: PATIENT });
    expect(summary.hoursChangedAt).toBe('2026-11-30T23:10:00Z');
    const asked = queries.find((query) => partOf(query) === 'hoursChanged');
    // Since the first of the days, and not only until the last: each change counts for all before it.
    expect(asked?.values).toEqual([
      new Date('2026-11-24T21:00:00Z'),
      ['opening_hours.replace', 'special_day.create', 'special_day.delete'],
    ]);
  });

  it('audits the look before it counts, as the log does, so both are one row', async () => {
    const { summarize, audit, order } = setUp();
    await summarize({ patientId: PATIENT.toUpperCase() });
    expect(order[0]).toBe('audit.read');
    expect(order.slice(1).sort()).toEqual(Object.keys(PARTS).sort());
    expect(audit.recordUnlessRecent).toHaveBeenCalledExactlyOnceWith({
      userId: MANAGER_USER,
      action: 'audit.read',
      subjectId: PATIENT,
      ipHash: 'ip-hash',
      minutes: 10,
    });
  });

  it('has nothing outside the opening hours while the practice has entered none', async () => {
    const { summarize, practiceDb, order } = setUp({ open: false });
    expect(await summarize()).toMatchObject({
      outsideHours: null,
      outsideHoursInLists: null,
      openHours: [],
    });
    expect(practiceDb.specialDay.findMany).not.toHaveBeenCalled();
    expect(order).not.toContain('outsideInLists');
  });

  it('shows no opening hours for days on which the practice was closed', async () => {
    const { summarize } = setUp();
    // Friday and Saturday: what the team did then is outside them all the same.
    const summary = await summarize({ from: '2026-11-27', to: '2026-11-28' });
    expect(summary).toMatchObject({ outsideHours: 1, outsideHoursInLists: 412, openHours: [] });
  });

  it('answers nothing but zeros for a log without a row', async () => {
    const nothing = { figures: [], outsideInLists: [], support: [], hoursChanged: [] };
    const { summarize } = setUp({ answers: nothing });
    expect(await summarize()).toMatchObject({
      recordsOpened: { patients: 0, times: 0, ofPatients: 120 },
      exports: 0,
      outsideHours: 0,
      outsideHoursInLists: 0,
      support: 0,
      hoursChangedAt: null,
    });
  });

  it('refuses more than a year', async () => {
    const { summarize, order } = setUp();
    await expect(summarize({ from: '2025-11-30', to: '2026-12-01' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    expect(order).toEqual([]);
  });

  it('leaves a connection to the front desk: a third at a time is refused before it is audited', async () => {
    const { summarize, practiceDb, audit } = setUp();
    const waiting = Promise.withResolvers<number>();
    practiceDb.patient.count.mockReturnValue(waiting.promise);
    const running = [summarize(), summarize()];
    await expect(summarize()).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    waiting.resolve(120);
    await Promise.all(running);
    expect(audit.recordUnlessRecent).toHaveBeenCalledTimes(2);
    await expect(summarize()).resolves.toMatchObject({ total: 15 });
  });

  it('keeps the row about the look and gives its place back when counting fails', async () => {
    const { summarize, practiceDb, audit } = setUp();
    for (let n = 0; n < 3; n += 1) {
      practiceDb.$queryRaw.mockRejectedValueOnce(new Error('the database is gone'));
      await expect(summarize()).rejects.toThrow('the database is gone');
    }
    expect(audit.recordUnlessRecent).toHaveBeenCalledTimes(3);
    await expect(summarize()).resolves.toMatchObject({ total: 15 });
  });
});
