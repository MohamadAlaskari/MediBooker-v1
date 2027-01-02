import {
  hoursOn,
  instantAt,
  type DayHours,
  type PracticeSchedule,
} from '../../public-practice/domain/open-now.js';
import type { InstantRange } from '../../scheduling/domain/slots.rules.js';
import {
  AUDIT_CATEGORIES,
  type AuditCategory,
  type AuditHighlight,
  categoryOf,
} from './audit-log.rules.js';

/**
 * The figures and diagrams above the audit log (M03 part 3c, W18): which days stand together in one
 * column, and when the team's work is out of the ordinary. Pure: the days and the opening hours come
 * from the service. Nothing here counts what one person of the team did (RT-106).
 */

/** What one column over time stands for. */
export const SUMMARY_UNITS = ['DAY', 'WEEK', 'MONTH'] as const;

export type SummaryUnit = (typeof SUMMARY_UNITS)[number];

/** As many columns of a day each as can still be read, and a quarter in weeks. */
const MAX_DAYS_BY_DAY = 31;
const MAX_DAYS_BY_WEEK = 92;
const DAYS_PER_WEEK = 7;

/** Days of the practice's calendar, both included. */
export interface DaySpan {
  readonly from: Temporal.PlainDate;
  readonly to: Temporal.PlainDate;
}

export function unitOf({ from, to }: DaySpan): SummaryUnit {
  const days = from.until(to, { largestUnit: 'days' }).days + 1;
  if (days <= MAX_DAYS_BY_DAY) return 'DAY';
  return days <= MAX_DAYS_BY_WEEK ? 'WEEK' : 'MONTH';
}

function firstDayOf(last: Temporal.PlainDate, unit: SummaryUnit): Temporal.PlainDate {
  if (unit === 'DAY') return last;
  return unit === 'WEEK' ? last.subtract({ days: DAYS_PER_WEEK - 1 }) : last.with({ day: 1 });
}

/**
 * The columns over time, the oldest first: together exactly the days asked for. Counted back from
 * the last day, so that the newest week is a whole one; the first week or month may be shorter.
 */
export function spansOf(days: DaySpan, unit: SummaryUnit): readonly DaySpan[] {
  const spans: DaySpan[] = [];
  for (let to = days.to; Temporal.PlainDate.compare(to, days.from) >= 0;) {
    const first = firstDayOf(to, unit);
    const from = Temporal.PlainDate.compare(first, days.from) < 0 ? days.from : first;
    spans.push({ from, to });
    to = from.subtract({ days: 1 });
  }
  return spans.reverse();
}

/** So long before an opening and after a closing, work at the practice is ordinary. */
export const HOURS_MARGIN_MINUTES = 60;

/** So long a break does not end the work of a day, at midday and in the hot hours. */
const MAX_BREAK_MINUTES = 300;
const MINUTE_MS = 60_000;

/** From and to, in minutes of a day or in milliseconds of the time. */
interface Stretch {
  readonly start: number;
  readonly end: number;
}

/** The stretches in their order, and as one those that overlap or are at most `gap` apart. */
function joined(stretches: readonly Stretch[], gap: number): readonly Stretch[] {
  const result: Stretch[] = [];
  for (const { start, end } of stretches.toSorted((a, b) => a.start - b.start)) {
    const last = result.at(-1);
    if (last !== undefined && start - last.end <= gap) {
      result.splice(-1, 1, { start: last.start, end: Math.max(last.end, end) });
    } else {
      result.push({ start, end });
    }
  }
  return result;
}

/** Each opening of these days, in minutes of its day. */
function openingsOf(
  { from, to }: DaySpan,
  schedule: PracticeSchedule,
): readonly (Stretch & { readonly date: Temporal.PlainDate })[] {
  const specialDays = new Map(schedule.specialDays.map((day) => [day.date, day]));
  const openings: (Stretch & { readonly date: Temporal.PlainDate })[] = [];
  for (let date = from; Temporal.PlainDate.compare(date, to) <= 0; date = date.add({ days: 1 })) {
    for (const { opensAt, closesAt } of hoursOn(date, schedule, specialDays)) {
      openings.push({ date, start: opensAt, end: closesAt });
    }
  }
  return openings;
}

/** The days a question about opening hours has to know: also those beside the ones asked for. */
export function daysAround({ from, to }: DaySpan): DaySpan {
  return { from: from.subtract({ days: 1 }), to: to.add({ days: 1 }) };
}

/**
 * When the team's work is ordinary: from an hour before an opening to an hour after the closing, and
 * in a break of at most five hours. Hours past midnight are two openings, one on each day, and one
 * time of work; the days around are in it, because whoever closes at midnight leaves after it. A day
 * the practice is closed has no such time.
 */
export function ordinaryTimes(days: DaySpan, schedule: PracticeSchedule): readonly InstantRange[] {
  const open = openingsOf(daysAround(days), schedule).map(({ date, start, end }) => ({
    start: instantAt(date, start, schedule.timeZone).epochMilliseconds,
    end: instantAt(date, end, schedule.timeZone).epochMilliseconds,
  }));
  const margin = HOURS_MARGIN_MINUTES * MINUTE_MS;
  return joined(open, MAX_BREAK_MINUTES * MINUTE_MS).map(({ start, end }) => ({
    start: Temporal.Instant.fromEpochMilliseconds(start - margin),
    end: Temporal.Instant.fromEpochMilliseconds(end + margin),
  }));
}

/**
 * The times of the day at which the practice is open on any of these days, breaks included: one, or
 * two for hours past midnight, or none when it was closed on all of them.
 */
export function openingTimesOf(days: DaySpan, schedule: PracticeSchedule): readonly DayHours[] {
  return joined(openingsOf(days, schedule), MAX_BREAK_MINUTES).map(({ start, end }) => ({
    opensAt: start,
    closesAt: end,
  }));
}

/**
 * Whether the summary counts what lists showed: for support, and for what was done outside the
 * opening hours. There it is what practice management looks for, and there are few such rows.
 * Otherwise the rows of every list would cover everything else.
 */
export function countsLists({
  support,
  highlight,
}: {
  readonly support?: boolean | undefined;
  readonly highlight?: AuditHighlight | undefined;
}): boolean {
  return support === true || highlight === 'OUTSIDE_HOURS';
}

/** The ranges as one value of the type `tstzmultirange`: a query asks about all of them at once. */
export function multirangeOf(ranges: readonly InstantRange[]): string {
  return `{${ranges.map(({ start, end }) => `[${start.toString()},${end.toString()})`).join(',')}}`;
}

/** How many entries one hour of one day holds, on the practice's clock. */
export interface HourCount {
  /** ISO date. */
  readonly day: string;
  /** 0 to 23. */
  readonly hour: number;
  readonly count: number;
}

/** How many entries each column over time holds. */
export function countsOverTime(
  spans: readonly DaySpan[],
  hours: readonly HourCount[],
): readonly number[] {
  return spans.map((span) => {
    const from = span.from.toString();
    const to = span.to.toString();
    // ISO dates are in the order of time as text too.
    return hours.reduce((sum, { day, count }) => (day >= from && day <= to ? sum + count : sum), 0);
  });
}

const HOURS_PER_DAY = 24;

/** How many entries each hour of the day holds, over all the days: 24 of them, from midnight on. */
export function countsByHour(hours: readonly HourCount[]): readonly number[] {
  return Array.from({ length: HOURS_PER_DAY }, (_, hour) =>
    hours.reduce((sum, entry) => (entry.hour === hour ? sum + entry.count : sum), 0),
  );
}

export interface ActionCount {
  readonly action: string;
  readonly count: number;
}

export interface GroupCount {
  /** Null for actions that no group names, which the log still shows. */
  readonly category: AuditCategory | null;
  readonly count: number;
}

/** How many entries each group holds, in the order of the filter; what has no group only if any. */
export function countsByGroup(actions: readonly ActionCount[]): readonly GroupCount[] {
  const counts = new Map<AuditCategory | null, number>(
    AUDIT_CATEGORIES.map((category) => [category, 0]),
  );
  for (const { action, count } of actions) {
    const category = categoryOf(action);
    counts.set(category, (counts.get(category) ?? 0) + count);
  }
  return [...counts].map(([category, count]) => ({ category, count }));
}
