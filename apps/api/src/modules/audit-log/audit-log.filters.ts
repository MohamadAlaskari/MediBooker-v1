import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { DomainException } from '../../common/errors/domain.exception.js';
import { FIELD_ERROR_MESSAGES } from '../../common/errors/field-error-codes.js';
import { auditActorOf } from '../../common/security/platform-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbDateOf, dbInstantOf, plainDateOf } from '../../common/time/convert.js';
import { Prisma } from '../../generated/practice/client.js';
import { dateOfInput } from '../appointments/desk-rows.js';
import { dayOf } from '../appointments/domain/desk.rules.js';
import type { PracticeSchedule } from '../public-practice/domain/open-now.js';
import { dayRange, type InstantRange } from '../scheduling/domain/slots.rules.js';
import type { AuditLogFilterDto } from './audit-log.dto.js';
import {
  type AuditHighlight,
  DEFAULT_AUDIT_DAYS,
  EXPORT_ACTIONS,
  MAX_AUDIT_DAYS,
  PATIENT_SELF_ACTIONS,
  prefixesOf,
  RECORDS_OPENED_ACTIONS,
  SUPPORT_GRANT_ACTIONS,
} from './domain/audit-log.rules.js';
import {
  daysAround,
  type DaySpan,
  multirangeOf,
  ordinaryTimes,
} from './domain/audit-summary.rules.js';

/** The fields of the filter alone: the summary asks again with one of them left out. */
export type AuditFilter = Pick<AuditLogFilterDto, keyof AuditLogFilterDto>;

/** The days a question is about, and today, on the practice's calendar. */
export interface AuditDays extends DaySpan {
  readonly today: Temporal.PlainDate;
}

/** What a question needs to know of the practice. */
export interface AuditScope {
  readonly days: AuditDays;
  /** From the start of the first day to the end of the last. */
  readonly range: InstantRange;
  readonly timeZone: string;
  /** When the team's work is ordinary, a `tstzmultirange`; null without any opening hours. */
  readonly ordinary: string | null;
}

/** The rows a question is about, called `e` in its query: `FROM ${from} WHERE ${where}`. */
export interface AuditRows {
  readonly from: Prisma.Sql;
  readonly where: Prisma.Sql;
}

/**
 * What a list showed is not asked for. The two names stand in the query itself, as in the index of
 * everything else (`audit_events_without_lists_idx`): with parameters it would not be used. They are
 * `LIST_ACTIONS`; a test on the real database keeps the three alike.
 */
export const WITHOUT_LISTS = Prisma.sql`e.action NOT IN ('appointment.list', 'patient.list')`;
export const ONLY_LISTS = Prisma.sql`e.action IN ('appointment.list', 'patient.list')`;

/** What people from support did, without the steps of the practice about them (ADR 0005 §9.4). */
const BY_SUPPORT = Prisma.sql`e.support AND e.action <> ALL(${[...SUPPORT_GRANT_ACTIONS]}::text[])`;

const EVERY_ROW = Prisma.sql`audit_events e`;

/**
 * The rows of the times at which the practice was closed. They are few among all those of a year, so
 * they are read by their time: otherwise every name in every list would be looked at for them.
 */
function rowsOutside(range: InstantRange, ordinary: string): Prisma.Sql {
  return Prisma.sql`unnest(${multirangeOf([range])}::tstzmultirange - ${ordinary}::tstzmultirange)
      AS closed(during)
    JOIN audit_events e ON e.at >= lower(closed.during) AND e.at < upper(closed.during)`;
}

/** The entries of one figure of the summary. */
export function highlightOf(highlight: AuditHighlight, ordinary: string | null): Prisma.Sql {
  switch (highlight) {
    case 'RECORDS_OPENED':
      return Prisma.sql`e.action = ANY(${[...RECORDS_OPENED_ACTIONS]}::text[])`;
    case 'EXPORTS':
      return Prisma.sql`e.action = ANY(${[...EXPORT_ACTIONS]}::text[])`;
    case 'OUTSIDE_HOURS':
      // Without opening hours nothing is outside them. A patient books whenever they like.
      return ordinary === null
        ? Prisma.sql`FALSE`
        : Prisma.sql`starts_with(e.actor, 'user:')
            AND e.action <> ALL(${[...PATIENT_SELF_ACTIONS]}::text[])
            AND NOT (e.at <@ ${ordinary}::tstzmultirange)`;
  }
}

/** What a question knows of the practice's hours; without a schedule, nothing is outside them. */
export function scopeOf(
  days: AuditDays,
  timeZone: string,
  schedule: PracticeSchedule | null,
): AuditScope {
  return {
    days,
    range: { start: dayRange(days.from, timeZone).start, end: dayRange(days.to, timeZone).end },
    timeZone,
    ordinary: schedule === null ? null : multirangeOf(ordinaryTimes(days, schedule)),
  };
}

function refused(field: string): DomainException {
  return new DomainException('VALIDATION_FAILED', {
    fieldErrors: [{ field, code: 'INVALID_VALUE', message: FIELD_ERROR_MESSAGES.INVALID_VALUE }],
  });
}

/** What the audit log is narrowed to, for its pages, its export and its summary alike (W18, D18). */
@Injectable()
export class AuditLogFilters {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly clock: Clock,
  ) {}

  /** The days asked for, on the practice's calendar; without them, the last week. */
  daysOf({ from, to }: Pick<AuditFilter, 'from' | 'to'>, timeZone: string): AuditDays {
    const today = dayOf(this.clock.now(), timeZone);
    const last = to === undefined ? today : dateOfInput(to, 'to');
    const first =
      from === undefined
        ? last.subtract({ days: DEFAULT_AUDIT_DAYS - 1 })
        : dateOfInput(from, 'from');
    const span = first.until(last, { largestUnit: 'days' }).days;
    if (span < 0 || span >= MAX_AUDIT_DAYS) throw refused('to');
    return { from: first, to: last, today };
  }

  /** The hours the practice is open on these days, as it has them now; null while it has none. */
  async scheduleOf(days: DaySpan, timeZone: string): Promise<PracticeSchedule | null> {
    const db = this.txHost.tx;
    const openingHours = await db.openingHours.findMany({
      select: { weekday: true, opensAt: true, closesAt: true },
    });
    if (openingHours.length === 0) return null;
    const { from, to } = daysAround(days);
    const specialDays = await db.specialDay.findMany({
      where: { date: { gte: dbDateOf(from), lte: dbDateOf(to) } },
      select: { date: true, closed: true, opensAt: true, closesAt: true },
    });
    return {
      timeZone,
      openingHours,
      specialDays: specialDays.map((day) => ({ ...day, date: plainDateOf(day.date).toString() })),
    };
  }

  /** What the filter needs: the opening hours are only read for what is outside them. */
  async scopeOf(filter: AuditFilter, timeZone: string): Promise<AuditScope> {
    const days = this.daysOf(filter, timeZone);
    const schedule =
      filter.highlight === 'OUTSIDE_HOURS' ? await this.scheduleOf(days, timeZone) : null;
    return scopeOf(days, timeZone, schedule);
  }

  /** The rows of the log; undefined when the person named is no member, whose log is empty. */
  async rowsOf(
    filter: AuditFilter,
    { range, timeZone, ordinary }: AuditScope,
  ): Promise<AuditRows | undefined> {
    const { highlight, hour, personId } = filter;
    // The log protects the patients' data: it gives no figure and no hour of one person (RT-106).
    if (personId !== undefined && (highlight !== undefined || hour !== undefined)) {
      throw refused('personId');
    }
    const parts = [
      Prisma.sql`e.at >= ${dbInstantOf(range.start)}`,
      Prisma.sql`e.at < ${dbInstantOf(range.end)}`,
    ];
    // A record opened and an export are never in a list: saying so lets the smaller index answer.
    if (filter.withoutLists === true || highlight === 'RECORDS_OPENED' || highlight === 'EXPORTS') {
      parts.push(WITHOUT_LISTS);
    }
    if (personId !== undefined) {
      const member = await this.txHost.tx.membership.findUnique({
        where: { id: personId.toLowerCase() },
        select: { userId: true },
      });
      if (member === null) return undefined;
      parts.push(Prisma.sql`e.actor = ${auditActorOf(member.userId)}`);
    }
    if (filter.patientId !== undefined) {
      const patientId = filter.patientId.toLowerCase();
      // The patient, and their appointments: a reschedule's cancelled one too.
      parts.push(Prisma.sql`(e.subject_id = ${patientId}::uuid OR e.subject_id IN (
        SELECT a.id FROM appointments a WHERE a.patient_id = ${patientId}::uuid))`);
    }
    if (filter.support === true) parts.push(BY_SUPPORT);
    if (filter.category !== undefined) {
      const prefixes = prefixesOf(filter.category).map(
        (prefix) => Prisma.sql`starts_with(e.action, ${prefix})`,
      );
      parts.push(Prisma.sql`(${Prisma.join(prefixes, ' OR ')})`);
    }
    if (highlight !== undefined) parts.push(highlightOf(highlight, ordinary));
    if (hour !== undefined) {
      parts.push(Prisma.sql`extract(hour FROM e.at AT TIME ZONE ${timeZone}) = ${hour}`);
    }
    return {
      from:
        highlight === 'OUTSIDE_HOURS' && ordinary !== null
          ? rowsOutside(range, ordinary)
          : EVERY_ROW,
      where: Prisma.join(parts, ' AND '),
    };
  }
}
