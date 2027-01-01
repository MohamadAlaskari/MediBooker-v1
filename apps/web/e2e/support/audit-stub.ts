/**
 * The audit log (W18, D18) as the API answers it: the same synthetic entries for everyone of practice
 * management, newest first, narrowed and paged as the API does, and the export without the names of
 * patients. What is written and who may read it, `audit-log.int-spec.ts` of the API proves.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AuditEventDto,
  AuditExportRowDto,
  AuditLogFilterDto,
  AuditLogSearchDto,
  AuditPersonDto,
  AuditSubjectDto,
} from '@medibooker/api-client';
import { bodyOf, problem, respond } from './answers.ts';
import { can, SETTINGS, TODAY, type DeskAccess } from './desk-stub.ts';
import { SUPPORT_MEMBERSHIP_ID, SUPPORT_PERSON } from './support-access-stub.ts';

const PATH = /^\/api\/v1\/practices\/[^/]+\/audit-events\/(search|export)$/;
const DAY_MS = 86_400_000;
const RIYADH_OFFSET_MS = 3 * 3_600_000;
const DEFAULT_LIMIT = 50;
/** A longer range than this holds more rows than one file, as the stub tells it. */
const MAX_EXPORT_DAYS = 200;
/** So many entries of the day before that there is a second page. */
const QUIET_ENTRIES = 52;

const NOBODY = { name: null, email: null, role: null, managesPractice: false } as const;

/** The people of the stub team (team-stub.ts), by the last digit of their membership. */
function member(
  digit: number,
  name: string,
  role: 'STAFF' | 'DOCTOR',
  managesPractice = false,
): AuditPersonDto {
  return {
    kind: 'MEMBER',
    membershipId: `80000000-0000-4000-8000-00000000000${String(digit)}`,
    patientId: null,
    name,
    email: `${name.toLowerCase().replace(' ', '.')}@example.test`,
    role,
    managesPractice,
  };
}

const MANAGER = { ...member(1, 'Rana Example', 'STAFF', true), name: null };
const LINA = member(2, 'Lina Example', 'DOCTOR');
const SARA = member(3, 'Sara Example', 'STAFF');
const ANNA: AuditPersonDto = {
  ...SUPPORT_PERSON,
  kind: 'SUPPORT',
  membershipId: SUPPORT_MEMBERSHIP_ID,
  patientId: null,
  role: 'STAFF',
  managesPractice: false,
};
const OPERATOR: AuditPersonDto = {
  ...NOBODY,
  kind: 'OPERATOR',
  membershipId: null,
  patientId: null,
};
const UNKNOWN: AuditPersonDto = { ...OPERATOR, kind: 'UNKNOWN' };

/** A patient of the desk (desk-stub.ts), by the last digit of their id. */
function patientId(digit: number): string {
  return `50000000-0000-4000-8000-00000000000${String(digit)}`;
}

function asPatient(digit: number, name: string): AuditPersonDto {
  return { ...OPERATOR, kind: 'PATIENT', patientId: patientId(digit), name };
}

function subject(
  kind: AuditSubjectDto['kind'],
  overrides: Partial<AuditSubjectDto> = {},
): AuditSubjectDto {
  return { kind, id: null, name: null, patientId: null, startsAt: null, ...overrides };
}

function aPatient(digit: number, name: string): AuditSubjectDto {
  return subject('PATIENT', { id: patientId(digit), patientId: patientId(digit), name });
}

function entry(
  index: number,
  at: string,
  actor: AuditPersonDto,
  category: AuditEventDto['category'],
  action: string,
  about: AuditSubjectDto,
  support = false,
): AuditEventDto {
  return {
    id: `90000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    at,
    action,
    category,
    actor,
    subject: about,
    support,
  };
}

const ENTRIES: readonly AuditEventDto[] = [
  entry(1, '2026-11-08T06:55:00.000Z', MANAGER, 'AUDIT', 'audit.read', subject('PATIENT')),
  entry(
    2,
    '2026-11-08T06:41:00.000Z',
    SARA,
    'PATIENT',
    'patient.read',
    aPatient(2, 'Mona Example'),
  ),
  entry(
    3,
    '2026-11-08T06:30:00.000Z',
    asPatient(5, 'Yusuf Example'),
    'APPOINTMENT',
    'appointment.cancel',
    subject('APPOINTMENT', {
      id: '40000000-0000-4000-8000-000000000005',
      patientId: patientId(5),
      name: 'Yusuf Example',
      startsAt: '2026-11-08T08:30:00Z',
    }),
  ),
  entry(
    4,
    '2026-11-08T06:20:00.000Z',
    ANNA,
    'SETTINGS',
    'settings.update',
    subject('PRACTICE'),
    true,
  ),
  entry(
    5,
    '2026-11-08T06:10:00.000Z',
    MANAGER,
    'TEAM',
    'staff.support.grant',
    subject('INVITATION', { name: SUPPORT_PERSON.email }),
    true,
  ),
  entry(
    6,
    '2026-11-08T05:50:00.000Z',
    LINA,
    'SCHEDULE',
    'working_hours.replace',
    subject('DOCTOR', { name: 'Dr. Lina Example' }),
  ),
  entry(
    7,
    '2026-11-08T05:40:00.000Z',
    OPERATOR,
    'TEAM',
    'staff.role.set',
    subject('MEMBERSHIP', { name: 'Sara Example' }),
  ),
  entry(8, '2026-11-08T05:30:00.000Z', UNKNOWN, null, 'later.than.this-page', subject('OTHER')),
  ...Array.from({ length: QUIET_ENTRIES }, (_, index) =>
    entry(
      100 + index,
      new Date(Date.parse('2026-11-07T14:00:00Z') - index * 60_000).toISOString(),
      SARA,
      'PATIENT',
      'patient.update_by_practice',
      aPatient(3, 'سارة مثال'),
    ),
  ),
  // Before the last seven days.
  entry(900, '2026-10-20T09:00:00.000Z', MANAGER, 'SERVICE', 'service.update', subject('SERVICE')),
];

function dayOf(instant: string): string {
  return new Date(Date.parse(instant) + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

function plusDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

function rangeOf({ from, to }: AuditLogFilterDto): { readonly from: string; readonly to: string } {
  const last = to ?? TODAY;
  return { from: from ?? plusDays(last, -6), to: last };
}

function found(filter: AuditLogFilterDto): readonly AuditEventDto[] {
  const { from, to } = rangeOf(filter);
  return ENTRIES.filter(({ at, actor, category, subject: about }) => {
    const day = dayOf(at);
    return (
      day >= from &&
      day <= to &&
      (filter.personId === undefined || actor.membershipId === filter.personId) &&
      (filter.patientId === undefined || about.patientId === filter.patientId) &&
      (filter.category === undefined || category === filter.category) &&
      (filter.support !== true || actor.kind === 'SUPPORT')
    );
  });
}

function rowOf({
  id,
  at,
  action,
  category,
  support,
  actor,
  subject: about,
}: AuditEventDto): AuditExportRowDto {
  return {
    id,
    at,
    action,
    category,
    support,
    actorKind: actor.kind,
    actorMembershipId: actor.membershipId,
    actorName: actor.kind === 'PATIENT' ? null : actor.name,
    subjectKind: about.kind,
    subjectId: about.id,
    patientId: about.patientId,
  };
}

async function search(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const input = await bodyOf<AuditLogSearchDto>(request);
  const all = found(input);
  const start = input.cursor === undefined ? 0 : all.findIndex(({ id }) => id === input.cursor) + 1;
  const end = start + (input.limit ?? DEFAULT_LIMIT);
  respond(response, 200, {
    items: all.slice(start, end),
    nextCursor: end < all.length ? (all[end - 1]?.id ?? null) : null,
    ...rangeOf(input),
    today: TODAY,
    ...SETTINGS,
  });
}

async function save(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const input = await bodyOf<AuditLogFilterDto>(request);
  const { from, to } = rangeOf(input);
  if (Date.parse(to) - Date.parse(from) > MAX_EXPORT_DAYS * DAY_MS) {
    problem(response, 'AUDIT_EXPORT_TOO_LARGE', { params: { max: 10_000 } });
  } else {
    respond(response, 200, {
      items: found(input).map(rowOf),
      from,
      to,
      timeZone: SETTINGS.timeZone,
    });
  }
}

/** Takes the requests about the audit log, and answers whether it did. */
export function handleAuditLog(
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
  access: () => DeskAccess,
): boolean {
  const route = PATH.exec(pathname)?.[1];
  if (route === undefined) return false;
  const who = access();
  if ('refusal' in who) problem(response, who.refusal);
  else if (!can(who, 'MANAGEMENT')) problem(response, 'FORBIDDEN');
  else if (request.method !== 'POST') problem(response, 'NOT_FOUND');
  else if (route === 'search') void search(request, response);
  else void save(request, response);
  return true;
}
