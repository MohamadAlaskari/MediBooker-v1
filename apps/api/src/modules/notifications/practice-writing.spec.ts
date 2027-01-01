import { describe, expect, it } from 'vitest';
import { canWrite, WRITING_FALLBACK, writtenTime } from './practice-writing.js';

const RIYADH = { timeZone: 'Asia/Riyadh', numberingSystem: 'arab', hourCycle: 'h12' };
const AT = Temporal.Instant.from('2026-12-03T15:00:00Z');

describe('how a practice writes a time', () => {
  it('takes what the runtime can write, and nothing else', () => {
    expect(canWrite(RIYADH)).toBe(true);
    expect(canWrite(WRITING_FALLBACK)).toBe(true);
    expect(canWrite({ ...RIYADH, timeZone: 'Mars/Olympus_Mons' })).toBe(false);
    expect(canWrite({ ...RIYADH, numberingSystem: 'x!' })).toBe(false);
  });

  it('writes the time in its zone, its digits and its hours, in the language of the e-mail', () => {
    expect(writtenTime('de', AT, { ...RIYADH, numberingSystem: 'latn', hourCycle: 'h23' })).toBe(
      'Donnerstag, 3. Dezember 2026 um 18:00',
    );
    expect(writtenTime('ar', AT, RIYADH)).toContain('٣ ديسمبر ٢٠٢٦');
  });
});
