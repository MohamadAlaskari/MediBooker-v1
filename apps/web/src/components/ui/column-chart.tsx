'use client';

import { useRef, type ReactNode } from 'react';
import { Button, Toolbar } from 'react-aria-components';
import { cn } from '@/lib/utils';
import { isLabelled, ticksOf, type Density } from './chart-scale';
import { Tooltip, TooltipTrigger } from './tooltip';

export interface Column {
  readonly count: number;
  /** What stands below it: one line, or a quiet one above another. */
  readonly label: readonly string[];
  /**
   * What a screen reader says: "Sunday, 29 November, entries: 204". With the count as the column shows
   * it, also where a language has a word for one of something: who speaks to the page says what they see.
   */
  readonly name: string;
  /** What the tooltip says: the count in words, and below it what it counts. */
  readonly tip: { readonly count: string; readonly of: string };
}

/** So many columns carry their own numbers. More have a scale, and the highest alone its number. */
const MOST_WITH_NUMBERS = 14;
const MOST_WITH_NUMBERS_ON_A_PHONE = 7;
/** The highest column in percent of the plot: above it is room for its number. */
const HIGHEST = 88;

function ScaleNumbers({
  ticks,
  heightOf,
  format,
  className,
}: {
  readonly ticks: readonly number[];
  readonly heightOf: (count: number) => string;
  readonly format: (count: number) => string;
  readonly className: string | undefined;
}): ReactNode {
  return (
    <div
      aria-hidden
      className={cn(
        'relative me-2 h-[12.5rem] min-w-[1.75rem] shrink-0 text-end text-caption text-text-secondary',
        className,
      )}
    >
      {/* The longest number gives the scale its width. */}
      <span className="invisible">{format(ticks.at(-1) ?? 0)}</span>
      {ticks.map((tick) => (
        <span
          key={tick}
          className="absolute end-0 translate-y-1/2"
          style={{ bottom: heightOf(tick) }}
        >
          {format(tick)}
        </span>
      ))}
    </div>
  );
}

function ChartColumn({
  column: { count, name, tip },
  height,
  number,
  isChosen,
  onPress,
}: {
  readonly column: Column;
  readonly height: string;
  readonly number: ReactNode;
  /** Undefined for a column that leads on instead of being chosen. */
  readonly isChosen: boolean | undefined;
  readonly onPress: () => void;
}): ReactNode {
  const bar = useRef<HTMLSpanElement>(null);
  return (
    <TooltipTrigger>
      {/* The whole height is pressed, not only the bar. Of nothing there is nothing to show. */}
      <Button
        aria-label={name}
        // Its name says what the tooltip says. Described by it, a screen reader would say it twice.
        aria-describedby=""
        aria-pressed={isChosen}
        isDisabled={count === 0 && isChosen !== true}
        onPress={onPress}
        className={cn(
          'group flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end gap-1 rounded-sm data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-border-focus',
          isChosen === true && 'bg-bg-brand-muted',
        )}
      >
        {number}
        {count === 0 ? null : (
          <span
            ref={bar}
            // The border is for a computer that shows its own colours instead of ours.
            className="block min-h-[0.1875rem] w-[min(1.5rem,calc(100%-0.25rem))] shrink-0 rounded-t-sm border border-transparent bg-bg-brand group-data-[hovered]:bg-bg-brand-hover"
            style={{ height }}
          />
        )}
      </Button>
      <Tooltip {...(count === 0 ? {} : { triggerRef: bar })}>
        <span className="text-label-default">{tip.count}</span>
        <span className="text-caption">{tip.of}</span>
      </Tooltip>
    </TooltipTrigger>
  );
}

/**
 * The Column Chart of Figma: how much there was of one thing, one column beside the other in the
 * reading direction. One stop for the keyboard, in which the arrow keys move; each column is a button
 * that says its number. One colour, because there is one thing to count; whoever needs the numbers
 * gets them as a table beside it.
 */
export function ColumnChart({
  labelledBy,
  columns,
  density,
  countFrom,
  format,
  bands = [],
  chosen,
  onPress,
}: {
  /** The id of its title. */
  readonly labelledBy: string;
  readonly columns: readonly Column[];
  readonly density: Density;
  /** From where the labels are counted when not every column has room for its own. */
  readonly countFrom: 'FIRST' | 'LAST';
  readonly format: (count: number) => string;
  /** What is marked behind the columns, as shares of their width. */
  readonly bands?: readonly { readonly from: number; readonly to: number }[];
  /** The index of the chosen column or null for none, where a column is chosen and not opened. */
  readonly chosen?: number | null;
  readonly onPress: (index: number) => void;
}): ReactNode {
  const highest = Math.max(...columns.map(({ count }) => count), 1);
  const firstHighest = columns.findIndex(({ count }) => count === highest);
  const heightOf = (count: number): string => `${String((count / highest) * HIGHEST)}%`;
  const ticks = ticksOf(highest);
  const hasScale = columns.length > MOST_WITH_NUMBERS_ON_A_PHONE;
  // With their own numbers from the tablet on, the columns need no scale there.
  const scaleClass = columns.length > MOST_WITH_NUMBERS ? undefined : 'tablet:hidden';

  const numberOf = (count: number, index: number): ReactNode => {
    const isChosen = index === chosen;
    const isHighest = index === firstHighest;
    const onWide = columns.length <= MOST_WITH_NUMBERS || isHighest || isChosen;
    if (!onWide) return null;
    // Two numbers side by side would touch on a phone.
    const onPhone = !hasScale || (typeof chosen === 'number' ? isChosen : isHighest);
    return (
      <span
        className={cn(
          'text-label-small whitespace-nowrap',
          count === 0 ? 'text-text-secondary' : 'text-text-primary',
          !onPhone && 'max-tablet:hidden',
        )}
      >
        {format(count)}
      </span>
    );
  };

  const labelOf = ({ label }: Column, index: number): ReactNode => {
    const isShown = (every: number): boolean =>
      isLabelled(index, {
        every,
        columns: columns.length,
        countFrom,
        chosen: chosen ?? undefined,
      });
    const onWide = isShown(density.wide);
    const onPhone = isShown(density.phone);
    if (!onWide && !onPhone) return null;
    return (
      <span
        className={cn(
          'flex flex-col items-center whitespace-nowrap',
          !onWide && 'tablet:hidden',
          !onPhone && 'max-tablet:hidden',
        )}
      >
        {label.map((line, at) => (
          <span
            key={at}
            className={cn(
              index === chosen
                ? 'text-label-small text-text-brand'
                : at === 0
                  ? 'text-caption text-text-secondary'
                  : 'text-label-small text-text-primary',
            )}
          >
            {line}
          </span>
        ))}
      </span>
    );
  };

  return (
    <div data-slot="column-chart" className="flex">
      {hasScale ? (
        <ScaleNumbers ticks={ticks} heightOf={heightOf} format={format} className={scaleClass} />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="relative h-[12.5rem] border-b border-border-strong">
          {bands.map(({ from, to }) => (
            <span
              key={from}
              aria-hidden
              className="absolute inset-y-0 bg-bg-subtle"
              style={{
                insetInlineStart: `${String(from * 100)}%`,
                width: `${String((to - from) * 100)}%`,
              }}
            />
          ))}
          {hasScale
            ? ticks
                .filter((tick) => tick > 0)
                .map((tick) => (
                  <span
                    key={tick}
                    aria-hidden
                    className={cn('absolute inset-x-0 border-t border-border-default', scaleClass)}
                    style={{ bottom: heightOf(tick) }}
                  />
                ))
            : null}
          <Toolbar aria-labelledby={labelledBy} className="absolute inset-0 flex">
            {columns.map((column, index) => (
              <ChartColumn
                key={index}
                column={column}
                height={heightOf(column.count)}
                number={numberOf(column.count, index)}
                isChosen={chosen === undefined ? undefined : index === chosen}
                onPress={() => {
                  onPress(index);
                }}
              />
            ))}
          </Toolbar>
        </div>
        <div aria-hidden className="flex">
          {columns.map((column, index) => (
            <span
              key={index}
              className={cn(
                'flex min-w-0 flex-1 justify-center',
                // Wider than its narrow column, the last one would reach to the edge of a phone.
                columns.length > MOST_WITH_NUMBERS && 'max-tablet:last:justify-end',
              )}
            >
              {labelOf(column, index)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
