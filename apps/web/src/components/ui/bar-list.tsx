'use client';

import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { ToggleButton } from 'react-aria-components';
import { cn } from '@/lib/utils';

export interface Bar<Id extends string> {
  readonly id: Id;
  readonly name: string;
  readonly count: number;
  /** True for what no filter names: it is counted, and cannot be chosen. */
  readonly isFixed?: boolean;
}

const ROW = 'flex min-h-touch-target w-full flex-col justify-center gap-1 rounded-md px-2 py-1';

/** The longest bar first; those as long stay in the order they came in. */
function longestFirst<Id extends string>(bars: readonly Bar<Id>[]): readonly Bar<Id>[] {
  return bars.toSorted((one, other) => other.count - one.count);
}

/**
 * The Bar List of Figma: how much of each kind, the most first. Pressed, the page shows this kind
 * alone, and pressed again all of them; a kind without anything is no button.
 */
export function BarList<Id extends string>({
  title,
  bars,
  format,
  chosen,
  onChange,
  className,
}: {
  readonly title: ReactNode;
  readonly bars: readonly Bar<Id>[];
  readonly format: (count: number) => string;
  readonly chosen: Id | undefined;
  readonly onChange: (id: Id | undefined) => void;
  readonly className?: string;
}): ReactNode {
  const most = Math.max(1, ...bars.map(({ count }) => count));
  return (
    <div
      data-slot="bar-list"
      className={cn(
        'flex flex-col gap-2 rounded-lg border border-border-default bg-bg-surface px-3 pt-5 pb-3',
        className,
      )}
    >
      <div className="px-2">{title}</div>
      <ul>
        {longestFirst(bars).map(({ id, name, count, isFixed = false }) => {
          const isChosen = id === chosen;
          const content = (
            <>
              <span className="flex w-full items-center gap-2">
                <span
                  className={cn(
                    'me-auto min-w-0',
                    isChosen ? 'text-label-default' : 'text-body-small',
                    count === 0 ? 'text-text-secondary' : 'text-text-primary',
                  )}
                >
                  {name}
                </span>
                {isChosen ? (
                  <Check aria-hidden className="size-4 shrink-0 text-icon-brand" />
                ) : null}
                <span
                  className={cn(
                    'text-label-default',
                    count === 0 ? 'text-text-secondary' : 'text-text-primary',
                  )}
                >
                  {format(count)}
                </span>
              </span>
              <span aria-hidden className="block h-[0.375rem] w-full">
                {count === 0 ? null : (
                  <span
                    className="block h-full min-w-[0.375rem] rounded-e-full border border-transparent bg-bg-brand bg-origin-border"
                    style={{ width: `${String((count / most) * 100)}%` }}
                  />
                )}
              </span>
            </>
          );
          return (
            <li key={id}>
              {isFixed || (count === 0 && !isChosen) ? (
                <div className={ROW}>{content}</div>
              ) : (
                <ToggleButton
                  isSelected={isChosen}
                  onChange={(isSelected) => {
                    onChange(isSelected ? id : undefined);
                  }}
                  className={cn(
                    ROW,
                    'cursor-default text-start data-[focus-visible]:outline-2 data-[focus-visible]:outline-border-focus data-[hovered]:not-data-[selected]:bg-bg-subtle data-[selected]:bg-bg-brand-subtle',
                  )}
                >
                  {content}
                </ToggleButton>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
