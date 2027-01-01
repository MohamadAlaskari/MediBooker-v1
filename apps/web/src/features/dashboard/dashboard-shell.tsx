'use client';

import {
  CalendarDays,
  ClipboardList,
  HeartPulse,
  IdCard,
  LayoutGrid,
  Settings,
  Stethoscope,
  Users,
  type LucideIcon,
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
import { areasOf, supportMayOpen, type Area } from './dashboard-areas';
import { can, useDesk, type Desk } from './desk-context';
import { OutsideSupportAccess, SupportBar, ToServices } from './support-access';

const ICONS: Readonly<Record<Area['id'], LucideIcon>> = {
  today: LayoutGrid,
  calendar: CalendarDays,
  appointments: ClipboardList,
  patients: Users,
  services: HeartPulse,
  team: Stethoscope,
  profile: IdCard,
  settings: Settings,
};

/** What the person is called in the frame, one line each. */
function useRoles({ role, managesPractice, support }: Desk): readonly string[] {
  const t = useTranslations('dashboard.shell');
  if (support !== null) return [t('support')];
  // Practice management says more than the practice team, but not that someone is a doctor (D17).
  return [
    ...(managesPractice && role === 'STAFF' ? [] : [t('role', { role })]),
    ...(managesPractice ? [t('management')] : []),
  ];
}

/**
 * The page itself, or for someone from support what stands in its place: a page outside of the
 * access never asks the API for anything.
 */
function OpenPage({
  home,
  children,
}: {
  readonly home: string;
  readonly children: ReactNode;
}): ReactNode {
  const desk = useDesk();
  const path = usePathname().slice(home.length).replace(/\/$/u, '');
  if (desk.support === null || supportMayOpen(desk, path)) return children;
  return path === '' ? <ToServices home={home} /> : <OutsideSupportAccess home={home} />;
}

/**
 * The frame of the practice dashboard (W1): the practice's name, the way through the dashboard, who
 * is signed in and in which role, and the way out. From the desktop width on it is the Sidebar of
 * Figma, a column at the start of the reading direction; below that a bar, whose menu holds the same.
 * The way shows what the person may open (`dashboard-areas.ts`). The settings open for everyone who
 * may not change them with what there is to see: the opening hours (M01).
 */
export function DashboardShell({
  practice,
  children,
}: {
  readonly practice: Installation;
  readonly children: ReactNode;
}): ReactNode {
  const t = useTranslations('dashboard.shell');
  const common = useTranslations('common');
  const locale = useLocale();
  const pathname = usePathname();
  const desk = useDesk();
  const roles = useRoles(desk);
  const home = `/${locale}/dashboard`;
  const links = areasOf(desk).map(({ id, path }) => {
    const area = `${home}${path}`;
    return {
      href: id === 'settings' && !can(desk, 'SETTINGS') ? `${area}/hours` : area,
      label: t(id),
      Icon: ICONS[id],
      isCurrent: id === 'today' ? pathname === area : pathname.startsWith(area),
    };
  });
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
      <div className="flex min-w-0 grow flex-col">
        {desk.support === null ? null : <SupportBar standing={desk.support} />}
        <main
          id="main"
          tabIndex={-1}
          // A page of settings ends in its save bar, at the bottom of the window (W17).
          className="min-w-0 grow px-4 py-6 tablet:px-8 desktop:py-8 has-data-[slot=save-bar]:flex has-data-[slot=save-bar]:flex-col has-data-[slot=save-bar]:pb-0"
        >
          <OpenPage home={home}>{children}</OpenPage>
        </main>
      </div>
    </div>
  );
}
