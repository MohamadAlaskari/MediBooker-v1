'use client';

import {
  useListDoctorProfiles,
  useListStaffInvitations,
  useListSupportAccess,
  useListTeam,
} from '@medibooker/api-client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ToneAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Tab, TabList, TabPanel, Tabs } from '@/components/ui/tabs';
import { FormError } from '../auth/form-parts';
import { can, useDesk } from './desk-context';
import { DoctorProfilesPanel } from './doctor-profiles';
import { hasSupportTab, openGrantsOf } from './support-grant-view';
import { InvitationsPanel, InviteDialog } from './team-invitations';
import { MembersPanel } from './team-members';
import { SupportPanel } from './team-support';
import { countsOf, sortedTeam, tabOf, TEAM_TABS, type TeamTab } from './team-view';

/** A part of the page that has its own answer: what it says until there is one, or instead of it. */
function Waiting({
  error,
  loading,
}: {
  readonly error: unknown;
  readonly loading: string;
}): ReactNode {
  return error === null ? (
    <p role="status" className="text-body-default text-text-secondary">
      {loading}
    </p>
  ) : (
    <FormError error={error} />
  );
}

/**
 * W15: the practice's team, for practice management (D17), in four parts: the members, the open
 * invitations (W16, E09), the doctors' profiles, whose place on the page is the doctor's own decision
 * (BR-24), and the support accesses (M03 part 3b), where the installation allows them or once did.
 */
export function TeamPage(): ReactNode {
  const t = useTranslations('dashboard.team');
  const invitationsText = useTranslations('dashboard.invitations');
  const profilesText = useTranslations('dashboard.profiles');
  const supportText = useTranslations('dashboard.supportAccess');
  const locale = useLocale();
  const desk = useDesk();
  const { practiceId } = desk;
  const manages = can(desk, 'MANAGEMENT');
  const query = { enabled: manages, retry: false } as const;
  const team = useListTeam(practiceId, { query });
  const invitations = useListStaffInvitations(practiceId, { query });
  const profiles = useListDoctorProfiles(practiceId, { query });
  const support = useListSupportAccess(practiceId, { query });
  const [tab, setTab] = useState<TeamTab>('MEMBERS');
  const [news, setNews] = useState('');
  const newsRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (news !== '') newsRef.current?.focus();
  }, [news]);
  const data = team.data;
  const members = data === undefined ? [] : sortedTeam(data.members, locale);
  const counts = countsOf(members);
  const countIn: Readonly<Record<TeamTab, number>> = {
    MEMBERS: counts.ALL,
    INVITATIONS: invitations.data?.invitations.length ?? 0,
    PROFILES: profiles.data?.doctors.length ?? 0,
    SUPPORT: openGrantsOf(support.data?.grants ?? []),
  };
  // Without an answer nobody knows, and the tab says so.
  const withSupport = support.data === undefined ? support.isError : hasSupportTab(support.data);
  const tabs = TEAM_TABS.filter((id) => id !== 'SUPPORT' || withSupport);
  const number = new Intl.NumberFormat(locale);
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-body-small text-text-secondary">
            {data === undefined
              ? String.fromCodePoint(0xa0)
              : t('summary', { count: counts.ALL, doctors: counts.DOCTORS })}
          </p>
          <h1 className="text-heading-h1 text-text-primary">{t('title')}</h1>
        </div>
        {manages && data !== undefined ? (
          <InviteDialog
            team={data}
            locales={invitations.data?.locales ?? []}
            onDone={(sent) => {
              setNews(sent);
              setTab('INVITATIONS');
            }}
          />
        ) : null}
      </header>
      <p
        ref={newsRef}
        role="status"
        tabIndex={-1}
        className="mb-4 text-body-default text-text-success outline-none empty:hidden"
      >
        {news}
      </p>
      {!manages ? (
        <p className="text-body-default text-text-secondary">{t('onlyManagement')}</p>
      ) : data === undefined ? (
        <Waiting error={team.error} loading={t('loading')} />
      ) : (
        <Tabs
          selectedKey={tab}
          onSelectionChange={(key) => {
            setTab(tabOf(key));
          }}
          className="gap-6"
        >
          <TabList aria-label={t('tabs')}>
            {tabs.map((id) => (
              <Tab key={id} id={id}>
                {t('tab', { tab: id })}
                <Badge variant={id === tab ? 'brandSubtle' : 'neutral'} className="ms-2">
                  {number.format(countIn[id])}
                </Badge>
              </Tab>
            ))}
          </TabList>
          <TabPanel id="MEMBERS">
            <MembersPanel members={members} team={data} support={support.data} onDone={setNews} />
            <ToneAlert title={t('joinTitle')} className="mt-6">
              {t('joinBody')}
            </ToneAlert>
          </TabPanel>
          <TabPanel id="INVITATIONS">
            {invitations.data === undefined ? (
              <Waiting error={invitations.error} loading={invitationsText('loading')} />
            ) : (
              <InvitationsPanel list={invitations.data} onDone={setNews} />
            )}
          </TabPanel>
          <TabPanel id="PROFILES">
            {profiles.data === undefined ? (
              <Waiting error={profiles.error} loading={profilesText('loading')} />
            ) : (
              <DoctorProfilesPanel list={profiles.data} team={data} onDone={setNews} />
            )}
          </TabPanel>
          {withSupport ? (
            <TabPanel id="SUPPORT">
              {support.data === undefined ? (
                <Waiting error={support.error} loading={supportText('loading')} />
              ) : (
                <SupportPanel support={support.data} onDone={setNews} />
              )}
            </TabPanel>
          ) : null}
        </Tabs>
      )}
    </>
  );
}
