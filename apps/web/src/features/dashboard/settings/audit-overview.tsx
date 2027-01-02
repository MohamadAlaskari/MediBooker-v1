'use client';

import {
  useSummarizeAuditEvents,
  type AuditLogFilterDto,
  type AuditPageDto,
  type AuditSummaryDto,
} from '@medibooker/api-client';
import { keepPreviousData } from '@tanstack/react-query';
import { ArrowLeft, Check, Clock, Download, FolderOpen, LifeBuoy, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { flushSync } from 'react-dom';
import { ToneAlert } from '@/components/ui/alert';
import { BarList } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { ColumnChart, type Column } from '@/components/ui/column-chart';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { StatToggle } from '@/components/ui/stat-card';
import { practiceFormat, type PracticeFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useWaitOut, WaitNote } from '../../auth/wait-out';
import { useDesk } from '../desk-context';
import {
  ANY_SUPPORT,
  AUDIT_GROUPS,
  countsLists,
  daysOf,
  EVERYONE,
  isOneMember,
  personChoice,
  pressedWith,
  summaryFilterOf,
  type AuditFilters,
  type DayRange,
  type Highlight,
} from './audit-log-view';
import {
  bandsOf,
  CHART_VIEWS,
  clockOfHour,
  densityOf,
  isBlank,
  viewOf,
  type ChartView,
} from './audit-overview-view';

type Change = (next: Partial<AuditFilters>) => void;

/** The four figures stand in four columns, and the diagram below them spans three. */
const COLUMNS = 'grid gap-3 tablet:gap-4 desktop:grid-cols-4';
const CARD = 'rounded-lg border border-border-default bg-bg-surface';
/** Of a figure or a group about to come, and of a day's column in percent of the diagram. */
const SKELETON_FIGURES = 4;
const SKELETON_GROUPS = 7;
const SKELETON_COLUMNS = ['72%', '24%', '18%', '88%', '80%', '76%', '36%'] as const;

/** The words that the figures, the diagram and what was pressed in them have in common. */
function useWords(format: PracticeFormat): {
  readonly entries: (count: number) => string;
  readonly days: (days: DayRange) => string;
  readonly hour: (hour: number) => string;
} {
  const t = useTranslations('dashboard.auditOverview');
  return {
    entries: (count) => t('entries', { count, shown: format.number(count) }),
    days: ({ from, to }) => (from === to ? format.dayWithYear(from) : format.dayRange(from, to)),
    hour: (hour) =>
      t('hours', {
        from: format.clock(clockOfHour(hour)),
        to: format.clock(clockOfHour(hour + 1)),
      }),
  };
}

function Figures({
  summary: { recordsOpened, exports, outsideHours, outsideHoursInLists, support },
  filters,
  format,
  onChange,
}: {
  readonly summary: AuditSummaryDto;
  readonly filters: AuditFilters;
  readonly format: PracticeFormat;
  readonly onChange: Change;
}): ReactNode {
  const t = useTranslations('dashboard.auditOverview');
  const isOnePatient = filters.patientId !== undefined;
  const { patients, times, ofPatients } = recordsOpened;
  const isBySupport = filters.person === ANY_SUPPORT;
  // Null together with the figure, as long as the practice has no opening hours.
  const inLists = outsideHoursInLists ?? 0;
  // A figure of nothing shows nothing: it can only be taken back.
  const highlight = (figure: Highlight, count: number) => {
    const isSelected = filters.highlight === figure;
    return {
      isSelected,
      onChange:
        count > 0 || isSelected
          ? (isPressed: boolean) => {
              onChange({ highlight: isPressed ? figure : undefined });
            }
          : undefined,
    };
  };
  return (
    <ul className={cn(COLUMNS, 'grid-cols-2')}>
      <li>
        <StatToggle
          label={t('opened')}
          value={format.number(isOnePatient ? times : patients)}
          hint={
            isOnePatient
              ? t('openedOfPatient')
              : t('openedHint', {
                  all: ofPatients,
                  patients: format.number(ofPatients),
                  times,
                  shown: format.number(times),
                })
          }
          Icon={FolderOpen}
          {...highlight('RECORDS_OPENED', times)}
        />
      </li>
      <li>
        <StatToggle
          label={t('exports')}
          value={format.number(exports)}
          hint={t('exportsHint')}
          Icon={Download}
          {...highlight('EXPORTS', exports)}
        />
      </li>
      <li>
        <StatToggle
          label={t('outsideHours')}
          value={outsideHours === null ? '–' : format.number(outsideHours)}
          hint={
            outsideHours === null
              ? t('noOpeningHours')
              : inLists === 0
                ? t('outsideHoursHint')
                : t('outsideHoursWithLists', { count: inLists, shown: format.number(inLists) })
          }
          Icon={Clock}
          {...highlight('OUTSIDE_HOURS', (outsideHours ?? 0) + inLists)}
        />
      </li>
      <li>
        <StatToggle
          label={t('support')}
          value={format.number(support)}
          hint={t('supportHint')}
          Icon={LifeBuoy}
          isSelected={isBySupport}
          onChange={
            support > 0 || isBySupport
              ? (isPressed) => {
                  onChange(personChoice(isPressed ? ANY_SUPPORT : EVERYONE));
                }
              : undefined
          }
        />
      </li>
    </ul>
  );
}

const NUMBER_ROW =
  'flex min-h-touch-target w-full items-center gap-2 text-body-small tablet:min-h-8';

/** The same as the diagram in numbers, and its larger targets: every row does what its column does. */
function Numbers({
  labelledBy,
  of,
  columns,
  chosen,
  format,
  onPress,
}: {
  readonly labelledBy: string;
  /** What a row stands for: a day, a week, a month or an hour. */
  readonly of: string;
  readonly columns: readonly Column[];
  readonly chosen: number | null | undefined;
  readonly format: PracticeFormat;
  readonly onPress: (index: number) => void;
}): ReactNode {
  const t = useTranslations('dashboard.auditOverview');
  return (
    <table aria-labelledby={labelledBy} className="w-full">
      <thead>
        <tr>
          <th scope="col" className="pb-2 text-start text-label-small text-text-secondary">
            {of}
          </th>
          <th scope="col" className="pb-2 text-end text-label-small text-text-secondary">
            {t('count')}
          </th>
        </tr>
      </thead>
      <tbody>
        {columns.map(({ count, tip }, index) => {
          const isChosen = index === chosen;
          return (
            <tr
              key={index}
              className={cn('border-t border-border-subtle', isChosen && 'bg-bg-brand-subtle')}
            >
              <th scope="row" className="text-start">
                {count > 0 || isChosen ? (
                  <ButtonPrimitive
                    aria-pressed={chosen === undefined ? undefined : isChosen}
                    onPress={() => {
                      onPress(index);
                    }}
                    className={cn(
                      NUMBER_ROW,
                      'cursor-default rounded-sm text-start text-text-primary data-[focus-visible]:outline-2 data-[focus-visible]:-outline-offset-2 data-[focus-visible]:outline-border-focus data-[hovered]:underline',
                    )}
                  >
                    {tip.of}
                    {isChosen ? <Check aria-hidden className="size-4 text-icon-brand" /> : null}
                  </ButtonPrimitive>
                ) : (
                  <span className={cn(NUMBER_ROW, 'text-text-secondary')}>{tip.of}</span>
                )}
              </th>
              <td
                className={cn(
                  'tabular-times text-end text-body-small',
                  count === 0 ? 'text-text-secondary' : 'text-text-primary',
                )}
              >
                {format.number(count)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** How many entries there were when: day after day, or at which time of the day. */
function Entries({
  summary,
  filters,
  format,
  chosenView,
  onView,
  asNumbers,
  onAsNumbers,
  onChange,
}: {
  readonly summary: AuditSummaryDto;
  readonly filters: AuditFilters;
  readonly format: PracticeFormat;
  readonly chosenView: ChartView;
  readonly onView: (view: ChartView) => void;
  readonly asNumbers: boolean;
  readonly onAsNumbers: (asNumbers: boolean) => void;
  readonly onChange: Change;
}): ReactNode {
  const t = useTranslations('dashboard.auditOverview');
  const words = useWords(format);
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const { overTime, byHour, unit, total } = summary;
  const view = viewOf(chosenView, summary);
  const isByHour = view === 'HOURS';
  const columns: readonly Column[] = isByHour
    ? byHour.map((count, hour) => ({
        count,
        label: [format.clock(clockOfHour(hour))],
        name: t('column', { when: words.hour(hour), shown: format.number(count) }),
        tip: { count: words.entries(count), of: words.hour(hour) },
      }))
    : overTime.map(({ from, to, count }) => {
        const isDay = unit === 'DAY';
        const label =
          unit === 'MONTH'
            ? [format.monthShort(from)]
            : isDay && densityOf(unit, overTime.length).wide === 1
              ? [format.weekdayShort(from), format.dayOfMonth(from)]
              : [format.dayAndMonth(from)];
        const name = isDay ? format.dayLong(from) : format.dayRange(from, to);
        return {
          count,
          label,
          name: t('column', { when: name, shown: format.number(count) }),
          tip: {
            count: words.entries(count),
            of: isDay ? format.day(from) : format.dayRange(from, to),
          },
        };
      });
  const chosen = isByHour ? (filters.hour ?? null) : undefined;
  const bands = isByHour ? bandsOf(summary.openHours) : [];

  // The days around those shown now: the pressed ones before the last, or those of the period.
  const isPressed = filters.pressed.length > 0;
  const around = filters.pressed.at(-2) ?? daysOf(filters, summary.today);
  const press = (index: number): void => {
    if (isByHour) {
      onChange({ hour: index === filters.hour ? undefined : index });
      return;
    }
    const days = overTime[index];
    if (days === undefined) return;
    // The pressed column goes with its diagram. The way back is where the keyboard waits.
    flushSync(() => {
      onChange({ pressed: pressedWith(filters.pressed, { from: days.from, to: days.to }) });
    });
    back.current?.focus();
  };
  const days = words.days(summary);
  return (
    <div className={cn(CARD, 'flex min-w-0 flex-col gap-4 px-5 pt-5 pb-3 desktop:col-span-3')}>
      <div className="flex flex-col gap-4 tablet:flex-row tablet:items-start tablet:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h3
            ref={title}
            id={titleId}
            tabIndex={-1}
            className="self-start text-heading-h3 text-text-primary"
          >
            {words.entries(total)}
          </h3>
          <p className="text-body-small text-text-secondary">
            {filters.hour === undefined
              ? days
              : t('daysAndHours', { days, hours: words.hour(filters.hour) })}
          </p>
        </div>
        <div className="flex flex-col gap-2 tablet:flex-row tablet:flex-wrap tablet:justify-end tablet:gap-4">
          {isPressed && around !== undefined ? (
            <Button
              ref={back}
              variant="ghost"
              onPress={() => {
                flushSync(() => {
                  onChange({ pressed: filters.pressed.slice(0, -1), hour: undefined });
                });
                title.current?.focus();
              }}
              className="-ms-4 self-start text-start whitespace-normal tablet:ms-0"
            >
              <ArrowLeft aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
              {t('back', { days: words.days(around) })}
            </Button>
          ) : null}
          {summary.from === summary.to ? null : (
            <SegmentedControl
              label={t('view')}
              segments={CHART_VIEWS.map((id) => ({
                id,
                text: t(id === 'DAYS' ? 'overTime' : 'byHour'),
              }))}
              value={view}
              onChange={onView}
            />
          )}
        </div>
      </div>
      {asNumbers ? (
        <Numbers
          labelledBy={titleId}
          of={t('unit', { unit: isByHour ? 'HOUR' : unit })}
          columns={columns}
          chosen={chosen}
          format={format}
          onPress={press}
        />
      ) : (
        <ColumnChart
          labelledBy={titleId}
          columns={columns}
          density={densityOf(isByHour ? 'HOUR' : unit, columns.length)}
          countFrom={isByHour ? 'FIRST' : 'LAST'}
          format={format.number}
          bands={bands}
          {...(chosen === undefined ? {} : { chosen })}
          onPress={press}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-secondary">
          {bands.length === 0 || asNumbers ? null : (
            <span className="flex items-center gap-2">
              <span aria-hidden className="size-3 border border-border-default bg-bg-subtle" />
              {t('openingHours')}
            </span>
          )}
          <span>{t(countsLists(filters) ? 'withLists' : 'withoutLists')}</span>
        </p>
        {/* On a line of its own, as on a phone, its words begin where the line above does. */}
        <Button
          variant="ghost"
          onPress={() => {
            onAsNumbers(!asNumbers);
          }}
          className="-ms-4"
        >
          {t(asNumbers ? 'showChart' : 'showNumbers')}
        </Button>
      </div>
    </div>
  );
}

/** Where the figures, the diagram and the groups are about to stand. */
function WaitingOverview(): ReactNode {
  return (
    <div className="flex flex-col gap-3 tablet:gap-4">
      <div className={cn(COLUMNS, 'grid-cols-2')}>
        {Array.from({ length: SKELETON_FIGURES }, (_, index) => (
          <div key={index} className={cn(CARD, 'flex flex-col gap-3 p-4')}>
            <Skeleton className="w-3/4" />
            <Skeleton className="h-6 w-1/4" />
            <Skeleton className="w-full" />
          </div>
        ))}
      </div>
      <div className={cn(COLUMNS, 'grid-cols-1')}>
        <div className={cn(CARD, 'flex flex-col gap-4 p-5 desktop:col-span-3')}>
          <Skeleton className="h-5 w-1/4" />
          <Skeleton className="w-1/3" />
          <div className="flex h-[12.5rem] items-end border-b border-border-default">
            {SKELETON_COLUMNS.map((height, index) => (
              <span key={index} className="flex h-full flex-1 items-end justify-center">
                <span className="block w-6" style={{ height }}>
                  <Skeleton className="h-full rounded-b-none" />
                </span>
              </span>
            ))}
          </div>
        </div>
        <div className={cn(CARD, 'flex flex-col gap-6 p-5')}>
          <Skeleton className="h-5 w-2/3" />
          {Array.from({ length: SKELETON_GROUPS }, (_, index) => (
            <Skeleton key={index} className="w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The overview above the log (M03 part 3c): how much happened, when and of which kind, and a way to
 * exactly these entries from each of its numbers. It is there to notice what is out of the ordinary
 * around the patients' data. Nothing in it counts what one member of the team did (RT-106), and for
 * one member there is none.
 */
export function AuditOverview({
  filters,
  filter,
  page,
  hasFailed,
  onChange,
  onGone,
}: {
  readonly filters: AuditFilters;
  /** The same as the log was asked with. */
  readonly filter: AuditLogFilterDto;
  /** The first page of the log for these filters, or undefined until it has come. */
  readonly page: AuditPageDto | undefined;
  /** Whether that page could not be loaded: then there is nothing to give an overview of. */
  readonly hasFailed: boolean;
  readonly onChange: Change;
  /** Called when what had the focus here is gone. */
  readonly onGone: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.auditOverview');
  const log = useTranslations('dashboard.auditLog');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const headingId = useId();
  const [chosenView, setChosenView] = useState<ChartView>('DAYS');
  const [asNumbers, setAsNumbers] = useState(false);
  const isOne = isOneMember(filters.person);
  const summary = useSummarizeAuditEvents(
    practiceId,
    page === undefined ? {} : summaryFilterOf(filter, page),
    {
      query: {
        // After the log itself, on the same days: together they are one look at it, and one entry.
        // Also when the log shows nothing: it may hide what a list showed to support, or at night.
        enabled: page !== undefined && !isOne,
        placeholderData: keepPreviousData,
        gcTime: 0,
        staleTime: Number.POSITIVE_INFINITY,
        retry: false,
      },
    },
  );
  const wait = useWaitOut(summary.error);
  const { data, isPlaceholderData } = summary;
  const isNothing = hasFailed || (data !== undefined && isBlank(data));
  const isGone = isNothing || summary.isError;
  const wasPressed = useRef(false);
  useEffect(() => {
    if (!isGone) return;
    if (wasPressed.current && document.activeElement === document.body) onGone();
    wasPressed.current = false;
  }, [isGone, onGone]);

  if (isOne) {
    return <ToneAlert title={t('onePersonTitle')}>{t('onePersonBody')}</ToneAlert>;
  }
  if (isNothing) return null;
  if (summary.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ToneAlert tone="danger" role="alert" title={t('failedTitle')}>
          {t('failedBody')}
        </ToneAlert>
        <Button
          variant="outline"
          isPending={wait !== undefined}
          onPress={() => {
            void summary.refetch();
            // This button goes with what it says.
            onGone();
          }}
        >
          {log('retry')}
        </Button>
        <WaitNote seconds={wait} />
      </div>
    );
  }
  if (data === undefined) return <WaitingOverview />;
  const format = practiceFormat(locale, data);
  const change: Change = (next) => {
    wasPressed.current = true;
    onChange(next);
  };
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={isPlaceholderData}
      className={cn('flex flex-col gap-3 tablet:gap-4', isPlaceholderData && 'opacity-60')}
    >
      <h2 id={headingId} className="sr-only">
        {t('title')}
      </h2>
      {/* What only the eye would see: that the numbers are now those of other filters. */}
      <p role="status" className="sr-only">
        {isPlaceholderData
          ? ''
          : t('entries', { count: data.total, shown: format.number(data.total) })}
      </p>
      <Figures summary={data} filters={filters} format={format} onChange={change} />
      {/* Without opening hours nothing is measured by them. */}
      {data.hoursChangedAt === null || data.outsideHours === null ? null : (
        <p className="text-body-small text-text-secondary">
          {t('hoursChanged', { at: format.momentWithYear(data.hoursChangedAt) })}
        </p>
      )}
      {/* Nothing but what a figure counts: there is no course of it, and no group. */}
      {data.total === 0 ? null : (
        <div className={cn(COLUMNS, 'grid-cols-1')}>
          <Entries
            summary={data}
            filters={filters}
            format={format}
            chosenView={chosenView}
            onView={setChosenView}
            asNumbers={asNumbers}
            onAsNumbers={setAsNumbers}
            onChange={change}
          />
          <BarList
            title={<h3 className="text-heading-h3 text-text-primary">{t('groups')}</h3>}
            bars={data.groups.map(({ category, count }) => ({
              id: category ?? 'OTHER',
              name: log('groupName', { group: category ?? 'OTHER' }),
              count,
              isFixed: category === null,
            }))}
            format={format.number}
            chosen={filters.group}
            onChange={(id) => {
              change({ group: AUDIT_GROUPS.find((group) => group === id) });
            }}
          />
        </div>
      )}
    </section>
  );
}

/** What was pressed in the overview, beside the title of the entries: each goes with its button. */
export function PressedFilters({
  filters: { highlight, hour, pressed },
  format,
  onRemove,
}: {
  readonly filters: AuditFilters;
  readonly format: PracticeFormat;
  readonly onRemove: Change;
}): ReactNode {
  const t = useTranslations('dashboard.auditOverview');
  const log = useTranslations('dashboard.auditLog');
  const words = useWords(format);
  const days = pressed.at(-1);
  const names: Readonly<Record<Highlight, string>> = {
    RECORDS_OPENED: t('opened'),
    EXPORTS: t('exports'),
    OUTSIDE_HOURS: t('outsideHours'),
  };
  const chip = (text: string, without: Partial<AuditFilters>): ReactNode => (
    <Button
      variant="outline"
      aria-label={log('removeFilter', { filter: text })}
      onPress={() => {
        onRemove(without);
      }}
    >
      {text}
      <X aria-hidden data-icon="inline-end" />
    </Button>
  );
  return (
    <>
      {highlight === undefined ? null : chip(names[highlight], { highlight: undefined })}
      {days === undefined ? null : chip(words.days(days), { pressed: [] })}
      {hour === undefined ? null : chip(words.hour(hour), { hour: undefined })}
    </>
  );
}
