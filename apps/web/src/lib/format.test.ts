import { describe, expect, it } from 'vitest';
import { ownLanguageName, practiceFormat } from './format';

const riyadh = { numberingSystem: 'latn', hourCycle: 'h23', timeZone: 'Asia/Riyadh' };
const berlin = { numberingSystem: 'latn', hourCycle: 'h23', timeZone: 'Europe/Berlin' };

describe('practiceFormat', () => {
  it('reads a wall-clock time as it stands, whatever the zone of the server', () => {
    expect(practiceFormat('en', riyadh).clock('08:30')).toBe('08:30');
    expect(practiceFormat('en', { ...riyadh, hourCycle: 'h12' }).clock('16:00')).toMatch(
      /^4:00\sPM$/,
    );
  });

  it('writes the digits of the practice', () => {
    const arabicDigits = practiceFormat('ar', { ...riyadh, numberingSystem: 'arab' });
    expect(arabicDigits.clock('08:30')).toBe('٠٨:٣٠');
    expect(arabicDigits.number(30)).toBe('٣٠');
    expect(practiceFormat('ar', riyadh).clock('08:30')).toBe('08:30');
    expect(practiceFormat('ar', riyadh).number(30)).toBe('30');
  });

  it('reads the end of the day as midnight', () => {
    expect(practiceFormat('en', riyadh).clock('24:00')).toBe('00:00');
  });

  it('names ISO weekdays in the language', () => {
    const english = practiceFormat('en', riyadh);
    expect(english.weekday(1)).toBe('Monday');
    expect(english.weekday(7)).toBe('Sunday');
    expect(practiceFormat('ar', riyadh).weekday(5)).toBe('الجمعة');
  });

  it('writes a date of the practice without moving it to another day', () => {
    expect(practiceFormat('en', riyadh).day('2026-11-19')).toBe('Thu, Nov 19');
    expect(practiceFormat('en', berlin).year('2026-01-01')).toBe('2026');
  });

  it('writes a day of the practice in the forms of the picker, with its digits', () => {
    const english = practiceFormat('en', riyadh);
    expect(english.dayLong('2026-11-04')).toBe('Wednesday, November 4');
    expect(english.dayLongWithYear('2024-03-02')).toBe('Saturday, March 2, 2024');
    expect(english.calendarDate('1990-04-12')).toBe('April 12, 1990');
    expect(english.monthYear('2026-11-04')).toBe('November 2026');
    expect(english.monthShort('2026-11-04')).toBe('Nov');
    expect(english.dayAndMonth('2026-11-04')).toBe('Nov 4');
    expect(english.dayWithYear('2026-11-04')).toBe('Wed, Nov 4, 2026');
    expect(practiceFormat('de', berlin).dayWithYear('2026-11-04')).toBe('Mi., 4. Nov. 2026');
    expect(english.weekdayShort('2026-11-04')).toBe('Wed');
    expect(english.weekdayNarrow('2026-11-04')).toBe('W');
    expect(practiceFormat('ar', riyadh).weekdayNarrow('2026-11-04')).toBe('ر');
    expect(english.dayOfMonth('2026-11-04')).toBe('4');
    expect(
      practiceFormat('ar', { ...riyadh, numberingSystem: 'arab' }).dayOfMonth('2026-11-04'),
    ).toBe('٤');
  });

  it('writes a moment in the zone of the practice, as short as its place allows', () => {
    const instant = '2026-12-03T15:00:00Z';
    const english = practiceFormat('en', riyadh);
    expect(english.moment(instant)).toBe('Dec 3, 18:00');
    expect(english.momentWithYear(instant)).toBe('Dec 3, 2026, 18:00');
    expect(english.momentWithWeekday(instant)).toBe('Thu, Dec 3, 2026, 18:00');
    expect(practiceFormat('de', berlin).momentWithWeekday(instant)).toBe(
      'Do., 3. Dez. 2026, 16:00',
    );
    expect(practiceFormat('ar', riyadh).moment(instant)).toBe('3 ديسمبر، 18:00');
  });

  it('writes a range of days once where both ends share it', () => {
    // The spaces around the dash are thin ones, whichever the language's data has.
    const plain = (text: string): string => text.replaceAll(/\s/g, ' ');
    expect(plain(practiceFormat('en', riyadh).dayRange('2026-11-26', '2026-12-02'))).toBe(
      'Nov 26 – Dec 2, 2026',
    );
    expect(plain(practiceFormat('ar', riyadh).dayRange('2026-11-26', '2026-12-02'))).toBe(
      '26 نوفمبر – 2 ديسمبر 2026',
    );
  });

  it('gives the hour of an instant on the clock of the practice, for calculating', () => {
    expect(practiceFormat('ar', riyadh).instantHour('2026-11-08T09:00:00Z')).toBe(12);
    expect(practiceFormat('en', berlin).instantHour('2026-11-08T22:30:00Z')).toBe(23);
    expect(practiceFormat('en', berlin).instantHour('2026-11-08T23:30:00Z')).toBe(0);
    // A clock to sort and match by: Latin digits and 24 hours, whatever the practice shows.
    expect(practiceFormat('ar', riyadh).instantClock('2026-11-08T06:05:00Z')).toBe('09:05');
    expect(practiceFormat('en', berlin).instantClock('2026-11-08T23:30:00Z')).toBe('00:30');
  });

  it('reads an instant in the zone of the practice, also across a clock change', () => {
    const before = practiceFormat('en', berlin);
    expect(before.instantTime('2027-03-28T00:30:00Z')).toBe('01:30');
    expect(before.instantTime('2027-03-28T01:30:00Z')).toBe('03:30');
    const instant = '2026-11-08T22:00:00Z';
    expect(practiceFormat('en', riyadh).instantDate(instant)).toBe('2026-11-09');
    expect(practiceFormat('en', riyadh).instantWeekday(instant)).toBe('Monday');
    expect(practiceFormat('en', berlin).instantDate(instant)).toBe('2026-11-08');
  });

  it('writes languages as a sentence part', () => {
    expect(practiceFormat('en', riyadh).languages(['ar', 'en'])).toBe('Arabic and English');
    expect(practiceFormat('ar', riyadh).languages(['ar', 'en'])).toBe('العربية والإنجليزية');
  });

  it('writes a code that is no language as it stands, and keeps the page', () => {
    expect(practiceFormat('en', riyadh).languages(['en', 'not a code'])).toBe(
      'English and not a code',
    );
  });
});

describe('ownLanguageName', () => {
  it('names a language in itself', () => {
    expect(ownLanguageName('ar')).toBe('العربية');
    expect(ownLanguageName('en')).toBe('English');
  });
});
