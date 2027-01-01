import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { FIELD_ERROR_MESSAGES } from '../../common/errors/field-error-codes.js';
import { cursorPageOf, decodeCursor, invalidCursor } from '../../common/http/cursor-page.js';
import type { Actor } from '../../common/security/actor.js';
import { auditActorOf } from '../../common/security/platform-audit.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf, instantOf } from '../../common/time/convert.js';
import { Prisma } from '../../generated/practice/client.js';
import type { StaffRole } from '../../generated/practice/enums.js';
import { dateOfInput, displayNameOf, iso } from '../appointments/desk-rows.js';
import { dayOf } from '../appointments/domain/desk.rules.js';
import { dayRange } from '../scheduling/domain/slots.rules.js';
import type {
  AuditEventDto,
  AuditExportDto,
  AuditExportRowDto,
  AuditLogFilterDto,
  AuditLogSearchDto,
  AuditPageDto,
  AuditPersonDto,
  AuditSubjectDto,
} from './audit-log.dto.js';
import {
  AUDIT_LOG_AUDIT,
  type AuditSubjectKind,
  categoryOf,
  DEFAULT_AUDIT_DAYS,
  isBySupport,
  isPatientSelfAction,
  MAX_AUDIT_DAYS,
  MAX_EXPORT_ROWS,
  parsePosition,
  positionOf,
  prefixesOf,
  READ_AUDIT_MINUTES,
  subjectKindOf,
  SUPPORT_GRANT_ACTIONS,
  writerOf,
} from './domain/audit-log.rules.js';

/** A row of the log as the query reads it. */
interface LogRow {
  readonly id: string;
  readonly at: Date;
  readonly actor: string;
  readonly action: string;
  readonly subjectId: string | null;
  readonly support: boolean;
}

interface DayRange {
  readonly from: Temporal.PlainDate;
  readonly to: Temporal.PlainDate;
  readonly today: Temporal.PlainDate;
}

interface Member {
  readonly id: string;
  readonly name: string | null;
  readonly email: string;
  readonly role: StaffRole;
  readonly managesPractice: boolean;
}

interface SelfPatient {
  readonly id: string;
  readonly name: string;
}

/** The names behind the ids of some rows, each read once. */
interface Lookup {
  readonly membersByUser: ReadonlyMap<string, Member>;
  readonly membersById: ReadonlyMap<string, Member>;
  readonly selfPatients: ReadonlyMap<string, SelfPatient>;
  readonly patients: ReadonlyMap<string, string>;
  readonly appointments: ReadonlyMap<
    string,
    { readonly patientId: string; readonly startsAt: Date }
  >;
  readonly doctors: ReadonlyMap<string, string>;
  readonly invitations: ReadonlyMap<string, string>;
}

const DISPLAY = { timeZone: true, numberingSystem: true, hourCycle: true } as const;

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function tooLong(): DomainException {
  return new DomainException('VALIDATION_FAILED', {
    fieldErrors: [
      { field: 'to', code: 'INVALID_VALUE', message: FIELD_ERROR_MESSAGES.INVALID_VALUE },
    ],
  });
}

/** The rows after a cursor, in the order of the log: newest first, the id breaking a tie. */
function afterOf(cursor: string): Prisma.Sql {
  const position = parsePosition(decodeCursor(cursor, (text) => parsePosition(text) !== undefined));
  if (position === undefined) throw invalidCursor();
  return Prisma.sql`(e.at, e.id) < (${position.at}::timestamptz, ${position.id}::uuid)`;
}

/** What the log cannot say about a person, or does not. */
const NOBODY = {
  membershipId: null,
  patientId: null,
  name: null,
  email: null,
  role: null,
  managesPractice: false,
} as const;

/**
 * The practice's audit log for practice management (W18, D18): read only, newest first, narrowed by
 * days, a person of the team, a patient and a group of actions, with an export for the data
 * protection officer. It names who did what to which record and when, never what a visit was for.
 * Opening it is audited too.
 */
@Injectable()
export class AuditLog {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly platform: PlatformPrismaService,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
    private readonly cls: ClsService<RequestContext>,
  ) {}

  async search(
    { userId }: Actor,
    search: AuditLogSearchDto,
    ip: string | undefined,
  ): Promise<AuditPageDto> {
    const { practice } = requirePracticeContext(this.cls);
    const db = this.txHost.tx;
    const settings = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: DISPLAY,
    });
    const range = this.rangeOf(search, settings.timeZone);
    const condition = await this.conditionOf(search, range, settings.timeZone);
    const after = search.cursor === undefined ? Prisma.sql`TRUE` : afterOf(search.cursor);
    const rows =
      condition === undefined
        ? []
        : await db.$queryRaw<LogRow[]>`
            SELECT e.id, e.at, e.actor, e.action, e.subject_id AS "subjectId", e.support
            FROM audit_events e
            WHERE ${condition} AND ${after}
            ORDER BY e.at DESC, e.id DESC
            LIMIT ${search.limit + 1}`;
    const page = cursorPageOf(rows, search.limit, positionOf);
    await this.audit.recordUnlessRecent({
      userId,
      action: AUDIT_LOG_AUDIT.read,
      subjectId: search.patientId?.toLowerCase() ?? null,
      ipHash: await this.audit.ipHashOf(practice.id, ip),
      minutes: READ_AUDIT_MINUTES,
    });
    const lookup = await this.lookupOf(page.items);
    return {
      items: page.items.map((row) => this.viewOf(row, lookup)),
      nextCursor: page.nextCursor,
      from: range.from.toString(),
      to: range.to.toString(),
      today: range.today.toString(),
      ...settings,
    };
  }

  /** Everything the filter finds, for the data protection officer; a longer list is narrowed first. */
  async export(
    { userId }: Actor,
    filter: AuditLogFilterDto,
    ip: string | undefined,
  ): Promise<AuditExportDto> {
    const { practice } = requirePracticeContext(this.cls);
    const db = this.txHost.tx;
    const { timeZone } = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { timeZone: true },
    });
    const range = this.rangeOf(filter, timeZone);
    const condition = await this.conditionOf(filter, range, timeZone);
    const rows =
      condition === undefined
        ? []
        : await db.$queryRaw<LogRow[]>`
            SELECT e.id, e.at, e.actor, e.action, e.subject_id AS "subjectId", e.support
            FROM audit_events e
            WHERE ${condition}
            ORDER BY e.at DESC, e.id DESC
            LIMIT ${MAX_EXPORT_ROWS + 1}`;
    if (rows.length > MAX_EXPORT_ROWS) {
      throw new DomainException('AUDIT_EXPORT_TOO_LARGE', { params: { max: MAX_EXPORT_ROWS } });
    }
    await this.audit.record({
      userId,
      action: AUDIT_LOG_AUDIT.export,
      subjectId: filter.patientId?.toLowerCase() ?? null,
      ipHash: await this.audit.ipHashOf(practice.id, ip),
    });
    const lookup = await this.lookupOf(rows);
    return {
      items: rows.map((row) => this.exportRowOf(row, lookup)),
      from: range.from.toString(),
      to: range.to.toString(),
      timeZone,
    };
  }

  /** The days asked for, on the practice's calendar; without them, the last week. */
  private rangeOf(filter: AuditLogFilterDto, timeZone: string): DayRange {
    const today = dayOf(this.clock.now(), timeZone);
    const to = filter.to === undefined ? today : dateOfInput(filter.to, 'to');
    const from =
      filter.from === undefined
        ? to.subtract({ days: DEFAULT_AUDIT_DAYS - 1 })
        : dateOfInput(filter.from, 'from');
    const span = from.until(to, { largestUnit: 'days' }).days;
    if (span < 0 || span >= MAX_AUDIT_DAYS) throw tooLong();
    return { from, to, today };
  }

  /** The query's condition; undefined when the person named is no member, whose log is empty. */
  private async conditionOf(
    filter: AuditLogFilterDto,
    range: DayRange,
    timeZone: string,
  ): Promise<Prisma.Sql | undefined> {
    const parts = [
      Prisma.sql`e.at >= ${dbInstantOf(dayRange(range.from, timeZone).start)}`,
      Prisma.sql`e.at < ${dbInstantOf(dayRange(range.to, timeZone).end)}`,
    ];
    if (filter.personId !== undefined) {
      const member = await this.txHost.tx.membership.findUnique({
        where: { id: filter.personId.toLowerCase() },
        select: { userId: true },
      });
      if (member === null) return undefined;
      parts.push(Prisma.sql`e.actor = ${auditActorOf(member.userId)}`);
    }
    if (filter.patientId !== undefined) {
      const patientId = filter.patientId.toLowerCase();
      // The patient, and their appointments: a reschedule's cancelled one too.
      parts.push(Prisma.sql`(e.subject_id = ${patientId}::uuid OR e.subject_id IN (
        SELECT a.id FROM appointments a WHERE a.patient_id = ${patientId}::uuid))`);
    }
    if (filter.support === true) {
      parts.push(Prisma.sql`e.support AND e.action <> ALL(${[...SUPPORT_GRANT_ACTIONS]}::text[])`);
    }
    if (filter.category !== undefined) {
      const prefixes = prefixesOf(filter.category).map(
        (prefix) => Prisma.sql`starts_with(e.action, ${prefix})`,
      );
      parts.push(Prisma.sql`(${Prisma.join(prefixes, ' OR ')})`);
    }
    return Prisma.join(parts, ' AND ');
  }

  private async lookupOf(rows: readonly LogRow[]): Promise<Lookup> {
    const db = this.txHost.tx;
    const userIds = unique(
      rows.flatMap(({ actor }) => {
        const writer = writerOf(actor);
        return writer.kind === 'ACCOUNT' ? [writer.userId] : [];
      }),
    );
    const subjectsOf = (kind: AuditSubjectKind): string[] =>
      unique(
        rows.flatMap(({ action, subjectId }) =>
          subjectId !== null && subjectKindOf(action) === kind ? [subjectId] : [],
        ),
      );
    const memberships = await db.membership.findMany({
      where: { OR: [{ userId: { in: userIds } }, { id: { in: subjectsOf('MEMBERSHIP') } }] },
      select: { id: true, userId: true, role: true, managesPractice: true },
    });
    const accounts = await this.platform.user.findMany({
      where: { id: { in: unique(memberships.map((member) => member.userId)) } },
      select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } },
    });
    const accountById = new Map(accounts.map((account) => [account.id, account]));
    const membersByUser = new Map<string, Member>();
    const membersById = new Map<string, Member>();
    for (const { id, userId, role, managesPractice } of memberships) {
      const account = accountById.get(userId);
      // An account deleted meanwhile names nobody; its rows keep their ids.
      if (account === undefined) continue;
      const member: Member = {
        id,
        name:
          account.profile === null
            ? null
            : `${account.profile.firstName} ${account.profile.lastName}`.trim(),
        email: account.email,
        role,
        managesPractice,
      };
      membersByUser.set(userId, member);
      membersById.set(id, member);
    }
    const appointments = await db.appointment.findMany({
      where: { id: { in: subjectsOf('APPOINTMENT') } },
      select: { id: true, patientId: true, slot: { select: { startsAt: true } } },
    });
    const patients = await db.patient.findMany({
      where: {
        OR: [
          {
            id: {
              in: unique([...subjectsOf('PATIENT'), ...appointments.map((row) => row.patientId)]),
            },
          },
          { userId: { in: userIds }, relationship: 'SELF' },
        ],
      },
      select: { id: true, userId: true, relationship: true, firstName: true, lastName: true },
    });
    const selfPatients = new Map<string, SelfPatient>();
    for (const patient of patients) {
      if (patient.relationship === 'SELF' && patient.userId !== null) {
        selfPatients.set(patient.userId, {
          id: patient.id,
          name: `${patient.firstName} ${patient.lastName}`,
        });
      }
    }
    const doctors = await db.staffMember.findMany({
      where: { id: { in: subjectsOf('DOCTOR') } },
      select: { id: true, title: true, firstName: true, lastName: true },
    });
    const invitations = await db.staffInvitation.findMany({
      where: { id: { in: subjectsOf('INVITATION') } },
      select: { id: true, email: true },
    });
    return {
      membersByUser,
      membersById,
      selfPatients,
      patients: new Map(patients.map((row) => [row.id, `${row.firstName} ${row.lastName}`])),
      appointments: new Map(
        appointments.map((row) => [
          row.id,
          { patientId: row.patientId, startsAt: row.slot.startsAt },
        ]),
      ),
      doctors: new Map(doctors.map((row) => [row.id, displayNameOf(row)])),
      invitations: new Map(invitations.map((row) => [row.id, row.email])),
    };
  }

  /**
   * Who wrote a row. What was done under a support access stays support's, whatever the account is
   * today. A person on the team who is also a patient there wrote the portal's actions as the
   * patient; an account that is neither any more is unknown.
   */
  private personOf(row: LogRow, lookup: Lookup): AuditPersonDto {
    const writer = writerOf(row.actor);
    if (writer.kind !== 'ACCOUNT') return { ...NOBODY, kind: writer.kind };
    const member = lookup.membersByUser.get(writer.userId);
    if (isBySupport(row)) {
      return {
        ...NOBODY,
        kind: 'SUPPORT',
        membershipId: member?.id ?? null,
        name: member?.name ?? null,
        email: member?.email ?? null,
      };
    }
    const patient = lookup.selfPatients.get(writer.userId);
    if (patient !== undefined && (member === undefined || isPatientSelfAction(row.action))) {
      return { ...NOBODY, kind: 'PATIENT', patientId: patient.id, name: patient.name };
    }
    if (member === undefined) return { ...NOBODY, kind: 'UNKNOWN' };
    return {
      ...NOBODY,
      kind: 'MEMBER',
      membershipId: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      managesPractice: member.managesPractice,
    };
  }

  private subjectOf({ action, subjectId: id }: LogRow, lookup: Lookup): AuditSubjectDto {
    const kind = subjectKindOf(action);
    const subject = (
      name: string | null = null,
      patientId: string | null = null,
      startsAt: string | null = null,
    ): AuditSubjectDto => ({ kind, id, name, patientId, startsAt });
    if (id === null) return subject();
    switch (kind) {
      case 'PATIENT':
        return subject(lookup.patients.get(id) ?? null, id);
      case 'APPOINTMENT': {
        const appointment = lookup.appointments.get(id);
        if (appointment === undefined) return subject();
        return subject(
          lookup.patients.get(appointment.patientId) ?? null,
          appointment.patientId,
          iso(appointment.startsAt),
        );
      }
      case 'MEMBERSHIP': {
        const member = lookup.membersById.get(id);
        return subject(member === undefined ? null : (member.name ?? member.email));
      }
      case 'DOCTOR':
        return subject(lookup.doctors.get(id) ?? null);
      case 'INVITATION':
        return subject(lookup.invitations.get(id) ?? null);
      // Named by their action and id alone.
      case 'SERVICE':
      case 'PRACTICE':
      case 'OTHER':
        return subject();
    }
  }

  private viewOf(row: LogRow, lookup: Lookup): AuditEventDto {
    return {
      id: row.id,
      at: instantOf(row.at).toString(),
      action: row.action,
      category: categoryOf(row.action),
      support: row.support,
      actor: this.personOf(row, lookup),
      subject: this.subjectOf(row, lookup),
    };
  }

  /** The export names the team by name and everybody else by id (see AuditExportRowDto). */
  private exportRowOf(row: LogRow, lookup: Lookup): AuditExportRowDto {
    const { actor, subject, ...event } = this.viewOf(row, lookup);
    return {
      ...event,
      actorKind: actor.kind,
      actorMembershipId: actor.membershipId,
      actorName: actor.kind === 'MEMBER' || actor.kind === 'SUPPORT' ? actor.name : null,
      subjectKind: subject.kind,
      subjectId: subject.id,
      patientId: subject.patientId,
    };
  }
}
