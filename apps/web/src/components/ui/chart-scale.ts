/** The smallest of 1, 2, 5, 10, 20 … that is at least so much. */
function niceStep(least: number): number {
  const power = 10 ** Math.floor(Math.log10(least));
  const step = [1, 2, 5, 10].find((factor) => factor * power >= least) ?? 10;
  return step * power;
}

/** At most so many lines above zero: more would be read instead of the columns. */
const MOST_STEPS = 4;

/**
 * Where the lines of a diagram's scale stand, from 0 on, in steps that are easy to read. The scale
 * itself ends at the highest column, so the last line may stand below it. Counts only: whole numbers.
 */
export function ticksOf(highest: number): readonly number[] {
  if (highest <= 0) return [0];
  const step = Math.max(1, niceStep(highest / MOST_STEPS));
  return Array.from({ length: Math.floor(highest / step) + 1 }, (_, index) => index * step);
}

/** Below every how many columns a label has room, from the tablet on and on a phone. */
export interface Density {
  readonly wide: number;
  readonly phone: number;
}

/**
 * Whether a column has its label where only every so many have room, counted from the first column
 * or back from the last. The chosen column always has its own, and those it would touch give way.
 */
export function isLabelled(
  index: number,
  {
    every,
    columns,
    countFrom,
    chosen,
  }: {
    readonly every: number;
    readonly columns: number;
    readonly countFrom: 'FIRST' | 'LAST';
    readonly chosen: number | undefined;
  },
): boolean {
  if (index === chosen) return true;
  const steps = countFrom === 'FIRST' ? index : columns - 1 - index;
  if (steps % every !== 0) return false;
  return chosen === undefined || Math.abs(index - chosen) >= every - 1;
}
