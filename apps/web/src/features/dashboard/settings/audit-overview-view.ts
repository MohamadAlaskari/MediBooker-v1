import type {
  AuditOpenHoursDto,
  AuditSummaryDto,
  AuditSummaryDtoUnit,
} from '@medibooker/api-client';
import type { Density } from '@/components/ui/chart-scale';
import type { DayRange } from './audit-log-view';

/** The two ways to see when something happened: day after day, or at which time of the day. */
export const CHART_VIEWS = ['DAYS', 'HOURS'] as const;
export type ChartView = (typeof CHART_VIEWS)[number];

/** One day has no course over time: it shows its hours, whatever was chosen. */
export function viewOf(chosen: ChartView, { from, to }: DayRange): ChartView {
  return from === to ? 'HOURS' : chosen;
}

const A_WEEK = 7;
const TWO_WEEKS = 14;

/** Under every how many columns a label has room, in the longest of the languages. */
export function densityOf(unit: AuditSummaryDtoUnit | 'HOUR', columns: number): Density {
  if (unit === 'HOUR') return { wide: 3, phone: 6 };
  if (unit === 'DAY' && columns > TWO_WEEKS) return { wide: 5, phone: 10 };
  if (unit === 'WEEK') return columns > A_WEEK ? { wide: 2, phone: 4 } : { wide: 1, phone: 2 };
  if (columns <= A_WEEK) return { wide: 1, phone: 1 };
  return { wide: 1, phone: 3 };
}

/** An hour of the day as a wall-clock time, for `practiceFormat.clock`. */
export function clockOfHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

const MINUTES_PER_DAY = 1440;

function shareOfDay(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number);
  return (hours * 60 + minutes) / MINUTES_PER_DAY;
}

/** Where on the 24 columns of a day the practice is open, as shares of their width. */
export function bandsOf(
  hours: readonly AuditOpenHoursDto[],
): readonly { readonly from: number; readonly to: number }[] {
  return hours.map(({ opensAt, closesAt }) => ({
    from: shareOfDay(opensAt),
    to: shareOfDay(closesAt),
  }));
}

/**
 * Whether there is nothing at all to give an overview of. The diagrams can be empty while a figure
 * is not: what lists showed to support, or at night, counts there alone.
 */
export function isBlank({
  total,
  recordsOpened,
  exports,
  outsideHours,
  outsideHoursInLists,
  support,
}: Pick<
  AuditSummaryDto,
  'total' | 'recordsOpened' | 'exports' | 'outsideHours' | 'outsideHoursInLists' | 'support'
>): boolean {
  return [
    total,
    recordsOpened.times,
    exports,
    outsideHours ?? 0,
    outsideHoursInLists ?? 0,
    support,
  ].every((count) => count === 0);
}
