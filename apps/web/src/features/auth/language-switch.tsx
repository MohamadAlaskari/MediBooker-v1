'use client';

import { LOCALES } from '@medibooker/i18n';
import { ChevronDown, Globe } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { DropdownMenu, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Flag } from '@/components/ui/flag';
import { ownLanguageName } from '@/lib/format';
import { leavePage } from '@/lib/leave-page';

/** A language's code as the switch shows it: Latin capitals, also on an Arabic page. */
function codeOf(locale: string): string {
  return locale.toUpperCase();
}

/**
 * The language switch (Figma Language Switch and Language Menu, the user's wish of 2026-12-01): the
 * globe and the current language's code; its menu names each language by flag and code, the current
 * one checked. Its name holds the code it shows (WCAG 2.5.3), and each language is named in itself.
 * A new language is a new document, so the page loads anew, with its fragment, which can hold a
 * token. A practice with one language has nothing to switch.
 */
export function LanguageSwitch({
  locales = LOCALES,
}: {
  /** The languages to offer: the practice's own, wherever there is one (M01). */
  readonly locales?: readonly string[] | undefined;
}): ReactNode {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations('a11y');
  const rest = pathname.slice(locale.length + 1);
  if (locales.length < 2) return null;
  return (
    <DropdownMenuTrigger>
      <ButtonPrimitive
        aria-label={t('languageMenu', {
          code: codeOf(locale),
          language: ownLanguageName(locale),
        })}
        className="group inline-flex min-h-touch-target min-w-touch-target shrink-0 items-center justify-center gap-2 rounded-md px-3 py-2 text-label-default text-text-primary data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus data-[hovered]:bg-bg-subtle data-[pressed]:bg-bg-muted aria-expanded:bg-bg-subtle"
      >
        <Globe aria-hidden className="size-5 text-icon-primary" />
        <span dir="ltr" translate="no">
          {codeOf(locale)}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 text-icon-secondary transition-transform duration-(--motion-duration-fast) ease-(--motion-ease-standard) group-aria-expanded:rotate-180 motion-reduce:transition-none"
        />
      </ButtonPrimitive>
      <DropdownMenu
        aria-label={t('languages')}
        className="w-[10rem]"
        selectionMode="single"
        selectedKeys={[locale]}
        disallowEmptySelection
        onSelectionChange={(keys) => {
          const [chosen] = keys === 'all' ? [] : [...keys];
          if (typeof chosen === 'string' && chosen !== locale) {
            leavePage(() => {
              window.location.assign(`/${chosen}${rest}${window.location.hash}`);
            });
          }
        }}
      >
        {locales.map((code) => (
          <DropdownMenuItem key={code} id={code} textValue={codeOf(code)}>
            <Flag locale={code} />
            {/* Its name is the language in itself and the code: "العربية AR", "Deutsch DE". */}
            <span className="flex-1 text-start">
              <span lang={code} className="sr-only">{`${ownLanguageName(code)} `}</span>
              <span dir="ltr" translate="no">
                {codeOf(code)}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
