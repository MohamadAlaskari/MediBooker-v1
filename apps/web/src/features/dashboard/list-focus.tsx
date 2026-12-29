'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@/components/ui/button';

const CONTROLS = 'button, input, textarea';

/**
 * Where the focus goes after a list changed, so that a keyboard goes on from there: an entry that
 * moved takes it along, and one that is gone leaves it to its neighbour. Each place has a name, in
 * `data-place`; the first of the names whose control can take the focus gets it.
 */
export function useFocusAfterChange<Container extends HTMLElement>(): {
  readonly container: RefObject<Container | null>;
  readonly focusOn: (...places: readonly string[]) => void;
} {
  const container = useRef<Container>(null);
  const [places, setPlaces] = useState<readonly string[]>([]);
  useEffect(() => {
    for (const place of places) {
      const found = container.current?.querySelector<HTMLElement>(`[data-place="${place}"]`);
      const control =
        found?.matches(CONTROLS) === true ? found : found?.querySelector<HTMLElement>(CONTROLS);
      if (control === null || control === undefined || control.matches(':disabled')) continue;
      control.focus();
      return;
    }
  }, [places]);
  return {
    container,
    focusOn: (...next) => {
      // A new list each time, so that the same place gets the focus twice.
      setPlaces([...next]);
    },
  };
}

/** The place of the button that moves the entry at `index`: `list-2-up`. */
export function movePlaces(list: string, index: number, way: 'up' | 'down'): readonly string[] {
  const other = way === 'up' ? 'down' : 'up';
  return [`${list}-${String(index)}-${way}`, `${list}-${String(index)}-${other}`];
}

/** The two buttons that move an entry of a short list one place, for a list its author orders. */
export function MoveButtons({
  list,
  index,
  count,
  upLabel,
  downLabel,
  onMove,
}: {
  /** The list's name, as `movePlaces` takes it. */
  readonly list: string;
  readonly index: number;
  readonly count: number;
  readonly upLabel: string;
  readonly downLabel: string;
  readonly onMove: (to: number, way: 'up' | 'down') => void;
}): ReactNode {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        data-place={`${list}-${String(index)}-up`}
        aria-label={upLabel}
        isDisabled={index === 0}
        onPress={() => {
          onMove(index - 1, 'up');
        }}
        className="data-[disabled]:bg-transparent"
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        data-place={`${list}-${String(index)}-down`}
        aria-label={downLabel}
        isDisabled={index === count - 1}
        onPress={() => {
          onMove(index + 1, 'down');
        }}
        className="data-[disabled]:bg-transparent"
      >
        <ArrowDown aria-hidden />
      </Button>
    </>
  );
}
