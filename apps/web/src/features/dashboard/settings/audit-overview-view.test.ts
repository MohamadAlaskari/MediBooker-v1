import { describe, expect, it } from 'vitest';
import { bandsOf, clockOfHour, densityOf, isBlank, viewOf } from './audit-overview-view';

describe('the diagram of the audit log', () => {
  it('shows the hours of a single day, which has no course over time', () => {
    const day = { from: '2026-11-29', to: '2026-11-29' };
    expect(viewOf('DAYS', day)).toBe('HOURS');
    expect(viewOf('DAYS', { ...day, to: '2026-11-30' })).toBe('DAYS');
    expect(viewOf('HOURS', { ...day, to: '2026-11-30' })).toBe('HOURS');
  });

  it('labels as many columns as have room, fewer on a phone', () => {
    expect(densityOf('DAY', 7)).toEqual({ wide: 1, phone: 1 });
    expect(densityOf('DAY', 14)).toEqual({ wide: 1, phone: 3 });
    expect(densityOf('DAY', 30)).toEqual({ wide: 5, phone: 10 });
    expect(densityOf('WEEK', 5)).toEqual({ wide: 1, phone: 2 });
    expect(densityOf('WEEK', 13)).toEqual({ wide: 2, phone: 4 });
    expect(densityOf('MONTH', 4)).toEqual({ wide: 1, phone: 1 });
    expect(densityOf('MONTH', 13)).toEqual({ wide: 1, phone: 3 });
    expect(densityOf('HOUR', 24)).toEqual({ wide: 3, phone: 6 });
  });

  it('says where on a day the practice is open', () => {
    expect(bandsOf([{ opensAt: '09:00', closesAt: '20:00' }])).toEqual([
      { from: 9 / 24, to: 20 / 24 },
    ]);
    // Hours past midnight stand at both ends of the day.
    expect(
      bandsOf([
        { opensAt: '00:00', closesAt: '01:00' },
        { opensAt: '19:30', closesAt: '24:00' },
      ]),
    ).toEqual([
      { from: 0, to: 1 / 24 },
      { from: 19.5 / 24, to: 1 },
    ]);
    expect(bandsOf([])).toEqual([]);
  });

  it('gives an overview as long as any figure counts something', () => {
    const nothing = {
      total: 0,
      recordsOpened: { patients: 0, times: 0, ofPatients: 120 },
      exports: 0,
      outsideHours: 0,
      outsideHoursInLists: 0,
      support: 0,
    };
    expect(isBlank(nothing)).toBe(true);
    expect(isBlank({ ...nothing, outsideHours: null, outsideHoursInLists: null })).toBe(true);
    expect(isBlank({ ...nothing, total: 1 })).toBe(false);
    // What lists showed to support, or at night, is in no diagram.
    expect(isBlank({ ...nothing, support: 4 })).toBe(false);
    expect(isBlank({ ...nothing, outsideHoursInLists: 412 })).toBe(false);
  });

  it('writes an hour as a time of the clock', () => {
    expect(clockOfHour(9)).toBe('09:00');
    expect(clockOfHour(24)).toBe('24:00');
  });
});
