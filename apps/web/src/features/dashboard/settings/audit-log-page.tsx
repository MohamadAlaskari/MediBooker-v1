'use client';

import {
  exportAuditEvents,
  isApiError,
  searchAuditEvents,
  useListTeam,
  useSearchDeskPatients,
  type AuditEventDto,
  type AuditLogFilterDto,
  type AuditLogSearchDto,
  type AuditPageDto,
  type AuditPersonDto,
} from '@medibooker/api-client';
import { isolate, isolateLtr } from '@medibooker/i18n';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { ArrowLeft, Calendar, ChevronDown, Download, Search, User } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Label } from 'react-aria-components';
import { ToneAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ComboBox } from '@/components/ui/combo-box';
import { EmptyState } from '@/components/ui/empty-state';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { TableRegion } from '@/components/ui/table-region';
import { practiceFormat, type PracticeFormat } from '@/lib/format';
import { saveFile } from '@/lib/save-file';
import { cn } from '@/lib/utils';
import { FormError } from '../../auth/form-parts';
import { useWaitOut, WaitNote } from '../../auth/wait-out';
import { useDesk } from '../desk-context';
import { useSettled } from '../pager';
import { CONTROL } from '../setup-parts';
import { nameOf, sortedTeam } from '../team-view';
import {
  ANY_SUPPORT,
  AUDIT_GROUPS,
  auditFileNameOf,
  auditFileOf,
  daysOf,
  eventKeyOf,
  EVERYONE,
  filterToSend,
  isAnswered,
  listsChoice,
  MAX_DAYS,
  NO_FILTERS,
  PERIODS,
  personChoice,
  showsLists,
  whoOf,
  withChoice,
  type AuditFilters,
  type DayRange,
} from './audit-log-view';
import { AuditOverview, PressedFilters } from './audit-overview';
import { OnlyFor } from './settings-parts';

const LABEL = 'text-label-default text-text-primary';
/** 16 between two columns, 20 at the edges of the table. */
const COLUMN = 'px-2 first:ps-5 last:pe-5';
const HEADER = `${COLUMN} py-3 text-start text-label-small text-text-secondary`;
const CELL = `${COLUMN} py-3 align-top text-body-default text-text-primary`;
const NO_BREAK_SPACE = String.fromCodePoint(0xa0);
const PAGE_SIZE = 50;
const SKELETON_ROWS = 6;
/** Per column, how long what stands there is. */
const SKELETON_WIDTHS = [
  ['w-[5.5rem]', 'w-[5rem]', 'w-[5.75rem]'],
  ['w-[9rem]', 'w-[7.5rem]', 'w-[9.5rem]'],
  ['w-[14rem]', 'w-[16rem]', 'w-[11rem]'],
  ['w-[10rem]', 'w-[12rem]', 'w-[8.5rem]'],
] as const;
const MATCHES_SHOWN = 5;
const MIN_QUERY_LENGTH = 2;
/** As many rows as the API puts into one file (`MAX_EXPORT_ROWS`). */
const EXPORT_MAX = 10_000;
/** No group: none of them has this key. */
const ALL = 'all';
/** The address of "Show in the audit log" (W15): no filter of a person or patient is ever in one. */
const SUPPORT_HASH = '#support';

/** What tells one event from another, in the words of the page. */
function useEventText(): (action: string) => string {
  const t = useTranslations('dashboard.auditEvents');
  return (action) => {
    const key = eventKeyOf(action);
    // An event this version of the page does not know yet still says what it is.
    return t.has(key as never) ? t(key as never) : isolateLtr(action);
  };
}

const FIRST_PAGE: Pick<AuditLogSearchDto, 'from' | 'to' | 'cursor'> = {};

/** The events of the filters, a page after the other. Nothing of them stays once the page is left. */
function useAuditEvents(practiceId: string, filter: AuditLogFilterDto) {
  return useInfiniteQuery({
    queryKey: [`/api/v1/practices/${practiceId}/audit-events/search`, filter] as const,
    queryFn: ({ pageParam, signal }) =>
      searchAuditEvents(practiceId, { ...filter, ...pageParam, limit: PAGE_SIZE }, { signal }),
    initialPageParam: FIRST_PAGE,
    // The days of the page before: at midnight "the last 7 days" would be others.
    getNextPageParam: ({ nextCursor, from, to }: AuditPageDto) =>
      nextCursor === null ? undefined : { cursor: nextCursor, from, to },
    gcTime: 0,
    // Opening the log is an entry of its own: only a person asks for it again.
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}

interface ChosenPatient {
  readonly id: string;
  readonly name: string;
}

/** One of the patients, found as in W8: what is typed goes in the body of a POST, never in a URL. */
function PatientFilter({
  chosen,
  onChoose,
}: {
  readonly chosen: ChosenPatient | undefined;
  readonly onChoose: (patient: ChosenPatient | undefined) => void;
}): ReactNode {
  const t = useTranslations('dashboard.auditLog');
  const patients = useTranslations('dashboard.patients');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const [text, setText] = useState(chosen?.name ?? '');
  const isSearch = (typed: string): boolean =>
    typed.trim().length >= MIN_QUERY_LENGTH && typed !== chosen?.name;
  const query = useSettled(text);
  const asks = isSearch(query) && isSearch(text);
  const found = useSearchDeskPatients(
    practiceId,
    { query: query.trim(), limit: MATCHES_SHOWN },
    // Gone from the client's cache as soon as no one shows it: a search names a person.
    { query: { enabled: asks, retry: false, gcTime: 0 } },
  );
  const { data } = found;
  const matches = asks ? (data?.items ?? []) : [];
  const fullName = (patient: { readonly firstName: string; readonly lastName: string }): string =>
    `${patient.firstName} ${patient.lastName}`;
  return (
    <ComboBox
      label={t('patient')}
      placeholder={t('patientPlaceholder')}
      Icon={Search}
      listLabel={t('patientResults')}
      clearLabel={t('clearPatient')}
      onClear={() => {
        setText('');
        onChoose(undefined);
      }}
      empty={
        asks && found.isError
          ? t('patientFailed')
          : asks && found.isSuccess
            ? t('noPatient')
            : t('searching')
      }
      items={matches}
      allowsEmptyCollection={isSearch(text)}
      inputValue={text}
      onInputChange={(typed) => {
        setText(typed);
        if (typed === '' && chosen !== undefined) onChoose(undefined);
      }}
      value={chosen?.id ?? null}
      onChange={(key) => {
        const patient = matches.find(({ id }) => id === key);
        if (patient === undefined) {
          // Left without choosing: the field says again what the log is narrowed to.
          setText(chosen?.name ?? '');
          return;
        }
        setText(fullName(patient));
        onChoose({ id: patient.id, name: fullName(patient) });
      }}
    >
      {(patient) => (
        <SelectItem id={patient.id} textValue={fullName(patient)}>
          <span className="flex flex-col py-2">
            <span className="text-label-default text-text-primary">
              <bdi>{fullName(patient)}</bdi>
            </span>
            {data === undefined ? null : (
              <span className="text-body-small text-text-secondary">
                {patients('born', {
                  date: practiceFormat(locale, data).calendarDate(patient.dateOfBirth),
                  age: patient.age,
                })}
              </span>
            )}
          </span>
        </SelectItem>
      )}
    </ComboBox>
  );
}

function DayField({
  label,
  value,
  max,
  invalidBy,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly max: string | undefined;
  /** The id of what is wrong with the days; undefined while nothing is. */
  readonly invalidBy: string | undefined;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        max={max}
        aria-invalid={invalidBy !== undefined || undefined}
        aria-describedby={invalidBy}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={`${CONTROL} w-full tablet:w-[13.75rem]`}
      />
    </div>
  );
}

/** The two days of "Choose dates". The log follows as soon as the API can answer for them. */
function CustomDays({
  start,
  today,
  onRange,
}: {
  /** The days shown until now. */
  readonly start: DayRange;
  readonly today: string | undefined;
  readonly onRange: (range: DayRange) => void;
}): ReactNode {
  const t = useTranslations('dashboard.auditLog');
  const wrongId = useId();
  const [range, setRange] = useState(start);
  const isWrong = !isAnswered(range);
  const invalidBy = isWrong ? wrongId : undefined;
  const change = (next: DayRange): void => {
    setRange(next);
    if (isAnswered(next)) onRange(next);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-4 tablet:flex-row tablet:gap-3">
        <DayField
          label={t('from')}
          value={range.from}
          max={today}
          invalidBy={invalidBy}
          onChange={(from) => {
            change({ ...range, from });
          }}
        />
        <DayField
          label={t('to')}
          value={range.to}
          max={today}
          invalidBy={invalidBy}
          onChange={(to) => {
            change({ ...range, to });
          }}
        />
      </div>
      {isWrong ? (
        <p id={wrongId} role="alert" className="text-body-small text-text-danger">
          {t('wrongDates', { max: String(MAX_DAYS) })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Who did it: the name, or the address of a member without one, and what the person is here. Someone
 * from support with both: they choose the name, and practice management let the address in.
 */
function PersonOf({ person }: { readonly person: AuditPersonDto }): ReactNode {
  const t = useTranslations('dashboard.auditLog');
  const who = whoOf(person);
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {person.name !== null ? (
          <span dir="auto" className="text-label-default">
            {person.name}
          </span>
        ) : person.email !== null ? (
          <span dir="ltr" className="text-label-default wrap-anywhere">
            {person.email}
          </span>
        ) : null}
        <Badge variant={who === 'SUPPORT' || who === 'OPERATOR' ? 'warning' : 'neutral'}>
          {t('who', { who })}
        </Badge>
      </span>
      {who === 'SUPPORT' && person.name !== null && person.email !== null ? (
        <span dir="ltr" className="text-body-small wrap-anywhere text-text-secondary">
          {person.email}
        </span>
      ) : null}
    </span>
  );
}

/** Which record it was about, never what a visit was for: the log does not know it (D18). */
function useRecordText(format: PracticeFormat): (subject: AuditEventDto['subject']) => string {
  const t = useTranslations('dashboard.auditLog');
  return ({ kind, name, startsAt }) => {
    if (kind === 'PRACTICE' || kind === 'OTHER') return t('nothing');
    if (kind === 'APPOINTMENT' && startsAt !== null) {
      // Whole: a date broken over two lines is hard to read, and a message cannot hold a style.
      const at = format.momentWithYear(startsAt).replaceAll(' ', NO_BREAK_SPACE);
      return name === null
        ? t('appointmentAt', { at })
        : t('appointmentOf', { name: isolate(name), at });
    }
    if (name === null) return t('recordKind', { kind });
    return kind === 'INVITATION' ? isolateLtr(name) : isolate(name);
  };
}

function EventRow({
  event,
  index,
  format,
  withYear,
}: {
  readonly event: AuditEventDto;
  readonly index: number;
  readonly format: PracticeFormat;
  readonly withYear: boolean;
}): ReactNode {
  const t = useTranslations('dashboard.auditLog');
  const textOf = useEventText();
  const recordOf = useRecordText(format);
  return (
    <tr
      data-row={index}
      tabIndex={-1}
      className="border-t border-border-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-focus"
    >
      <td className={`${CELL} whitespace-nowrap`}>
        <time dateTime={event.at}>
          {withYear ? format.momentWithYear(event.at) : format.moment(event.at)}
        </time>
      </td>
      <td className={CELL}>
        <PersonOf person={event.actor} />
      </td>
      <td className={CELL}>
        <span className="flex items-start gap-2">
          <Badge variant="neutral">{t('groupName', { group: event.category ?? 'OTHER' })}</Badge>
          <span className="min-w-0 flex-1 wrap-anywhere">{textOf(event.action)}</span>
        </span>
      </td>
      <td className={`${CELL} wrap-anywhere`}>{recordOf(event.subject)}</td>
    </tr>
  );
}

/** Where the rows are about to stand, no two in a row as long. */
function WaitingRows(): ReactNode {
  return Array.from({ length: SKELETON_ROWS }, (_, row) => (
    <tr key={row} className="border-t border-border-subtle">
      {SKELETON_WIDTHS.map((widths, column) => (
        <td key={column} className={`${COLUMN} py-4`}>
          <Skeleton className={widths[row % widths.length]} />
        </td>
      ))}
    </tr>
  ));
}

/**
 * W18 (D18): who did what in the practice and when, newest first, for practice management. Nothing
 * here changes an entry, nothing says what a visit was for, and opening the page is an entry too. The
 * filters stay in this page's memory: a person or a patient never stands in an address.
 */
function AuditLog(): ReactNode {
  const t = useTranslations('dashboard.auditLog');
  const file = useTranslations('dashboard.auditFile');
  const settings = useTranslations('dashboard.settings');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const textOf = useEventText();
  // Only ever drawn in the browser: the way in of the dashboard asks the API first.
  const [filters, setFilters] = useState<AuditFilters>(() => ({
    ...NO_FILTERS,
    person: window.location.hash === SUPPORT_HASH ? ANY_SUPPORT : EVERYONE,
  }));
  const [patient, setPatient] = useState<ChosenPatient | undefined>(undefined);
  // A new field after "Clear filters": what was typed goes with what was chosen.
  const [cleared, setCleared] = useState(0);
  // The calendar of the last answer: other filters start from it while their own is on the way.
  const [calendar, setCalendar] = useState<AuditPageDto | undefined>(undefined);
  const filter = filterToSend(filters, calendar?.today);
  const log = useAuditEvents(practiceId, filter);
  const newest = log.data?.pages[0];
  if (newest !== undefined && newest !== calendar) setCalendar(newest);
  const team = useListTeam(practiceId, { query: { retry: false } });
  const save = useMutation({
    mutationFn: (asked: AuditFilters) =>
      exportAuditEvents(practiceId, filterToSend(asked, calendar?.today)),
    gcTime: 0,
    onSuccess: ({ items, timeZone, from, to }, asked) => {
      const text = auditFileOf(
        items,
        timeZone,
        {
          headers: [
            file('time', { zone: timeZone }),
            file('person'),
            file('personKind'),
            file('membership'),
            file('support'),
            file('group'),
            file('event'),
            file('code'),
            file('recordKind'),
            file('record'),
            file('patient'),
            file('entry'),
          ],
          personKind: (kind) => (kind === 'MEMBER' ? file('member') : t('who', { who: kind })),
          group: (group) => t('groupName', { group: group ?? 'OTHER' }),
          event: textOf,
          recordKind: (kind) => t('recordKind', { kind }),
          yesOrNo: (value) => file(value ? 'yes' : 'no'),
        },
        locale,
      );
      const name = auditFileNameOf({ from, to }, asked, {
        name: file('name'),
        filtered: file('filtered'),
        withoutLists: file('withoutLists'),
      });
      saveFile(text, 'text/csv;charset=utf-8', name);
    },
  });
  const wait = useWaitOut(log.error);
  const filterFields = useRef<HTMLElement>(null);
  const entries = useRef<HTMLHeadingElement>(null);
  const table = useRef<HTMLElement>(null);
  const [firstNew, setFirstNew] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (firstNew === undefined) return;
    // The button that was pressed may be gone, and the reading goes on here.
    table.current
      ?.querySelector<HTMLElement>(`[data-row="${String(firstNew)}"]`)
      ?.focus({ preventScroll: true });
  }, [firstNew]);

  const format = calendar === undefined ? undefined : practiceFormat(locale, calendar);
  const days = daysOf(filters, calendar?.today);
  const number = new Intl.NumberFormat(locale);
  const events = log.data?.pages.flatMap(({ items }) => items) ?? [];
  const isEmpty = log.data !== undefined && events.length === 0;
  const withLists = showsLists(filters);
  const change = (next: Partial<AuditFilters>): void => {
    setFilters(withChoice(filters, next));
    setFirstNew(undefined);
    if (!save.isPending) save.reset();
  };
  const choosePatient = (next: ChosenPatient | undefined): void => {
    setPatient(next);
    change({ patientId: next?.id });
  };
  const toTheEntries = (): void => {
    entries.current?.focus();
  };
  const head = (text: string, width: string): ReactNode => (
    <th scope="col" className={`${HEADER} ${width}`}>
      {text}
    </th>
  );
  return (
    <div className="flex flex-col gap-6">
      <LinkButton
        variant="ghost"
        href={`/${locale}/dashboard/settings`}
        className="-ms-4 self-start"
      >
        <ArrowLeft aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
        {settings('title')}
      </LinkButton>
      <header className="flex flex-col gap-4 tablet:flex-row tablet:items-center tablet:justify-between tablet:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-heading-h1 text-text-primary">{t('title')}</h1>
          <p className="text-body-small text-text-secondary">{t('intro')}</p>
        </div>
        <div className="flex min-w-0 flex-col items-start gap-1 tablet:items-end">
          <Button
            variant="outline"
            isPending={save.isPending}
            onPress={() => {
              save.mutate(filters);
            }}
          >
            <Download aria-hidden data-icon="inline-start" />
            {t('export')}
          </Button>
          <p className="text-body-small text-balance text-text-secondary tablet:text-end">
            {t('exportNote', { max: number.format(EXPORT_MAX) })}{' '}
            {withLists ? null : <span className="tablet:block">{t('exportWithoutLists')}</span>}
          </p>
        </div>
      </header>
      {isApiError(save.error, 'AUDIT_EXPORT_TOO_LARGE') ? (
        <ToneAlert
          tone="danger"
          role="alert"
          title={t('tooLargeTitle', { max: number.format(EXPORT_MAX) })}
        >
          {t('tooLargeBody')}
        </ToneAlert>
      ) : (
        <FormError error={save.error} />
      )}
      <section
        ref={filterFields}
        aria-label={t('filters')}
        className="flex flex-col gap-4 tablet:gap-6"
      >
        <div className="grid grid-cols-1 items-start gap-x-3 gap-y-4 tablet:grid-cols-2 desktop:grid-cols-[18rem_13.75rem_minmax(0,1fr)_12.5rem]">
          <div>
            <Select
              value={filters.period}
              onChange={(key) => {
                const period = PERIODS.find((each) => each === key);
                if (period === undefined) return;
                change({ period, range: period === 'CUSTOM' ? days : undefined, pressed: [] });
              }}
            >
              <Label className={LABEL}>{t('period')}</Label>
              <SelectTrigger className="mt-2" Icon={Calendar} />
              <SelectContent>
                {PERIODS.map((period) => (
                  <SelectItem key={period} id={period} textValue={t('periodOption', { period })}>
                    {t('periodOption', { period })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filters.period === 'CUSTOM' || (days === undefined && log.isError) ? null : (
              <p className="mt-2 text-body-small text-text-secondary">
                {format === undefined || days === undefined
                  ? NO_BREAK_SPACE
                  : format.dayRange(days.from, days.to)}
              </p>
            )}
          </div>
          <Select
            value={filters.person}
            onChange={(key) => {
              change(personChoice(String(key)));
            }}
          >
            <Label className={LABEL}>{t('person')}</Label>
            <SelectTrigger className="mt-2" Icon={User} />
            <SelectContent>
              <SelectItem id={EVERYONE}>{t('everyone')}</SelectItem>
              <SelectItem id={ANY_SUPPORT}>{t('anySupport')}</SelectItem>
              {sortedTeam(team.data?.members ?? [], locale).map((member) => (
                <SelectItem key={member.id} id={member.id} textValue={nameOf(member)}>
                  <bdi className="wrap-anywhere">{nameOf(member)}</bdi>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <PatientFilter key={cleared} chosen={patient} onChoose={choosePatient} />
          <Select
            value={filters.group ?? ALL}
            onChange={(key) => {
              change({ group: AUDIT_GROUPS.find((group) => group === key) });
            }}
          >
            <Label className={LABEL}>{t('group')}</Label>
            <SelectTrigger className="mt-2" />
            <SelectContent>
              <SelectItem id={ALL}>{t('allGroups')}</SelectItem>
              {AUDIT_GROUPS.map((group) => (
                <SelectItem key={group} id={group} textValue={t('groupName', { group })}>
                  {t('groupName', { group })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {filters.period === 'CUSTOM' && days !== undefined ? (
          <CustomDays
            start={days}
            today={calendar?.today}
            onRange={(range) => {
              change({ range, pressed: [] });
            }}
          />
        ) : null}
      </section>
      {/* What only the eye would see: that the log is on the way, is empty, or was saved. */}
      <p role="status" className="sr-only">
        {log.isPending
          ? t('loading')
          : isEmpty
            ? t('emptyTitle')
            : save.isSuccess
              ? t('exportedNews')
              : ''}
      </p>
      <AuditOverview
        filters={filters}
        filter={filter}
        page={newest}
        hasFailed={log.isError && log.data === undefined}
        onChange={change}
        onGone={toTheEntries}
      />
      <div className="flex flex-col gap-3 tablet:flex-row tablet:flex-wrap tablet:items-center tablet:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h2 ref={entries} tabIndex={-1} className="text-heading-h2 text-text-primary">
            {t('entries')}
          </h2>
          {format === undefined ? null : (
            <PressedFilters
              filters={filters}
              format={format}
              onRemove={(without) => {
                change(without);
                // The button goes with what it took away.
                toTheEntries();
              }}
            />
          )}
        </div>
        <Checkbox
          isSelected={withLists}
          onChange={(isWanted) => {
            change(listsChoice(filters, isWanted));
          }}
        >
          {t('withLists')}
        </Checkbox>
      </div>
      {log.isError && log.data === undefined ? (
        <div className="flex flex-col items-start gap-3">
          <ToneAlert tone="danger" role="alert" title={t('failedTitle')}>
            {t('failedBody')}
          </ToneAlert>
          <Button
            variant="outline"
            isPending={log.isFetching || wait !== undefined}
            onPress={() => {
              void log.refetch();
            }}
          >
            {t('retry')}
          </Button>
          <WaitNote seconds={wait} />
        </div>
      ) : (
        <div className="rounded-lg border border-border-subtle bg-bg-surface">
          <TableRegion
            ref={table}
            label={t('title')}
            hasStops={false}
            className={cn('border-0', (isEmpty || log.hasNextPage) && 'rounded-b-none')}
          >
            <table className="w-full min-w-[60rem] text-start" aria-busy={log.isPending}>
              <caption className="sr-only">{t('title')}</caption>
              <thead className="bg-bg-subtle">
                <tr>
                  {head(t('time'), 'w-[15%]')}
                  {head(t('person'), 'w-[22%]')}
                  {head(t('event'), 'w-[36%]')}
                  {head(t('record'), 'w-[27%]')}
                </tr>
              </thead>
              <tbody>
                {log.isPending || format === undefined || calendar === undefined ? (
                  <WaitingRows />
                ) : (
                  events.map((event, index) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      index={index}
                      format={format}
                      withYear={calendar.from.slice(0, 4) !== calendar.to.slice(0, 4)}
                    />
                  ))
                )}
              </tbody>
            </table>
          </TableRegion>
          {isEmpty ? (
            <EmptyState
              Icon={Search}
              title={t('emptyTitle')}
              className="border-t border-border-subtle"
              action={
                <Button
                  size="large"
                  variant="outline"
                  onPress={() => {
                    setPatient(undefined);
                    setCleared(cleared + 1);
                    change(NO_FILTERS);
                    // This button goes with the empty list.
                    filterFields.current?.querySelector('button')?.focus();
                  }}
                >
                  {t('clearFilters')}
                </Button>
              }
            >
              {t('emptyBody')}
              {/* Nobody opens or exports anything in a list: there, showing them would add nothing. */}
              {withLists || filters.highlight !== undefined ? null : (
                <span className="mt-2 block">{t('emptyLists')}</span>
              )}
            </EmptyState>
          ) : null}
          {log.hasNextPage ? (
            <div className="flex flex-col items-center gap-3 border-t border-border-subtle p-4">
              {log.isFetchNextPageError ? (
                <ToneAlert tone="danger" role="alert" title={t('failedTitle')}>
                  {t('failedBody')}
                </ToneAlert>
              ) : null}
              <Button
                variant="outline"
                isPending={log.isFetchingNextPage || wait !== undefined}
                onPress={() => {
                  const shown = events.length;
                  void log.fetchNextPage().then(({ isError }) => {
                    if (!isError) setFirstNew(shown);
                  });
                }}
              >
                {t('more')}
                <ChevronDown aria-hidden data-icon="inline-end" />
              </Button>
              <WaitNote seconds={wait} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function AuditLogPage(): ReactNode {
  return (
    <OnlyFor capability="MANAGEMENT">
      <AuditLog />
    </OnlyFor>
  );
}
