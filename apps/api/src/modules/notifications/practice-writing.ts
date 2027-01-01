/** How the practice writes a time (its settings): what an e-mail with a time needs. */
export interface PracticeWriting {
  readonly timeZone: string;
  readonly numberingSystem: string;
  readonly hourCycle: string;
}

/** Where the installation names no practice, or its database cannot be reached. */
export const WRITING_FALLBACK: PracticeWriting = {
  timeZone: 'UTC',
  numberingSystem: 'latn',
  hourCycle: 'h23',
};

/**
 * Whether a time can be written this way: a zone or a locale this runtime does not take would fail
 * every e-mail with a time on each try, so such settings get the fallback (the security review of A04
 * part 2b).
 */
export function canWrite({ timeZone, numberingSystem, hourCycle }: PracticeWriting): boolean {
  try {
    const format = new Intl.DateTimeFormat(`en-u-nu-${numberingSystem}-hc-${hourCycle}`, {
      timeZone,
      timeStyle: 'short',
    });
    return format.format(0) !== '';
  } catch {
    return false;
  }
}

/** A time as the practice writes it: its zone, its digits, its hours, in the e-mail's language. */
export function writtenTime(
  locale: string,
  at: Temporal.Instant,
  { timeZone, numberingSystem, hourCycle }: PracticeWriting,
): string {
  return new Intl.DateTimeFormat(`${locale}-u-nu-${numberingSystem}-hc-${hourCycle}`, {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone,
  }).format(at.epochMilliseconds);
}
