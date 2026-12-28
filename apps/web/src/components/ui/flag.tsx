import Image from 'next/image';
import type { ReactNode } from 'react';

/**
 * The flag of each language in the language menu (Figma Flag/*, the user's wish of 2026-12-01):
 * Arabic with Saudi Arabia, German with Germany, English with the United Kingdom. The artwork is in
 * `public/` with its fixed colours, like a logo; only its outline is a token, so that it follows
 * dark mode.
 */
const FLAGS: Readonly<Record<string, string>> = {
  ar: '/flag-sa.svg',
  de: '/flag-de.svg',
  en: '/flag-gb.svg',
};

export function Flag({ locale }: { readonly locale: string }): ReactNode {
  const src = FLAGS[locale];
  if (src === undefined) return null;
  return (
    // The artwork's corner radius of 2 px, from Figma, for the 1 px outline around it.
    <span
      aria-hidden
      className="relative inline-flex shrink-0 after:pointer-events-none after:absolute after:inset-0 after:rounded-[2px] after:border after:border-border-subtle"
    >
      <Image src={src} alt="" width={20} height={15} unoptimized className="block h-auto w-5" />
    </span>
  );
}
