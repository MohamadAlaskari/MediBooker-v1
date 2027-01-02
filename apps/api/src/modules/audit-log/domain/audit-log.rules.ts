import { SUPPORT_AUDIT } from '../../staff/domain/support-access.rules.js';

/**
 * The practice's audit log as practice management reads it (W18, D18): the groups of actions it
 * narrows to, what each action happened to, who wrote a row, and where a page stops. The log holds
 * constants and ids only (`PracticeAudit`); these rules name them.
 */

/** The groups of actions W18 narrows the log to. */
export const AUDIT_CATEGORIES = [
  'PATIENT',
  'APPOINTMENT',
  'TEAM',
  'SCHEDULE',
  'SERVICE',
  'SETTINGS',
  'AUDIT',
] as const;

export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

const CATEGORY_PREFIXES: Readonly<Record<AuditCategory, readonly string[]>> = {
  PATIENT: ['patient.'],
  APPOINTMENT: ['appointment.'],
  TEAM: ['staff.'],
  SCHEDULE: ['opening_hours.', 'special_day.', 'working_hours.', 'absence.', 'slots.', 'slot.'],
  SERVICE: ['service.'],
  SETTINGS: ['settings.', 'practice_page.', 'theme.'],
  AUDIT: ['audit.'],
};

/** The prefixes of a group's actions, for the query that narrows the log to it. */
export function prefixesOf(category: AuditCategory): readonly string[] {
  return CATEGORY_PREFIXES[category];
}

/** The group of an action; null for one that no group names, which the log still shows. */
export function categoryOf(action: string): AuditCategory | null {
  return (
    AUDIT_CATEGORIES.find((category) =>
      CATEGORY_PREFIXES[category].some((prefix) => action.startsWith(prefix)),
    ) ?? null
  );
}

/**
 * What a list showed (BR-18): a row for every name in it and everyone who looked, so by far the most
 * of the log. The log can leave them out, and the summary counts them only where they are what it is
 * about (`countsLists`).
 */
export const LIST_ACTIONS = ['appointment.list', 'patient.list'] as const;

/** What the summary counts on its own, and what the log narrows to: exactly the entries counted. */
export const AUDIT_HIGHLIGHTS = ['RECORDS_OPENED', 'EXPORTS', 'OUTSIDE_HOURS'] as const;

export type AuditHighlight = (typeof AUDIT_HIGHLIGHTS)[number];

/** What the subject id of a row is, by its action. */
export const AUDIT_SUBJECT_KINDS = [
  'PATIENT',
  'APPOINTMENT',
  'MEMBERSHIP',
  'DOCTOR',
  'INVITATION',
  'SERVICE',
  'PRACTICE',
  'OTHER',
] as const;

export type AuditSubjectKind = (typeof AUDIT_SUBJECT_KINDS)[number];

/** A doctor, not a membership: the link of an account and a doctor (M04), and a doctor's hours. */
const DOCTOR_ACTIONS: ReadonlySet<string> = new Set([
  'staff.provider.link',
  'staff.provider.unlink',
  'working_hours.replace',
]);

/** The practice itself, besides its settings (M01): its opening hours, and a slot generation. */
const PRACTICE_ACTIONS: ReadonlySet<string> = new Set(['opening_hours.replace', 'slots.generate']);

/** The log narrowed to one member of the team: a row of its own, which names them. */
const MEMBER_ACTIONS: ReadonlySet<string> = new Set(['audit.read_member', 'audit.export_member']);

/**
 * What a row happened to. A read of the audit log names the patient it was narrowed to, or none, and
 * a row beside it the member; special days, absences and single slots are `OTHER`, shown by their
 * action alone.
 */
export function subjectKindOf(action: string): AuditSubjectKind {
  if (DOCTOR_ACTIONS.has(action)) return 'DOCTOR';
  if (MEMBER_ACTIONS.has(action)) return 'MEMBERSHIP';
  if (PRACTICE_ACTIONS.has(action) || categoryOf(action) === 'SETTINGS') return 'PRACTICE';
  if (action.startsWith('patient.') || action.startsWith('audit.')) return 'PATIENT';
  if (action.startsWith('appointment.')) return 'APPOINTMENT';
  // A support access is an invitation too, for a time (M03 part 3b).
  if (/^staff\.(?:invitation|support)\./.test(action)) return 'INVITATION';
  if (/^staff\.(?:profile|page|photo|consent)\./.test(action)) return 'DOCTOR';
  if (action.startsWith('staff.')) return 'MEMBERSHIP';
  if (action.startsWith('service.')) return 'SERVICE';
  return 'OTHER';
}

/**
 * What a person does as a patient of the practice, with their own account: a person on the team who
 * is also a patient there is shown as the patient for these.
 */
export const PATIENT_SELF_ACTIONS: readonly string[] = [
  'patient.join',
  'patient.update',
  'appointment.book',
  'appointment.cancel',
  'appointment.reschedule',
];

export function isPatientSelfAction(action: string): boolean {
  return PATIENT_SELF_ACTIONS.includes(action);
}

/**
 * What is done about a support access from the practice's side: the rows are marked as support
 * (ADR 0005 §9.4), but nobody from support wrote them.
 */
export const SUPPORT_GRANT_ACTIONS: readonly string[] = [
  SUPPORT_AUDIT.grant,
  SUPPORT_AUDIT.resend,
  SUPPORT_AUDIT.withdraw,
  SUPPORT_AUDIT.end,
];

/** Whether someone from support wrote a row: all they do is marked, their acceptance included. */
export function isBySupport(row: { readonly action: string; readonly support: boolean }): boolean {
  return row.support && !SUPPORT_GRANT_ACTIONS.includes(row.action);
}

/** Who wrote a row: an account (`user:<id>`), an operator's command, or something else. */
export type AuditWriter =
  | { readonly kind: 'ACCOUNT'; readonly userId: string }
  | { readonly kind: 'OPERATOR' }
  | { readonly kind: 'UNKNOWN' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The writer of a row. An operator's name stays in the log: the view says "operator" only. */
export function writerOf(actor: string): AuditWriter {
  if (actor.startsWith('operator:')) return { kind: 'OPERATOR' };
  const userId = actor.startsWith('user:') ? actor.slice('user:'.length) : '';
  return UUID.test(userId)
    ? { kind: 'ACCOUNT', userId: userId.toLowerCase() }
    : { kind: 'UNKNOWN' };
}

/** The longest span of days one page or one export covers: a year. */
export const MAX_AUDIT_DAYS = 366;

/** The days a page covers when it names no first day: the last week, today included. */
export const DEFAULT_AUDIT_DAYS = 7;

/** An export holds at most this many rows; a longer one is narrowed first. */
export const MAX_EXPORT_ROWS = 10_000;

/** A read of the log by the same person, for the same patient or none, within these minutes is one. */
export const READ_AUDIT_MINUTES = 10;

/**
 * The audit actions of the log itself: opening it is audited too (D18). Narrowed to one member of
 * the team, it is two rows: the read as always, and one that names whose work was looked at.
 */
export const AUDIT_LOG_AUDIT = {
  read: 'audit.read',
  readMember: 'audit.read_member',
  export: 'audit.export',
  exportMember: 'audit.export_member',
} as const;

/**
 * Somebody of the team opened a patient's data, as `RECORDS_OPENED` counts it: the record, or an
 * appointment with its service, the patient's contacts and their note.
 */
export const RECORD_OPENED_ACTION = 'patient.read';
export const APPOINTMENT_OPENED_ACTION = 'appointment.read';
export const RECORDS_OPENED_ACTIONS: readonly string[] = [
  RECORD_OPENED_ACTION,
  APPOINTMENT_OPENED_ACTION,
];

/**
 * What changes when the practice is open. Each change also changes what is outside the opening hours
 * on the days before it, which are measured by the hours as they are now.
 */
export const HOURS_CHANGED_ACTIONS: readonly string[] = [
  'opening_hours.replace',
  'special_day.create',
  'special_day.delete',
];

/**
 * Data that left the practice as a file, one row each: a patient's copy (Art. 15) and the log. The
 * rows beside them (an appointment in a copy, the member a log was narrowed to) are no further file.
 */
export const EXPORT_ACTIONS: readonly string[] = ['patient.export', AUDIT_LOG_AUDIT.export];

/** Where a page stopped: the time of its last row and its id, which breaks a tie. */
export interface AuditPosition {
  readonly at: Date;
  readonly id: string;
}

const POSITION =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export function positionOf({ at, id }: AuditPosition): string {
  return `${at.toISOString()}|${id}`;
}

/** The position in a cursor, or undefined for text that is none: a page answers that alike. */
export function parsePosition(text: string): AuditPosition | undefined {
  const [, time, id] = POSITION.exec(text) ?? [];
  if (time === undefined || id === undefined) return undefined;
  const at = new Date(time);
  return Number.isNaN(at.getTime()) ? undefined : { at, id };
}
