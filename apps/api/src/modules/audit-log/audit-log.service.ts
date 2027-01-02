import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { cursorPageOf, decodeCursor, invalidCursor } from '../../common/http/cursor-page.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { instantOf } from '../../common/time/convert.js';
import { Prisma } from '../../generated/practice/client.js';
import type { StaffRole } from '../../generated/practice/enums.js';
import { displayNameOf, iso } from '../appointments/desk-rows.js';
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
import { AuditLogFilters } from './audit-log.filters.js';
import { AuditLogLimit } from './audit-log.limit.js';
import {
  AUDIT_LOG_AUDIT,
  type AuditSubjectKind,
  categoryOf,
  isBySupport,
  isPatientSelfAction,
  MAX_EXPORT_ROWS,
  parsePosition,
  positionOf,
  READ_AUDIT_MINUTES,
  subjectKindOf,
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
 * The practice's audit log for practice management (W18, D18): read only, newest first, narrowed
 * (`AuditLogFilters`), with an export for the data protection officer. It names who did what to
 * which record and when, never what a visit was for. Opening it is audited too, and narrowing it to
 * one person of the team is a row that names them.
 */
@Injectable()
export class AuditLog {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly platform: PlatformPrismaService,
    private readonly filters: AuditLogFilters,
    private readonly audit: PracticeAudit,
    private readonly limit: AuditLogLimit,
    private readonly cls: ClsService<RequestContext>,
  ) {}

  search(actor: Actor, search: AuditLogSearchDto, ip: string | undefined): Promise<AuditPageDto> {
    return this.limit.run(() => this.pageOf(actor, search, ip));
  }

  /** Everything the filter finds, for the data protection officer; a longer list is narrowed first. */
  export(actor: Actor, filter: AuditLogFilterDto, ip: string | undefined): Promise<AuditExportDto> {
    return this.limit.run(() => this.fileOf(actor, filter, ip));
  }

  private async pageOf(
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
    const scope = await this.filters.scopeOf(search, settings.timeZone);
    const narrowed = await this.filters.rowsOf(search, scope);
    const after = search.cursor === undefined ? Prisma.sql`TRUE` : afterOf(search.cursor);
    // Before it is read: whoever opens the log finds their own look in it, and so does its summary.
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.audit.recordUnlessRecent({
      userId,
      action: AUDIT_LOG_AUDIT.read,
      subjectId: search.patientId?.toLowerCase() ?? null,
      ipHash,
      minutes: READ_AUDIT_MINUTES,
    });
    if (narrowed !== undefined && search.personId !== undefined) {
      await this.audit.recordUnlessRecent({
        userId,
        action: AUDIT_LOG_AUDIT.readMember,
        subjectId: search.personId.toLowerCase(),
        ipHash,
        minutes: READ_AUDIT_MINUTES,
      });
    }
    const rows =
      narrowed === undefined
        ? []
        : await db.$queryRaw<LogRow[]>`
            SELECT e.id, e.at, e.actor, e.action, e.subject_id AS "subjectId", e.support
            FROM ${narrowed.from}
            WHERE ${narrowed.where} AND ${after}
            ORDER BY e.at DESC, e.id DESC
            LIMIT ${search.limit + 1}`;
    const page = cursorPageOf(rows, search.limit, positionOf);
    const lookup = await this.lookupOf(page.items);
    return {
      items: page.items.map((row) => this.viewOf(row, lookup)),
      nextCursor: page.nextCursor,
      from: scope.days.from.toString(),
      to: scope.days.to.toString(),
      today: scope.days.today.toString(),
      ...settings,
    };
  }

  private async fileOf(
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
    const scope = await this.filters.scopeOf(filter, timeZone);
    const narrowed = await this.filters.rowsOf(filter, scope);
    const rows =
      narrowed === undefined
        ? []
        : await db.$queryRaw<LogRow[]>`
            SELECT e.id, e.at, e.actor, e.action, e.subject_id AS "subjectId", e.support
            FROM ${narrowed.from}
            WHERE ${narrowed.where}
            ORDER BY e.at DESC, e.id DESC
            LIMIT ${MAX_EXPORT_ROWS + 1}`;
    if (rows.length > MAX_EXPORT_ROWS) {
      throw new DomainException('AUDIT_EXPORT_TOO_LARGE', { params: { max: MAX_EXPORT_ROWS } });
    }
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.audit.record({
      userId,
      action: AUDIT_LOG_AUDIT.export,
      subjectId: filter.patientId?.toLowerCase() ?? null,
      ipHash,
    });
    if (narrowed !== undefined && filter.personId !== undefined) {
      await this.audit.record({
        userId,
        action: AUDIT_LOG_AUDIT.exportMember,
        subjectId: filter.personId.toLowerCase(),
        ipHash,
      });
    }
    const lookup = await this.lookupOf(rows);
    return {
      items: rows.map((row) => this.exportRowOf(row, lookup)),
      from: scope.days.from.toString(),
      to: scope.days.to.toString(),
      timeZone,
    };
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
    // About no record of its own, such as a look at the whole log: its action says all there is.
    const byAction = subjectKindOf(action);
    const kind = id === null && byAction !== 'PRACTICE' ? 'OTHER' : byAction;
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
