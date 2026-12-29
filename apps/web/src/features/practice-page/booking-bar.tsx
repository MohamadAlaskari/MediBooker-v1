'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * On a phone, booking stays within reach (PW14): once the button of the first screen has left the
 * view, a bar takes its place. It keeps its own room at the end of the page, so that it covers
 * nothing there, and stays away from low windows, which have none to give (WCAG 1.4.10).
 */
export function BookingBar({ children }: { readonly children: ReactNode }): ReactNode {
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    const first = document.querySelector("[data-slot='first-booking']");
    if (first === null) return;
    const observer = new IntersectionObserver((entries) => {
      setIsShown(entries.every(({ isIntersecting }) => !isIntersecting));
    });
    observer.observe(first);
    return () => {
      observer.disconnect();
    };
  }, []);
  return (
    <div data-slot="booking-bar" className="hidden bg-bg-surface max-tablet:tall:block">
      <div aria-hidden className="h-12 py-3 box-content" />
      <div
        className={cn(
          'fixed inset-x-0 bottom-0 z-10 flex gap-3 border-t border-border-subtle bg-bg-surface px-4 py-3 transition-[translate,visibility] duration-(--motion-duration-base) ease-(--motion-ease-standard) motion-reduce:transition-none',
          !isShown && 'invisible translate-y-full',
        )}
      >
        {children}
      </div>
    </div>
  );
}
