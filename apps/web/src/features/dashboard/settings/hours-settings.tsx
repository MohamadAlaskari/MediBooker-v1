'use client';

import {
  useDeleteSpecialDay,
  useGetOpeningHours,
  useListSpecialDays,
  type OpeningHoursDto,
  type SpecialDayDto,
} from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { practiceFormat, type PracticeFormat } from '@/lib/format';
import { FormError } from '../../auth/form-parts';
import { textIn } from '../../portal/appointment-view';
import { hasPlanning, useDesk } from '../desk-context';
import { useInvalidatePractice } from '../setup-parts';
import { weekLinesOf } from '../setup-view';
import { HoursDialog, SpecialDayDialog } from './hours-dialogs';
import { SettingsCard, SettingsColumns, SettingsFrame } from './settings-parts';

type Translate = ReturnType<typeof useTranslations<'dashboard.settings'>>;

/** The hours of one line of the week: "08:00–12:00, 16:00–20:00", or closed. */
function hoursText(
  ranges: readonly { readonly opensAt: string; readonly closesAt: string }[],
  format: PracticeFormat,
  locale: string,
  t: Translate,
): string {
  if (ranges.length === 0) return t('closed');
  return new Intl.ListFormat(locale, { type: 'unit', style: 'short' }).format(
    ranges.map(({ opensAt, closesAt }) =>
      t('range', { from: format.clock(opensAt), to: format.clock(closesAt) }),
    ),
  );
}

function Week({ week }: { readonly week: OpeningHoursDto }): ReactNode {
  const t = useTranslations('dashboard.settings');
  const locale = useLocale();
  const format = practiceFormat(locale, week);
  if (week.intervals.length === 0) {
    return <p className="text-body-default text-text-secondary">{t('noHours')}</p>;
  }
  return (
    <dl className="flex flex-col gap-2 text-body-default text-text-primary">
      {weekLinesOf(week.intervals, week.weekStart).map((line) => (
        <div key={line.first} className="flex flex-wrap justify-between gap-x-4">
          <dt>
            {line.first === line.last
              ? format.weekday(line.first)
              : t('days', { first: format.weekday(line.first), last: format.weekday(line.last) })}
          </dt>
          <dd className="tabular-times">{hoursText(line.ranges, format, locale, t)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** How a special day reads in the list: closed or its hours, with its reason. */
function specialLine(
  day: SpecialDayDto,
  format: PracticeFormat,
  locale: string,
  t: Translate,
): string {
  const label = textIn(day.label, locale).trim();
  if (day.closed || day.opensAt === null || day.closesAt === null) {
    return label === '' ? t('specialClosed') : t('specialClosedLabel', { label: isolate(label) });
  }
  const from = format.clock(day.opensAt);
  const to = format.clock(day.closesAt);
  return label === ''
    ? t('specialOpen', { from, to })
    : t('specialOpenLabel', { from, to, label: isolate(label) });
}

function SpecialDayRow({
  day,
  format,
  canEdit,
  onDone,
}: {
  readonly day: SpecialDayDto;
  readonly format: PracticeFormat;
  readonly canEdit: boolean;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.settings');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const invalidate = useInvalidatePractice();
  const date = format.dayLongWithYear(day.date);
  // The news on the hook, not on mutate: the refetch takes the row out of the list, and a row that
  // is gone gets no callback of mutate (TanStack Query), so the news would depend on a race.
  const remove = useDeleteSpecialDay({
    mutation: {
      onSuccess: () => {
        onDone(t('removedSpecial', { date }));
      },
      onSettled: invalidate,
    },
  });
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-3">
        <div className="me-auto min-w-0">
          <p className="text-label-default text-text-primary">{date}</p>
          <p className="text-body-default wrap-anywhere text-text-secondary">
            {specialLine(day, format, locale, t)}
          </p>
        </div>
        {canEdit ? (
          <Button
            variant="ghost"
            aria-label={t('removeSpecial', { date })}
            isPending={remove.isPending}
            onPress={() => {
              remove.mutate({ practiceId, specialDayId: day.id });
            }}
          >
            <Trash2 aria-hidden data-icon="inline-start" />
            {t('remove')}
          </Button>
        ) : null}
      </div>
      <FormError error={remove.error} />
    </li>
  );
}

function Waiting({ error }: { readonly error: unknown }): ReactNode {
  const t = useTranslations('dashboard.settings');
  return error === null ? (
    <p role="status" className="text-body-default text-text-secondary">
      {t('loading')}
    </p>
  ) : (
    <FormError error={error} />
  );
}

/**
 * Settings – Opening hours (W22, M02): the week and the special days that the practice page shows.
 * The practice team and practice management change them; a doctor without practice management reads
 * them (D17).
 */
export function HoursSettings(): ReactNode {
  const t = useTranslations('dashboard.settings');
  const locale = useLocale();
  const desk = useDesk();
  const { practiceId } = desk;
  const canEdit = hasPlanning(desk);
  const week = useGetOpeningHours(practiceId, { query: { retry: false } });
  const special = useListSpecialDays(practiceId, { query: { retry: false } });
  const [news, setNews] = useState('');
  const newsRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (news !== '') newsRef.current?.focus();
  }, [news]);
  const dayFormat = special.data === undefined ? undefined : practiceFormat(locale, special.data);
  return (
    <SettingsFrame current="hours">
      <p
        ref={newsRef}
        role="status"
        tabIndex={-1}
        className="text-body-default text-text-success outline-none empty:hidden"
      >
        {news}
      </p>
      <SettingsColumns
        start={
          <SettingsCard title={t('hoursTitle')} description={t('hoursBody')}>
            {week.data === undefined ? (
              <Waiting error={week.error} />
            ) : (
              <>
                <Week week={week.data} />
                {canEdit ? (
                  <div>
                    <HoursDialog week={week.data} onDone={setNews} />
                  </div>
                ) : (
                  <p className="text-body-small text-text-secondary">{t('readOnly')}</p>
                )}
              </>
            )}
          </SettingsCard>
        }
        end={
          <SettingsCard title={t('specialTitle')} description={t('specialBody')}>
            {special.data === undefined || dayFormat === undefined ? (
              <Waiting error={special.error} />
            ) : (
              <>
                {special.data.specialDays.length === 0 ? (
                  <p className="text-body-default text-text-secondary">{t('noSpecial')}</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border-subtle">
                    {special.data.specialDays.map((day) => (
                      <SpecialDayRow
                        key={day.id}
                        day={day}
                        format={dayFormat}
                        canEdit={canEdit}
                        onDone={setNews}
                      />
                    ))}
                  </ul>
                )}
                {canEdit ? (
                  <div>
                    <SpecialDayDialog
                      list={special.data}
                      onDone={(day) => {
                        setNews(t('addedSpecial', { date: dayFormat.dayLongWithYear(day.date) }));
                      }}
                    />
                  </div>
                ) : null}
              </>
            )}
          </SettingsCard>
        }
      />
    </SettingsFrame>
  );
}
