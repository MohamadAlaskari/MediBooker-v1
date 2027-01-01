'use client';

import type { SupportStandingDto } from '@medibooker/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { Clock, LifeBuoy, Lock } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { LinkButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { practiceFormat } from '@/lib/format';
import { msUntil } from '@/lib/use-now';
import { SignOutButton } from '../auth/sign-out-button';
import { useDesk } from './desk-context';

/**
 * The Support Bar of Figma, on top of every page while someone from support is in the practice: until
 * when, and what is recorded (ADR 0005 §9.4). It cannot be closed.
 */
export function SupportBar({ standing }: { readonly standing: SupportStandingDto }): ReactNode {
  const t = useTranslations('dashboard.supportBar');
  const locale = useLocale();
  const until = practiceFormat(locale, standing).momentWithWeekday(standing.endsAt);
  return (
    <section
      aria-label={t('label')}
      data-slot="support-bar"
      className="flex gap-3 border-b border-border-default bg-bg-warning-subtle px-4 py-3 tablet:px-8"
    >
      <LifeBuoy aria-hidden className="size-5 shrink-0 text-icon-warning" />
      <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-body-small text-text-primary">
        <strong className="text-label-default text-text-warning">{t('until', { until })}</strong>
        <span>{t('recorded')}</span>
      </p>
    </section>
  );
}

/** Instead of a page that practice management did not open for support, and the way to one it did. */
export function OutsideSupportAccess({ home }: { readonly home: string }): ReactNode {
  const t = useTranslations('dashboard.supportOutside');
  const { support } = useDesk();
  const areas = support?.areas ?? [];
  const opensDesk = areas.includes('DESK');
  const opensSettings = areas.includes('SETTINGS');
  return (
    <EmptyState
      as="h1"
      Icon={Lock}
      title={t('title')}
      action={
        <LinkButton size="large" href={opensDesk ? home : `${home}/services`}>
          {opensDesk ? t('toToday') : t('toServices')}
        </LinkButton>
      }
      className="min-h-[60vh] justify-center"
    >
      {t('body', { areas: opensDesk ? (opensSettings ? 'BOTH' : 'DESK') : 'SETTINGS' })}
    </EmptyState>
  );
}

/**
 * The day of the practice is not for support that may only open the settings: the start of the
 * dashboard, where signing in and accepting the access lead, goes on to what is.
 */
export function ToServices({ home }: { readonly home: string }): null {
  useEffect(() => {
    window.location.replace(`${home}/services`);
  }, [home]);
  return null;
}

/** The access is over: nothing of the practice stays on the screen, or in the page's memory. */
export function SupportEnded(): ReactNode {
  const t = useTranslations('dashboard.supportEnded');
  const queryClient = useQueryClient();
  useEffect(() => {
    queryClient.clear();
  }, [queryClient]);
  return (
    <EmptyState
      as="h1"
      Icon={Clock}
      title={t('title')}
      action={<SignOutButton variant="default" />}
    >
      {t('body')}
    </EmptyState>
  );
}

/** How soon to ask again when the clock of this computer runs ahead of the API's. */
const ASK_AGAIN_MS = 30_000;

/**
 * Asks the API again when a support access should be over, so that the page closes by itself. Only the
 * API ends it: with a clock that runs ahead the answer is still yes, and the question comes again.
 */
export function useEndOfSupport(
  /** Undefined without an access, and once it is over: then nobody asks any more. */
  endsAt: string | undefined,
  /** When the last answer came, an error too: each one sets the next question. */
  answeredAt: number,
  ask: () => void,
): void {
  const onTime = useEffectEvent(ask);
  useEffect(() => {
    if (endsAt === undefined) return undefined;
    const left = msUntil(endsAt);
    const timer = window.setTimeout(
      () => {
        onTime();
      },
      left > 0 ? left + 1000 : ASK_AGAIN_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [endsAt, answeredAt]);
}
