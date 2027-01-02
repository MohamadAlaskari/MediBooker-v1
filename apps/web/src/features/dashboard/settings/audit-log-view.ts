import type {
  AuditEventDtoCategory,
  AuditExportRowDto,
  AuditLogFilterDto,
  AuditPersonDto,
  AuditSummaryFilterDto,
} from '@medibooker/api-client';

/** The groups of events (D18), in the order of the filter. */
export const AUDIT_GROUPS = [
  'APPOINTMENT',
  'PATIENT',
  'TEAM',
  'SCHEDULE',
  'SERVICE',
  'SETTINGS',
  'AUDIT',
] as const satisfies readonly NonNullable<AuditEventDtoCategory>[];
export type AuditGroup = (typeof AUDIT_GROUPS)[number];

/** The ranges the filter offers, and the two fields for any other. */
export const PERIODS = ['DAYS_7', 'DAYS_30', 'DAYS_90', 'MONTHS_12', 'CUSTOM'] as const;
export type Period = (typeof PERIODS)[number];

/** The longest range the API answers: a leap year, both ends included. */
export const MAX_DAYS = 366;

const DAYS: Readonly<Record<Exclude<Period, 'CUSTOM'>, number>> = {
  DAYS_7: 7,
  DAYS_30: 30,
  DAYS_90: 90,
  MONTHS_12: MAX_DAYS,
};
const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Days of the practice's calendar, both included. */
export interface DayRange {
  readonly from: string;
  readonly to: string;
}

/** The last so many days up to today. */
export function lastDays(today: string, days: number): DayRange {
  const from = new Date(Date.parse(today) - (days - 1) * DAY_MS);
  return { from: from.toISOString().slice(0, 10), to: today };
}

/** Whether the API answers for these days: what someone types can be half a date, or a century. */
export function isAnswered({ from, to }: DayRange): boolean {
  if (!ISO_DATE.test(from) || !ISO_DATE.test(to)) return false;
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  return days >= 1 && days <= MAX_DAYS;
}

/** The person filter: everyone, anyone from support, or a membership of the team. */
export const EVERYONE = 'everyone';
export const ANY_SUPPORT = 'support';

/** The figures of the overview whose entries the log can show alone. */
export type Highlight = NonNullable<AuditLogFilterDto['highlight']>;

export interface AuditFilters {
  readonly period: Period;
  /** The days of `CUSTOM` that were last right. */
  readonly range: DayRange | undefined;
  readonly person: string;
  readonly patientId: string | undefined;
  readonly group: AuditGroup | undefined;
  /** A figure pressed in the overview. */
  readonly highlight: Highlight | undefined;
  /** An hour pressed in the overview, 0 to 23: this hour of every day. */
  readonly hour: number | undefined;
  /** Days pressed in the overview, each inside those before it: the last ones are shown. */
  readonly pressed: readonly DayRange[];
  /**
   * Also what a list only showed, where someone said so or said not to. Undefined as long as the
   * other filters decide it (`showsLists`).
   */
  readonly withLists: boolean | undefined;
}

export const NO_FILTERS: AuditFilters = {
  period: 'DAYS_7',
  range: undefined,
  person: EVERYONE,
  patientId: undefined,
  group: undefined,
  highlight: undefined,
  hour: undefined,
  pressed: [],
  withLists: undefined,
};

/** Whether the log is narrowed to one member of the team, for whom there is no overview (RT-106). */
export function isOneMember(person: string): boolean {
  return person !== EVERYONE && person !== ANY_SUPPORT;
}

/** The choice of a person. What was pressed in the overview goes where there is none. */
export function personChoice(person: string): Partial<AuditFilters> {
  return isOneMember(person)
    ? { person, highlight: undefined, hour: undefined, pressed: [] }
    : { person };
}

type ListFilters = Pick<AuditFilters, 'person' | 'patientId' | 'highlight' | 'withLists'>;

/**
 * Whether the overview counts what a list only showed, as the API does: for support, and outside the
 * opening hours. Nobody reads through a list then without it being seen.
 */
export function countsLists({
  person,
  highlight,
}: Pick<AuditFilters, 'person' | 'highlight'>): boolean {
  return person === ANY_SUPPORT || highlight === 'OUTSIDE_HOURS';
}

/** Where the log shows it without being asked: also who came across one patient in a list. */
function showsListsItself(filters: ListFilters): boolean {
  return filters.patientId !== undefined || countsLists(filters);
}

/** Whether the log shows what a list only showed: nearly all of it, and nothing anybody opened. */
export function showsLists(filters: ListFilters): boolean {
  return filters.withLists ?? showsListsItself(filters);
}

/** The choice of the box above the entries. What the other filters say anyway is not kept. */
export function listsChoice(filters: ListFilters, withLists: boolean): Partial<AuditFilters> {
  return { withLists: withLists === showsListsItself(filters) ? undefined : withLists };
}

/**
 * The filters after a choice. "Without what a list showed" was said about the entries until now:
 * another person, patient or figure is another question, whose answer hides nothing unasked.
 */
export function withChoice(filters: AuditFilters, next: Partial<AuditFilters>): AuditFilters {
  const isNewQuestion = 'person' in next || 'patientId' in next || 'highlight' in next;
  const withLists = isNewQuestion && filters.withLists === false ? undefined : filters.withLists;
  return { ...filters, withLists, ...next };
}

/** The days pressed so far and now these: they stand inside those that hold them, and no others. */
export function pressedWith(pressed: readonly DayRange[], days: DayRange): readonly DayRange[] {
  const isAround = ({ from, to }: DayRange): boolean =>
    from <= days.from && to >= days.to && (from !== days.from || to !== days.to);
  return [...pressed.filter(isAround), days];
}

/**
 * The days the filters ask for, once an answer has said which day it is on the practice's calendar.
 * Days of one's own begin with the last seven.
 */
export function daysOf(
  { period, range }: Pick<AuditFilters, 'period' | 'range'>,
  today: string | undefined,
): DayRange | undefined {
  if (period === 'CUSTOM' && range !== undefined) return range;
  if (today === undefined) return undefined;
  return lastDays(today, DAYS[period === 'CUSTOM' ? 'DAYS_7' : period]);
}

/**
 * The filters as the API takes them. The last seven days are its own default and go unsaid: only its
 * answer tells which day it is, and every other range counts from there.
 */
export function filterToSend(filters: AuditFilters, today: string | undefined): AuditLogFilterDto {
  const { period, range, person, patientId, group, highlight, hour, pressed } = filters;
  const isDefault = period === 'DAYS_7' || (period === 'CUSTOM' && range === undefined);
  const days = pressed.at(-1) ?? (isDefault ? undefined : daysOf({ period, range }, today));
  return {
    ...(days ?? {}),
    ...(person === ANY_SUPPORT
      ? { support: true }
      : person === EVERYONE
        ? {}
        : { personId: person }),
    ...(patientId === undefined ? {} : { patientId }),
    ...(group === undefined ? {} : { category: group }),
    ...(highlight === undefined ? {} : { highlight }),
    ...(hour === undefined ? {} : { hour }),
    ...(showsLists(filters) ? {} : { withoutLists: true }),
  };
}

/**
 * What the overview above a page of the log is asked for: the same filters, on the days of that
 * page. Which lists it counts the API decides (`countsLists`), and it counts nothing of one person.
 */
export function summaryFilterOf(
  { patientId, support, category, highlight, hour }: AuditLogFilterDto,
  { from, to }: DayRange,
): AuditSummaryFilterDto {
  return { from, to, patientId, support, category, highlight, hour };
}

/** What a person is in the log: a member's place on the team, or the kind of anybody else. */
export type Who =
  'MANAGEMENT' | 'STAFF' | 'DOCTOR' | 'PATIENT' | 'OPERATOR' | 'SUPPORT' | 'UNKNOWN';

export function whoOf({
  kind,
  role,
  managesPractice,
}: Pick<AuditPersonDto, 'kind' | 'role' | 'managesPractice'>): Who {
  if (kind !== 'MEMBER') return kind;
  return managesPractice ? 'MANAGEMENT' : (role ?? 'UNKNOWN');
}

/** The key of an action's text: `staff.second-factor.reset` is `staff_second_factor_reset`. */
export function eventKeyOf(action: string): string {
  return action.replaceAll(/[.-]/g, '_');
}

/** What the columns of the file are called, and the words in them. */
export interface FileWords {
  readonly headers: readonly [
    time: string,
    person: string,
    personKind: string,
    membership: string,
    support: string,
    group: string,
    event: string,
    code: string,
    recordKind: string,
    record: string,
    patient: string,
    entry: string,
  ];
  readonly personKind: (kind: AuditExportRowDto['actorKind']) => string;
  readonly group: (group: AuditExportRowDto['category']) => string;
  readonly event: (action: string) => string;
  readonly recordKind: (kind: AuditExportRowDto['subjectKind']) => string;
  readonly yesOrNo: (value: boolean) => string;
}

/**
 * What the file is called: its days, and what it does not hold, for whoever gets it without having
 * seen the page.
 */
export function auditFileNameOf(
  { from, to }: DayRange,
  filters: AuditFilters,
  words: { readonly name: string; readonly filtered: string; readonly withoutLists: string },
): string {
  const { person, patientId, group, highlight, hour } = filters;
  const isFiltered =
    person !== EVERYONE ||
    [patientId, group, highlight, hour].some((narrowed) => narrowed !== undefined);
  const parts = [
    words.name,
    from,
    to,
    ...(isFiltered ? [words.filtered] : []),
    ...(showsLists(filters) ? [] : [words.withoutLists]),
  ];
  return `${parts.join('-')}.csv`;
}

/**
 * Where a spreadsheet would begin to calculate, for a name can be anything: at the start of a cell,
 * and after any separator, because the computer that opens the file may split at another one than
 * this file does. Quotes do not help there: they stand in the middle of what it takes for a cell.
 */
const FORMULA = /(^|[,;\t\r\n])(?=\s*[=+\-@＝＋－＠])|^(?=[\t\r\n])/g;

function cellOf(value: string, separator: string): string {
  const text = value.replace(FORMULA, "$1'");
  return text.includes(separator) || /["\r\n]/.test(text)
    ? `"${text.replaceAll('"', '""')}"`
    : text;
}

/** Excel takes the separator of the computer's region: a comma where a decimal has a point. */
function separatorOf(locale: string): string {
  return locale === 'en' ? ',' : ';';
}

/**
 * The log as a file for the data protection officer (D18): the team by name, patients by their id
 * only, the times on the practice's clock. With a byte order mark, without which Excel reads Arabic
 * and umlauts wrong.
 */
export function auditFileOf(
  rows: readonly AuditExportRowDto[],
  timeZone: string,
  words: FileWords,
  locale: string,
): string {
  const separator = separatorOf(locale);
  // Sweden writes a moment as 2026-12-02 09:41:05, which every spreadsheet sorts and reads.
  const time = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone,
  });
  const lines = rows.map((row) => [
    time.format(new Date(row.at)),
    row.actorName ?? '',
    words.personKind(row.actorKind),
    row.actorMembershipId ?? '',
    words.yesOrNo(row.support),
    words.group(row.category),
    words.event(row.action),
    row.action,
    words.recordKind(row.subjectKind),
    row.subjectId ?? '',
    row.patientId ?? '',
    row.id,
  ]);
  const text = [words.headers, ...lines]
    .map((line) => line.map((cell) => cellOf(cell, separator)).join(separator))
    .join('\r\n');
  return `${String.fromCodePoint(0xfeff)}${text}\r\n`;
}
