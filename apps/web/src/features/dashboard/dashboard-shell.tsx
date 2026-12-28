'use client';

import type { MembershipDtoRole } from '@medibooker/api-client';
import {
  CalendarDays,
  ClipboardList,
  HeartPulse,
  IdCard,
  LayoutGrid,
  Settings,
  Stethoscope,
  Users,
} from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { FrameBar } from '@/components/frame-menu';
import { FrameNav } from '@/components/frame-nav';
import { FrameBrand, isNamed, PRODUCT } from '@/components/practice-mark';
import type { Installation } from '@/lib/installation';
import { LanguageSwitch } from '../auth/language-switch';
import { SignedInPerson } from '../auth/signed-in-person';

/**
 * The frame of the practice dashboard (W1): the practice's name, the way through the dashboard, who
 * is signed in and in which role, and the way out. From the desktop width on it is the Sidebar of
 * Figma, a column at the start of the reading direction; below that a bar, whose menu holds the same.
 * The team (W15) is there for practice management only (D17), one's own public profile for a
 * doctor's account (M03 part 2b). The settings open for the rest of the team with what it can see
 * there: the opening hours (M01).
 */
export function DashboardShell({
  practice,
  role,
  managesPractice,
  hasProfile = false,
  children,
}: {
  readonly practice: Installation;
  readonly role: MembershipDtoRole;
  readonly managesPractice: boolean;
  /** The account is a doctor of the practice: it decides on its own public profile. */
  readonly hasProfile?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const t = useTranslations('dashboard.shell');
  const common = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const home = `/${locale}/dashboard`;
  const settings = `${home}/settings`;
  const links = [
    { href: home, label: t('today'), Icon: LayoutGrid },
    { href: `${home}/calendar`, label: t('calendar'), Icon: CalendarDays },
    { href: `${home}/appointments`, label: t('appointments'), Icon: ClipboardList },
    { href: `${home}/patients`, label: t('patients'), Icon: Users },
    { href: `${home}/services`, label: t('services'), Icon: HeartPulse },
    ...(managesPractice ? [{ href: `${home}/team`, label: t('team'), Icon: Stethoscope }] : []),
    ...(hasProfile ? [{ href: `${home}/profile`, label: t('profile'), Icon: IdCard }] : []),
    {
      href: managesPractice ? settings : `${settings}/hours`,
      within: settings,
      label: t('settings'),
      Icon: Settings,
    },
  ].map(({ href, within = href, ...link }) => ({
    ...link,
    href,
    isCurrent: href === home ? pathname === href : pathname.startsWith(within),
  }));
  // Practice management says more than the practice team, but not that someone is a doctor (D17).
  const roles = [
    ...(managesPractice && role === 'STAFF' ? [] : [t('role', { role })]),
    ...(managesPractice ? [t('management')] : []),
  ];
  const ways = (
    <>
      <FrameNav label={t('nav')} links={links} />
      <div className="mt-auto flex pt-4">
        <LanguageSwitch locales={practice.locales} />
      </div>
      <SignedInPerson roles={roles} />
      {isNamed(practice) ? (
        <p className="px-2 text-caption text-text-tertiary">
          {common('poweredBy', { product: PRODUCT })}
        </p>
      ) : null}
    </>
  );
  return (
    <div className="flex min-h-screen flex-col bg-bg-canvas desktop:grid desktop:grid-cols-[16rem_minmax(0,1fr)]">
      <FrameBar practice={practice} className="desktop:hidden">
        {ways}
      </FrameBar>
      <aside className="sticky top-0 hidden h-screen flex-col gap-1 overflow-y-auto border-e border-border-subtle bg-bg-surface p-4 desktop:flex">
        <FrameBrand practice={practice} className="px-2 pt-2 pb-6" />
        {ways}
      </aside>
      <main
        id="main"
        tabIndex={-1}
        // A page of settings ends in its save bar, at the bottom of the window (W17).
        className="min-w-0 grow px-4 py-6 tablet:px-8 desktop:py-8 has-data-[slot=save-bar]:flex has-data-[slot=save-bar]:flex-col has-data-[slot=save-bar]:pb-0"
      >
        {children}
      </main>
    </div>
  );
}
