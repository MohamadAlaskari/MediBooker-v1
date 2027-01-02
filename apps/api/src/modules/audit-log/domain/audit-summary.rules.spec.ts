import { describe, expect, it } from 'vitest';
import type { PracticeSchedule } from '../../public-practice/domain/open-now.js';
import { AUDIT_CATEGORIES } from './audit-log.rules.js';
import {
  countsByGroup,
  countsByHour,
  countsLists,
  countsOverTime,
  daysAround,
  type DaySpan,
  HOURS_MARGIN_MINUTES,
  multirangeOf,
  openingTimesOf,
  ordinaryTimes,
  spansOf,
  unitOf,
} from './audit-summary.rules.js';

/** Sunday to Thursday, 09:00 to 13:00 and 16:00 to 20:00; closed on 2026-11-30, short on the 1st. */
const RIYADH: PracticeSchedule = {
  timeZone: 'Asia/Riyadh',
  openingHours: [7, 1, 2, 3, 4].flatMap((weekday) => [
    { weekday, opensAt: 540, closesAt: 780 },
    { weekday, opensAt: 960, closesAt: 1200 },
  ]),
  specialDays: [
    { date: '2026-11-30', closed: true, opensAt: null, closesAt: null },
    { date: '2026-12-01', closed: false, opensAt: 480, closesAt: 720 },
  ],
};

/** Monday to Friday, 08:00 to 18:00. */
const BERLIN: PracticeSchedule = {
  timeZone: 'Europe/Berlin',
  openingHours: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: 480, closesAt: 1080 })),
  specialDays: [],
};

/** Every evening in Ramadan, 16:00 to 01:00 of the next day: two openings, one on each day. */
const AT_NIGHT: PracticeSchedule = {
  timeZone: 'Asia/Riyadh',
  openingHours: [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [
    { weekday, opensAt: 960, closesAt: 1440 },
    { weekday, opensAt: 0, closesAt: 60 },
  ]),
  specialDays: [],
};

function days(from: string, to: string): DaySpan {
  return { from: Temporal.PlainDate.from(from), to: Temporal.PlainDate.from(to) };
}

/** On the clock of the practice, without the year: "11-29 08:00 – 11-29 21:00". */
function timesOf(span: DaySpan, schedule: PracticeSchedule): string[] {
  const local = (instant: Temporal.Instant): string =>
    instant
      .toZonedDateTimeISO(schedule.timeZone)
      .toPlainDateTime()
      .toString({ smallestUnit: 'minute' })
      .slice(5)
      .replace('T', ' ');
  return ordinaryTimes(span, schedule).map(({ start, end }) => `${local(start)} – ${local(end)}`);
}

function named(spans: readonly DaySpan[]): string[] {
  return spans.map(({ from, to }) => `${from.toString()}/${to.toString()}`);
}

describe('the columns over time (M03 part 3c, W18)', () => {
  it.each([
    ['2026-12-02', '2026-12-02', 'DAY'],
    ['2026-11-02', '2026-12-02', 'DAY'],
    ['2026-11-01', '2026-12-02', 'WEEK'],
    ['2026-09-02', '2026-12-02', 'WEEK'],
    ['2026-09-01', '2026-12-02', 'MONTH'],
    ['2025-12-03', '2026-12-02', 'MONTH'],
  ] as const)('%s to %s stands in columns of a %s each', (from, to, unit) => {
    expect(unitOf(days(from, to))).toBe(unit);
  });

  it('are the days themselves, the oldest first', () => {
    expect(named(spansOf(days('2026-11-29', '2026-12-02'), 'DAY'))).toEqual([
      '2026-11-29/2026-11-29',
      '2026-11-30/2026-11-30',
      '2026-12-01/2026-12-01',
      '2026-12-02/2026-12-02',
    ]);
  });

  it('are whole weeks counted back from the last day, so only the first may be shorter', () => {
    expect(named(spansOf(days('2026-11-10', '2026-12-02'), 'WEEK'))).toEqual([
      '2026-11-10/2026-11-11',
      '2026-11-12/2026-11-18',
      '2026-11-19/2026-11-25',
      '2026-11-26/2026-12-02',
    ]);
  });

  it('are months of the calendar, cut to the days asked for, also over a new year', () => {
    expect(named(spansOf(days('2026-11-15', '2027-02-03'), 'MONTH'))).toEqual([
      '2026-11-15/2026-11-30',
      '2026-12-01/2026-12-31',
      '2027-01-01/2027-01-31',
      '2027-02-01/2027-02-03',
    ]);
  });

  it('hold what happened on their days, and nothing twice', () => {
    const spans = spansOf(days('2026-11-10', '2026-12-02'), 'WEEK');
    const counts = countsOverTime(spans, [
      { day: '2026-11-10', hour: 9, count: 1 },
      { day: '2026-11-11', hour: 23, count: 2 },
      { day: '2026-11-12', hour: 0, count: 4 },
      { day: '2026-12-02', hour: 8, count: 8 },
      { day: '2026-12-02', hour: 9, count: 16 },
    ]);
    expect(counts).toEqual([3, 4, 0, 24]);
  });
});

describe('the hours of the day', () => {
  it('add every day up, from midnight to midnight', () => {
    const counts = countsByHour([
      { day: '2026-12-01', hour: 0, count: 1 },
      { day: '2026-12-01', hour: 9, count: 5 },
      { day: '2026-12-02', hour: 9, count: 7 },
      { day: '2026-12-02', hour: 23, count: 2 },
    ]);
    expect(counts).toHaveLength(24);
    expect([counts[0], counts[9], counts[10], counts[23]]).toEqual([1, 12, 0, 2]);
  });
});

describe('when the work of the team is ordinary', () => {
  it('runs from an hour before the first opening to an hour after the last closing of a day', () => {
    expect(HOURS_MARGIN_MINUTES).toBe(60);
    // Sunday in Riyadh, 09:00 to 20:00; the midday break ends nothing. Closed the day before and after.
    expect(timesOf(days('2026-11-29', '2026-11-29'), RIYADH)).toEqual([
      '11-29 08:00 – 11-29 21:00',
    ]);
  });

  it('follows the special days, and leaves out a day without hours', () => {
    // Friday and Saturday, closed on Monday the 30th, 08:00 to 12:00 on Tuesday the 1st. The
    // Thursday before and the Wednesday after stand around them.
    expect(timesOf(days('2026-11-27', '2026-12-01'), RIYADH)).toEqual([
      '11-26 08:00 – 11-26 21:00',
      '11-29 08:00 – 11-29 21:00',
      '12-01 07:00 – 12-01 13:00',
      '12-02 08:00 – 12-02 21:00',
    ]);
  });

  it("keeps to the practice's clock over a change to summer time", () => {
    // The clocks of Berlin go forward on Sunday, 28 March 2027.
    const times = ordinaryTimes(days('2027-03-26', '2027-03-29'), BERLIN);
    expect(times.map(({ start }) => start.toString())).toEqual([
      '2027-03-25T06:00:00Z',
      '2027-03-26T06:00:00Z',
      '2027-03-29T05:00:00Z',
      '2027-03-30T05:00:00Z',
    ]);
  });

  it('takes hours past midnight for one time of work, and the morning after them for none', () => {
    expect(timesOf(days('2027-02-10', '2027-02-10'), AT_NIGHT)).toEqual([
      // Since the midnight before the day around it: what was before that, no question is about.
      '02-08 23:00 – 02-09 02:00',
      '02-09 15:00 – 02-10 02:00',
      '02-10 15:00 – 02-11 02:00',
      '02-11 15:00 – 02-12 01:00',
    ]);
  });

  it('says the same of a moment after midnight, whether the day before is asked for or not', () => {
    const schedule = { ...BERLIN, openingHours: [{ weekday: 1, opensAt: 480, closesAt: 1440 }] };
    const monday = '11-30 07:00 – 12-01 01:00';
    expect(timesOf(days('2026-11-30', '2026-12-01'), schedule)).toContain(monday);
    expect(timesOf(days('2026-12-01', '2026-12-01'), schedule)).toEqual([monday]);
  });

  it('ends with a closing of more than five hours: that is no break', () => {
    const withBreak = (opensAgainAt: number): PracticeSchedule => ({
      ...BERLIN,
      openingHours: [
        { weekday: 1, opensAt: 1260, closesAt: 1320 },
        { weekday: 1, opensAt: 420, closesAt: 480 },
        { weekday: 2, opensAt: 480, closesAt: 720 },
        { weekday: 2, opensAt: opensAgainAt, closesAt: 1200 },
      ],
    });
    // Monday 07:00 to 08:00 and 21:00 to 22:00; Tuesday 08:00 to 12:00 and from 17:00 or 17:01 on.
    expect(timesOf(days('2026-11-30', '2026-12-01'), withBreak(1020))).toEqual([
      '11-30 06:00 – 11-30 09:00',
      '11-30 20:00 – 11-30 23:00',
      '12-01 07:00 – 12-01 21:00',
    ]);
    expect(timesOf(days('2026-12-01', '2026-12-01'), withBreak(1021)).slice(-2)).toEqual([
      '12-01 07:00 – 12-01 13:00',
      '12-01 16:01 – 12-01 21:00',
    ]);
  });

  it('takes hours that overlap for one time', () => {
    const schedule = {
      ...BERLIN,
      openingHours: [
        { weekday: 1, opensAt: 480, closesAt: 1080 },
        { weekday: 1, opensAt: 540, closesAt: 720 },
      ],
    };
    expect(timesOf(days('2026-11-30', '2026-11-30'), schedule)).toEqual([
      '11-30 07:00 – 11-30 19:00',
    ]);
  });

  it('is one value for the query', () => {
    expect(multirangeOf([])).toBe('{}');
    expect(multirangeOf(ordinaryTimes(days('2026-11-28', '2026-11-29'), RIYADH))).toBe(
      '{[2026-11-29T05:00:00Z,2026-11-29T18:00:00Z)}',
    );
    expect(multirangeOf(ordinaryTimes(days('2026-11-30', '2026-11-30'), RIYADH))).toBe(
      '{[2026-11-29T05:00:00Z,2026-11-29T18:00:00Z),[2026-12-01T04:00:00Z,2026-12-01T10:00:00Z)}',
    );
  });

  it('needs to know the days beside those asked for', () => {
    expect(named([daysAround(days('2026-12-01', '2026-12-31'))])).toEqual([
      '2026-11-30/2027-01-01',
    ]);
  });
});

describe('the opening hours behind the diagram of the day', () => {
  it('run from the earliest opening to the latest closing of these days alone', () => {
    expect(openingTimesOf(days('2026-11-29', '2026-12-01'), RIYADH)).toEqual([
      { opensAt: 480, closesAt: 1200 },
    ]);
    expect(openingTimesOf(days('2026-12-01', '2026-12-01'), RIYADH)).toEqual([
      { opensAt: 480, closesAt: 720 },
    ]);
  });

  it('are two for hours past midnight, and not the whole day', () => {
    expect(openingTimesOf(days('2027-02-10', '2027-02-16'), AT_NIGHT)).toEqual([
      { opensAt: 0, closesAt: 60 },
      { opensAt: 960, closesAt: 1440 },
    ]);
  });

  it('are none while the practice was closed on all of them', () => {
    expect(openingTimesOf(days('2026-11-27', '2026-11-28'), RIYADH)).toEqual([]);
  });
});

describe('what lists showed', () => {
  it('counts for support and outside the opening hours alone', () => {
    expect(countsLists({})).toBe(false);
    expect(countsLists({ support: false, highlight: 'RECORDS_OPENED' })).toBe(false);
    expect(countsLists({ support: true })).toBe(true);
    expect(countsLists({ highlight: 'OUTSIDE_HOURS' })).toBe(true);
  });
});

describe('the groups', () => {
  it('stand in the order of the filter, each with all its actions', () => {
    const groups = countsByGroup([
      { action: 'patient.read', count: 5 },
      { action: 'patient.update', count: 2 },
      { action: 'slot.block', count: 1 },
    ]);
    expect(groups.map(({ category }) => category)).toEqual(AUDIT_CATEGORIES);
    expect(groups.filter(({ count }) => count > 0)).toEqual([
      { category: 'PATIENT', count: 7 },
      { category: 'SCHEDULE', count: 1 },
    ]);
  });

  it('say what no group names, so that they add up to all of it', () => {
    const groups = countsByGroup([
      { action: 'something.new', count: 3 },
      { action: 'something.else', count: 1 },
    ]);
    expect(groups.at(-1)).toEqual({ category: null, count: 4 });
  });
});
