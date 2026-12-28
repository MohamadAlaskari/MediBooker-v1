'use client';

import { CalendarDays, CalendarPlus, House, UserRound } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { FrameBar } from '@/components/frame-menu';
import { FrameNav } from '@/components/frame-nav';
import { FrameBrand, isNamed, PRODUCT } from '@/components/practice-mark';
import type { Installation } from '@/lib/installation';
import { LanguageSwitch } from '../auth/language-switch';
import { SignOutButton, useSessionChangeElsewhere } from '../auth/sign-out-button';
import { SignedInPerson } from '../auth/signed-in-person';

/**
 * The frame of the signed-in pages (PW2 to PW9): whose practice it is (ADR 0016), where a person is,
 * and the way out. A phone has no room for the links, so its bar holds them in a menu.
 */
export function PortalShell({
  children,
  practice,
  bookHref,
}: {
  readonly children: ReactNode;
  /** The installation's practice; undefined where it has none. */
  readonly practice: Installation | undefined;
  /** Where a booking starts (B07); undefined while the practice takes none online (M01). */
  readonly bookHref?: string | undefined;
}): ReactNode {
  const t = useTranslations('portal.nav');
  const common = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  useSessionChangeElsewhere();
  const links = [
    { href: `/${locale}/home`, label: t('home'), Icon: House },
    { href: `/${locale}/appointments`, label: t('appointments'), Icon: CalendarDays },
    // A page of the practice, never the current one of this frame.
    ...(bookHref === undefined ? [] : [{ href: bookHref, label: t('book'), Icon: CalendarPlus }]),
    { href: `/${locale}/account`, label: t('account'), Icon: UserRound },
  ].map((link) => ({ ...link, isCurrent: pathname.startsWith(link.href) }));
  return (
    <div className="min-h-screen bg-bg-canvas">
      <FrameBar
        practice={practice}
        className="tablet:hidden"
        action={<LanguageSwitch locales={practice?.locales} />}
      >
        <FrameNav label={t('label')} links={links} />
        <div className="mt-auto pt-4">
          <SignedInPerson />
        </div>
      </FrameBar>
      <header className="hidden border-b border-border-subtle bg-bg-surface tablet:block">
        <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <FrameBrand practice={practice} />
          <nav aria-label={t('label')} className="flex flex-1 flex-wrap gap-2">
            {links.map(({ href, label, isCurrent }) => (
              <a
                key={href}
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className={
                  isCurrent
                    ? 'inline-flex min-h-touch-target items-center border-b-2 border-border-brand px-2 text-label-default whitespace-nowrap text-text-brand'
                    : 'inline-flex min-h-touch-target items-center px-2 text-label-default whitespace-nowrap text-text-secondary hover:text-text-primary'
                }
              >
                {label}
              </a>
            ))}
          </nav>
          <LanguageSwitch locales={practice?.locales} />
          <SignOutButton />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-page px-4 py-8">
        {children}
      </main>
      {isNamed(practice) ? (
        <footer className="px-4 pb-6 text-center text-body-small text-text-secondary">
          {common('poweredBy', { product: PRODUCT })}
        </footer>
      ) : null}
    </div>
  );
}
