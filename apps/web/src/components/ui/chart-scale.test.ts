import { describe, expect, it } from 'vitest';
import { isLabelled, ticksOf } from './chart-scale';

describe('the scale of a diagram', () => {
  it.each([
    [211, [0, 100, 200]],
    [204, [0, 100, 200]],
    [101, [0, 50, 100]],
    [29, [0, 10, 20]],
    [20, [0, 5, 10, 15, 20]],
    [9000, [0, 5000]],
    [8000, [0, 2000, 4000, 6000, 8000]],
  ])('up to %i has lines that are easy to read', (highest, ticks) => {
    expect(ticksOf(highest)).toEqual(ticks);
  });

  it('counts in whole numbers, however few they are', () => {
    expect(ticksOf(1)).toEqual([0, 1]);
    expect(ticksOf(3)).toEqual([0, 1, 2, 3]);
    expect(ticksOf(5)).toEqual([0, 2, 4]);
  });

  it('is nothing but zero where there is nothing', () => {
    expect(ticksOf(0)).toEqual([0]);
  });
});

describe('the labels below a diagram', () => {
  const labelled = (
    every: number,
    columns: number,
    countFrom: 'FIRST' | 'LAST',
    chosen?: number,
  ): readonly number[] =>
    Array.from({ length: columns }, (_, index) => index).filter((index) =>
      isLabelled(index, { every, columns, countFrom, chosen }),
    );

  it('count from the first hour of a day, and back from the last day', () => {
    expect(labelled(6, 24, 'FIRST')).toEqual([0, 6, 12, 18]);
    expect(labelled(5, 30, 'LAST')).toEqual([4, 9, 14, 19, 24, 29]);
    expect(labelled(1, 3, 'LAST')).toEqual([0, 1, 2]);
  });

  it('always name the chosen column, and give way beside it', () => {
    expect(labelled(3, 24, 'FIRST', 22)).toEqual([0, 3, 6, 9, 12, 15, 18, 22]);
    expect(labelled(3, 24, 'FIRST', 9)).toEqual([0, 3, 6, 9, 12, 15, 18, 21]);
    expect(labelled(6, 24, 'FIRST', 16)).toEqual([0, 6, 16]);
  });
});
