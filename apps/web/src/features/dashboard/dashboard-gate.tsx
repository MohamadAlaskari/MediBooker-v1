'use client';

import {
  getInstallation,
  isApiError,
  useGetInstallation,
  useGetMe,
  useGetMyMembership,
} from '@medibooker/api-client';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { installationOf, type Installation } from '@/lib/installation';
import { AuthShell } from '../auth/auth-shell';
import { FormError, useFocusOnArrival } from '../auth/form-parts';
import { useSessionChangeElsewhere } from '../auth/sign-out-button';
import { useWaitOut, WaitNote } from '../auth/wait-out';
import { DashboardShell } from './dashboard-shell';
import { DeskContext, PracticeFrameContext } from './desk-context';
import { IdleSignOut } from './idle-sign-out';
import { NoAccess, Notice } from './notice';
import { TwoFactorSetup } from './two-factor-setup';
import { usePictureRecovery } from './use-picture-recovery';

function Loading(): ReactNode {
  const t = useTranslations('auth.dashboard');
  return (
    <p role="status" className="text-body-default text-text-secondary">
      {t('loading')}
    </p>
  );
}

/** What the way in asks and got no answer to: why, and another try, which keeps the focus. */
function NoAnswer({
  query,
}: {
  readonly query: {
    readonly error: unknown;
    readonly errorUpdateCount: number;
    readonly refetch: () => Promise<unknown>;
  };
}): ReactNode {
  const t = useTranslations('common');
  const wait = useWaitOut(query.error);
  const button = useFocusOnArrival<HTMLButtonElement>(query.errorUpdateCount > 1);
  return (
    <div className="flex flex-col gap-4">
      <FormError error={query.error} />
      <Button
        ref={button}
        variant="outline"
        isPending={wait !== undefined}
        onPress={() => {
          void query.refetch();
        }}
      >
        {t('retry')}
      </Button>
      <WaitNote seconds={wait} />
    </div>
  );
}

/**
 * A staff route answers MFA_REQUIRED before anything else: who has no second factor yet sets it up
 * here, and who has one but signed in without it signs in again.
 */
function SecondFactorNeeded({ onEnabled }: { readonly onEnabled: () => void }): ReactNode {
  const t = useTranslations('auth.dashboard');
  const me = useGetMe();
  if (me.isPending) return <Loading />;
  if (me.data === undefined) return <FormError error={me.error} />;
  if (!me.data.mfaEnabled) {
    return (
      <TwoFactorSetup
        onEnabled={() => {
          void me.refetch();
          onEnabled();
        }}
      />
    );
  }
  return <Notice title={t('againTitle')} body={t('againBody')} />;
}

/**
 * The way into the practice dashboard (A04, M05): the API says whether this person is on the team of
 * the installation's practice and in which role, and only then does anything of the practice load.
 * Before that, the frame of the account pages: setting up the second factor, or no access.
 */
export function DashboardGate({
  installation,
  hasFrame = true,
  children,
}: {
  /** The installation's practice; undefined where it has none, or the web server got no answer. */
  readonly installation: Installation | undefined;
  /** False for what fills the window by itself: the preview of the practice's page (W20). */
  readonly hasFrame?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const t = useTranslations('auth.dashboard');
  const locale = useLocale();
  // The settings change it (M01), and the frame shows the change without a new document.
  const [known, setKnown] = useState(installation);
  // Only the API can say that there is none: an outage says nothing about it.
  const asked = useGetInstallation(
    { 'Accept-Language': locale },
    { query: { enabled: known === undefined, retry: false } },
  );
  const practice = known ?? (asked.data === undefined ? undefined : installationOf(asked.data));
  const practiceId = practice?.id;
  useSessionChangeElsewhere();
  usePictureRecovery();
  const membership = useGetMyMembership(practiceId ?? '', {
    query: { enabled: practiceId !== undefined, retry: false },
  });
  if (practice !== undefined && membership.data !== undefined) {
    const { role, managesPractice, providerId } = membership.data;
    const refresh = async (): Promise<void> => {
      try {
        setKnown(installationOf(await getInstallation({ 'Accept-Language': locale })));
      } catch {
        // The next page asks again: what was saved is saved, whatever the frame shows.
      }
    };
    return (
      <DeskContext.Provider value={{ practiceId: practice.id, role, managesPractice, providerId }}>
        <PracticeFrameContext.Provider value={{ practice, refresh }}>
          {hasFrame ? (
            <DashboardShell
              practice={practice}
              role={role}
              managesPractice={managesPractice}
              hasProfile={providerId !== null}
            >
              {children}
            </DashboardShell>
          ) : (
            children
          )}
        </PracticeFrameContext.Provider>
        <IdleSignOut
          onActive={() => {
            // Asks again whether this person is on the team, which also refreshes the session.
            void membership.refetch();
          }}
        />
      </DeskContext.Provider>
    );
  }
  return <AuthShell practice={practice}>{gateState()}</AuthShell>;

  function gateState(): ReactNode {
    if (practiceId === undefined) {
      if (asked.isPending) return <Loading />;
      if (!isApiError(asked.error, 'NOT_FOUND')) return <NoAnswer query={asked} />;
      return <p className="text-body-default">{t('noPractice')}</p>;
    }
    if (membership.isPending) return <Loading />;
    const { error } = membership;
    if (isApiError(error, 'MFA_REQUIRED')) {
      return (
        <SecondFactorNeeded
          onEnabled={() => {
            void membership.refetch();
          }}
        />
      );
    }
    if (isApiError(error, 'NOT_FOUND') || isApiError(error, 'FORBIDDEN')) return <NoAccess />;
    return <NoAnswer query={membership} />;
  }
}
