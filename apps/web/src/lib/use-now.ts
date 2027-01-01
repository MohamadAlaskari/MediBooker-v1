import { useEffect, useState } from 'react';

/** How long it is until a moment, by this computer's clock: to set a timer, never to decide by. */
export function msUntil(instant: string): number {
  return Date.parse(instant) - Date.now();
}

/** This computer's time, read again every so often: for what a page says about a moment to come. */
export function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, everyMs);
    return () => {
      clearInterval(timer);
    };
  }, [everyMs]);
  return now;
}
