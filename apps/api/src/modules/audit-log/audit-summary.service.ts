import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { Prisma } from '../../generated/practice/client.js';
import { iso } from '../appointments/desk-rows.js';
import { clockOf } from '../public-practice/public-practice.mapper.js';
import type { AuditSummaryDto, AuditSummaryFilterDto } from './audit-log.dto.js';
import {
  AuditLogFilters,
  type AuditFilter,
  type AuditRows,
  type AuditScope,
  highlightOf,
  ONLY_LISTS,
  scopeOf,
  WITHOUT_LISTS,
} from './audit-log.filters.js';
import { AuditLogLimit } from './audit-log.limit.js';
import {
  AUDIT_LOG_AUDIT,
  HOURS_CHANGED_ACTIONS,
  READ_AUDIT_MINUTES,
  RECORD_OPENED_ACTION,
} from './domain/audit-log.rules.js';
import {
  type ActionCount,
  countsByGroup,
  countsByHour,
  countsLists,
  countsOverTime,
  type HourCount,
  openingTimesOf,
  spansOf,
  unitOf,
} from './domain/audit-summary.rules.js';

/** What the summary is narrowed to: never to a person of the team. */
type SummaryFilter = Pick<AuditSummaryFilterDto, keyof AuditSummaryFilterDto>;

interface FigureRow {
  readonly recordPatients: number;
  readonly recordTimes: number;
  readonly exports: number;
  readonly outsideHours: number;
}

const NO_FIGURES: FigureRow = { recordPatients: 0, recordTimes: 0, exports: 0, outsideHours: 0 };

/** No rows at all: what a filter of nobody's would find, which a summary never has. */
const NO_ROWS: AuditRows = { from: Prisma.sql`audit_events e`, where: Prisma.sql`FALSE` };

/**
 * The figures and diagrams above the audit log (M03 part 3c, W18), for practice management: how
 * much happened, when, and of which kind. It counts the same entries as the log narrowed the same
 * way. What lists showed it counts only for support and outside the opening hours (`countsLists`),
 * and for the time outside them also as a number of its own, so that nobody reads through a list at
 * night unseen. It cannot be asked about one person of the team: the log protects the patients' data
 * and does not measure work (RT-106). Each figure and each diagram leaves its own filter out, so
 * that it says what choosing it would show.
 */
@Injectable()
export class AuditSummary {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly filters: AuditLogFilters,
    private readonly audit: PracticeAudit,
    private readonly limit: AuditLogLimit,
    private readonly cls: ClsService<RequestContext>,
  ) {}

  summarize(actor: Actor, filter: SummaryFilter, ip: string | undefined): Promise<AuditSummaryDto> {
    return this.limit.run(() => this.summaryOf(actor, filter, ip));
  }

  private async summaryOf(
    { userId }: Actor,
    filter: SummaryFilter,
    ip: string | undefined,
  ): Promise<AuditSummaryDto> {
    const { practice } = requirePracticeContext(this.cls);
    const settings = await this.txHost.tx.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { timeZone: true, numberingSystem: true, hourCycle: true },
    });
    const { timeZone } = settings;
    const days = this.filters.daysOf(filter, timeZone);
    const schedule = await this.filters.scheduleOf(days, timeZone);
    const scope = scopeOf(days, timeZone, schedule);
    // As the log's own pages: before it is read, so that this look is in what it shows.
    await this.audit.recordUnlessRecent({
      userId,
      action: AUDIT_LOG_AUDIT.read,
      subjectId: filter.patientId?.toLowerCase() ?? null,
      ipHash: await this.audit.ipHashOf(practice.id, ip),
      minutes: READ_AUDIT_MINUTES,
    });
    const counted: AuditFilter = { ...filter, withoutLists: !countsLists(filter) };
    const hours = await this.hoursOf(counted, scope);
    const actions = await this.actionsOf(counted, scope);
    const figures = await this.figuresOf(filter, scope);
    const outsideHoursInLists = await this.outsideInListsOf(filter, scope);
    const support = await this.supportOf(filter, scope);
    const hoursChangedAt = await this.hoursChangedAt(scope);
    const ofPatients = await this.txHost.tx.patient.count();
    const unit = unitOf(days);
    const spans = spansOf(days, unit);
    const shown =
      filter.hour === undefined ? hours : hours.filter(({ hour }) => hour === filter.hour);
    const counts = countsOverTime(spans, shown);
    return {
      from: days.from.toString(),
      to: days.to.toString(),
      today: days.today.toString(),
      total: counts.reduce((sum, count) => sum + count, 0),
      unit,
      overTime: spans.map(({ from, to }, index) => ({
        from: from.toString(),
        to: to.toString(),
        count: counts[index] ?? 0,
      })),
      byHour: countsByHour(hours),
      groups: countsByGroup(actions),
      recordsOpened: {
        patients: figures.recordPatients,
        times: figures.recordTimes,
        ofPatients,
      },
      exports: figures.exports,
      outsideHours: schedule === null ? null : figures.outsideHours,
      outsideHoursInLists,
      support,
      openHours:
        schedule === null
          ? []
          : openingTimesOf(days, schedule).map(({ opensAt, closesAt }) => ({
              opensAt: clockOf(opensAt),
              closesAt: clockOf(closesAt),
            })),
      hoursChangedAt,
      ...settings,
    };
  }

  /** Per day and hour of the practice's clock, at every hour: both diagrams over time add them up. */
  private async hoursOf(filter: AuditFilter, scope: AuditScope): Promise<readonly HourCount[]> {
    const { timeZone } = scope;
    const { from, where } = await this.rowsOf({ ...filter, hour: undefined }, scope);
    return this.txHost.tx.$queryRaw<HourCount[]>`
      SELECT to_char(e.at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
             extract(hour FROM e.at AT TIME ZONE ${timeZone})::int AS hour,
             count(*)::int AS count
      FROM ${from}
      WHERE ${where}
      GROUP BY 1, 2`;
  }

  /** Per action, of every group. */
  private async actionsOf(filter: AuditFilter, scope: AuditScope): Promise<readonly ActionCount[]> {
    const { from, where } = await this.rowsOf({ ...filter, category: undefined }, scope);
    return this.txHost.tx.$queryRaw<ActionCount[]>`
      SELECT e.action, count(*)::int AS count
      FROM ${from}
      WHERE ${where}
      GROUP BY 1`;
  }

  /** What each figure would show if it were the one chosen, without what lists showed. */
  private async figuresOf(filter: SummaryFilter, scope: AuditScope): Promise<FigureRow> {
    const opened = highlightOf('RECORDS_OPENED', scope.ordinary);
    const { from, where } = await this.rowsOf(
      { ...filter, highlight: undefined, withoutLists: true },
      scope,
    );
    // An appointment that was opened counts for its patient, beside the patient's own record.
    const [figures] = await this.txHost.tx.$queryRaw<FigureRow[]>`
      SELECT count(DISTINCT CASE WHEN e.action = ${RECORD_OPENED_ACTION} THEN e.subject_id
                                 ELSE a.patient_id END) FILTER (WHERE ${opened})::int
               AS "recordPatients",
             count(*) FILTER (WHERE ${opened})::int AS "recordTimes",
             count(*) FILTER (WHERE ${highlightOf('EXPORTS', scope.ordinary)})::int AS "exports",
             count(*) FILTER (WHERE ${highlightOf('OUTSIDE_HOURS', scope.ordinary)})::int
               AS "outsideHours"
      FROM ${from}
      LEFT JOIN appointments a ON a.id = e.subject_id
      WHERE ${where}`;
    return figures ?? NO_FIGURES;
  }

  /** What lists showed the team outside the opening hours; null while there are none. */
  private async outsideInListsOf(filter: SummaryFilter, scope: AuditScope): Promise<number | null> {
    if (scope.ordinary === null) return null;
    const rows = await this.rowsOf({ ...filter, highlight: 'OUTSIDE_HOURS' }, scope);
    return this.countOf({ ...rows, where: Prisma.sql`${rows.where} AND ${ONLY_LISTS}` });
  }

  /** All that support did, also what lists showed it; it goes with any of the other figures. */
  private async supportOf(filter: SummaryFilter, scope: AuditScope): Promise<number> {
    return this.countOf(await this.rowsOf({ ...filter, support: true }, scope));
  }

  /**
   * When the opening hours or a special day last changed since the first of these days: every day is
   * measured by the hours as they are now, and whoever reads the figures should know it.
   */
  private async hoursChangedAt({ range }: AuditScope): Promise<string | null> {
    const [change] = await this.txHost.tx.$queryRaw<{ readonly at: Date | null }[]>`
      SELECT max(e.at) AS at
      FROM audit_events e
      WHERE e.at >= ${dbInstantOf(range.start)} AND ${WITHOUT_LISTS}
        AND e.action = ANY(${[...HOURS_CHANGED_ACTIONS]}::text[])`;
    return iso(change?.at ?? null);
  }

  private async countOf({ from, where }: AuditRows): Promise<number> {
    const [row] = await this.txHost.tx.$queryRaw<{ readonly count: number }[]>`
      SELECT count(*)::int AS count FROM ${from} WHERE ${where}`;
    return row?.count ?? 0;
  }

  /** Never undefined: no one of the team is named. */
  private async rowsOf(filter: AuditFilter, scope: AuditScope): Promise<AuditRows> {
    return (await this.filters.rowsOf(filter, scope)) ?? NO_ROWS;
  }
}
