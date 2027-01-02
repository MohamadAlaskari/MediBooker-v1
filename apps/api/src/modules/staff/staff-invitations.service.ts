import { randomUUID } from 'node:crypto';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { PlatformTransactionHost } from '../../common/database/platform-transactional.js';
import { isPrismaKnownRequestError } from '../../common/database/prisma-errors.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { FIELD_ERROR_MESSAGES } from '../../common/errors/field-error-codes.js';
import type { Actor } from '../../common/security/actor.js';
import { AuthSecrets, sha256 } from '../../common/security/auth-secrets.js';
import { auditActorOf, PlatformAudit } from '../../common/security/platform-audit.js';
import { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { AccessChange } from '../../common/tenancy/practice-access-index.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf, instantOf } from '../../common/time/convert.js';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';
import type { MembershipKind, StaffRole, SupportArea } from '../../generated/practice/enums.js';
import { verifyPassword } from '../auth/domain/password.js';
import { NO_FAILURES, SignInAttempts } from '../auth/sign-in-attempts.js';
import { PracticeNotifications } from '../notifications/practice-notifications.js';
import { PracticeOutbox } from '../notifications/practice-outbox.js';
import { membershipViewOf } from './memberships.service.js';
import type { MembershipDto } from './staff.dto.js';
import type {
  CreateStaffInvitationDto,
  StaffInvitationDto,
  StaffInvitationsDto,
} from './staff-invitations.dto.js';
import { canSendAgain, expiryOf, invitationEmailOf, stateOf } from './domain/invitation.rules.js';
import {
  isSupportOver,
  type Place,
  placementOf,
  SUPPORT_AUDIT,
} from './domain/support-access.rules.js';
import { requireStillManaging } from './management-lock.js';
import { lockInvitations, requireNoOpenInvitation, requireSendsLeft } from './open-invitations.js';
import { TEAM_AUDIT } from './team.service.js';

/** The audit actions of invitations (E09, M03 part 2): constants, each with its subject. */
export const INVITATION_AUDIT = {
  /** The invitation. */
  create: 'staff.invitation.create',
  resend: 'staff.invitation.resend',
  revoke: 'staff.invitation.revoke',
  accept: 'staff.invitation.accept',
  /** The membership an acceptance made. */
  join: 'staff.join',
} as const;

/** In the platform's log, where the account is the actor. */
const PLATFORM_AUDIT = {
  confirmed: 'auth.email.verify-by-invitation',
  /** A wrong password at an acceptance (the security review of M03 part 2a). */
  refused: 'auth.invitation.refused',
} as const;

const INVITATION = {
  id: true,
  kind: true,
  supportAreas: true,
  email: true,
  role: true,
  managesPractice: true,
  staffMemberId: true,
  locale: true,
  tokenHash: true,
  tokenVersion: true,
  sendCount: true,
  invitedById: true,
  createdAt: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
} as const;

interface InvitationRow {
  readonly id: string;
  readonly kind: MembershipKind;
  readonly supportAreas: readonly SupportArea[];
  readonly email: string;
  readonly role: StaffRole;
  readonly managesPractice: boolean;
  readonly staffMemberId: string | null;
  readonly locale: string;
  readonly tokenHash: string;
  readonly tokenVersion: number;
  readonly sendCount: number;
  readonly invitedById: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly acceptedAt: Date | null;
  readonly revokedAt: Date | null;
}

/** The membership an account has in the practice already, if any. */
interface ExistingPlace extends Place {
  readonly id: string;
}

function providerProblem(): DomainException {
  return new DomainException('VALIDATION_FAILED', {
    fieldErrors: [
      { field: 'providerId', code: 'INVALID_VALUE', message: FIELD_ERROR_MESSAGES.INVALID_VALUE },
    ],
  });
}

function nameOf(doctor: {
  readonly title: string | null;
  readonly firstName: string;
  readonly lastName: string;
}): string {
  return [doctor.title, doctor.firstName, doctor.lastName]
    .filter((part) => part !== null && part !== '')
    .join(' ');
}

/**
 * Invitations to the practice's team (W16, E09, D17). Practice management names an address, a base
 * role, practice management and for a doctor the doctor; the practice's outbox sends the e-mail, whose
 * link carries a token derived from the invitation's id and version, stored nowhere but as a hash.
 *
 * The person accepts it signed in with that address and with the account's password, as a
 * confirmation of an address asks for (A03): the link proves the mailbox, the password that whoever
 * holds the mailbox is who signed up (the security review of M03 part 2a). An address nobody had
 * confirmed is confirmed then, and every other sign-in of the account ends. Every failure of the link
 * is the same 404: whether a token exists, ran out, was used or withdrawn, is for another address, or
 * was sent by someone who no longer manages the practice, nobody learns from the answer.
 *
 * A grant of support access is accepted here too (M03 part 3b); everything else about one, its list,
 * its resend and its end, is in `SupportAccess`, and the routes of this service do not know it.
 */
@Injectable()
export class StaffInvitations {
  constructor(
    @InjectTransactionHost('practice') private readonly practiceTx: PracticeTransactionHost,
    @InjectTransactionHost('platform') private readonly platformTx: PlatformTransactionHost,
    private readonly platform: PlatformPrismaService,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly platformAudit: PlatformAudit,
    private readonly secrets: AuthSecrets,
    private readonly attempts: SignInAttempts,
    private readonly notifications: PracticeNotifications,
    private readonly outbox: PracticeOutbox,
    private readonly clock: Clock,
    private readonly cls: ClsService<RequestContext>,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The open invitations, newest first: neither accepted nor withdrawn, also those run out. */
  async list(): Promise<StaffInvitationsDto> {
    const db = this.practiceTx.tx;
    const rows = await db.staffInvitation.findMany({
      where: { kind: 'MEMBER', acceptedAt: null, revokedAt: null },
      select: INVITATION,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const settings = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { timeZone: true, numberingSystem: true, hourCycle: true, supportedLocales: true },
    });
    return {
      invitations: await this.dtosOf(rows),
      timeZone: settings.timeZone,
      numberingSystem: settings.numberingSystem,
      hourCycle: settings.hourCycle,
      locales: settings.supportedLocales,
    };
  }

  async create(
    actor: Actor,
    input: CreateStaffInvitationDto,
    ip: string | undefined,
  ): Promise<StaffInvitationDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    // Only a doctor's invitation names the doctor the account will be (M04).
    if (input.role !== 'DOCTOR' && input.providerId !== undefined) throw providerProblem();
    const email = invitationEmailOf(input.email);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const id = randomUUID();
    const now = this.clock.now();
    const tokenHash = sha256(await this.secrets.staffInvitationTokenOf(practice.id, id, 1));
    try {
      await this.practiceTx.withTransaction(async () => {
        const db = this.practiceTx.tx;
        await lockInvitations(this.practiceTx);
        if (staff !== undefined) await requireStillManaging(this.practiceTx, staff.membershipId);
        // A member is changed in the team list, not invited again: a deactivated one comes back there.
        await this.requireNoMember(email);
        await requireNoOpenInvitation(this.practiceTx, this.clock, email);
        await requireSendsLeft(this.practiceTx, this.clock, email);
        if (input.providerId !== undefined) await this.requireFreeDoctor(input.providerId);
        await db.staffInvitation.create({
          data: {
            id,
            email,
            role: input.role,
            managesPractice: input.managesPractice,
            staffMemberId: input.providerId ?? null,
            locale: input.locale,
            tokenHash,
            invitedById: actor.userId,
            createdAt: dbInstantOf(now),
            expiresAt: dbInstantOf(expiryOf(now)),
          },
        });
        await this.notifications.enqueueStaffInvitation(id, 1);
        await this.audit.record({
          userId: actor.userId,
          action: INVITATION_AUDIT.create,
          subjectId: id,
          ipHash,
        });
      });
    } catch (error) {
      // Only another request at the same moment gets past the check: the index decides.
      if (isPrismaKnownRequestError(error) && error.code === 'P2002') {
        throw new DomainException('ALREADY_INVITED');
      }
      throw error;
    }
    this.outbox.kick(practice.id);
    return this.invitationOf(id);
  }

  /**
   * Sends an open invitation again, also one that ran out: a new token, so the older link stops
   * working, and seven days from now. At most MAX_SENDS sends of one invitation, and the daily
   * limits of an address and of the practice.
   */
  async resend(
    actor: Actor,
    invitationId: string,
    ip: string | undefined,
  ): Promise<StaffInvitationDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (!isUuid(invitationId)) throw new DomainException('NOT_FOUND');
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.practiceTx.withTransaction(async () => {
      const db = this.practiceTx.tx;
      await lockInvitations(this.practiceTx);
      const invitation = await this.lockedInvitation(invitationId, 'MEMBER');
      if (staff !== undefined) await requireStillManaging(this.practiceTx, staff.membershipId);
      if (invitation.acceptedAt !== null || invitation.revokedAt !== null) {
        throw new DomainException('NOT_FOUND');
      }
      if (!canSendAgain(invitation.sendCount)) {
        throw new DomainException('INVITATION_LIMIT_REACHED');
      }
      await requireSendsLeft(this.practiceTx, this.clock, invitation.email);
      await this.requireNoMember(invitation.email);
      const version = invitation.tokenVersion + 1;
      const now = this.clock.now();
      await db.staffInvitation.update({
        where: { id: invitation.id },
        data: {
          tokenVersion: version,
          tokenHash: sha256(
            await this.secrets.staffInvitationTokenOf(practice.id, invitation.id, version),
          ),
          sendCount: invitation.sendCount + 1,
          expiresAt: dbInstantOf(expiryOf(now)),
        },
      });
      await this.notifications.enqueueStaffInvitation(invitation.id, version);
      await this.audit.record({
        userId: actor.userId,
        action: INVITATION_AUDIT.resend,
        subjectId: invitation.id,
        ipHash,
      });
    });
    this.outbox.kick(practice.id);
    return this.invitationOf(invitationId);
  }

  /** Withdraws an open invitation: its link stops working at once. Again changes nothing. */
  async revoke(actor: Actor, invitationId: string, ip: string | undefined): Promise<void> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (!isUuid(invitationId)) throw new DomainException('NOT_FOUND');
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.practiceTx.withTransaction(async () => {
      const invitation = await this.lockedInvitation(invitationId, 'MEMBER');
      if (staff !== undefined) await requireStillManaging(this.practiceTx, staff.membershipId);
      // Accepted, the person is in the team list now, and is changed there.
      if (invitation.acceptedAt !== null) throw new DomainException('NOT_FOUND');
      if (invitation.revokedAt !== null) return;
      await this.practiceTx.tx.staffInvitation.update({
        where: { id: invitation.id },
        data: { revokedAt: dbInstantOf(this.clock.now()) },
      });
      await this.audit.record({
        userId: actor.userId,
        action: INVITATION_AUDIT.revoke,
        subjectId: invitation.id,
        ipHash,
      });
    });
  }

  /**
   * The acceptance, by the signed-in account with its password (E09): the token's invitation must be
   * open, for the account's address and from someone who still manages the practice, or the answer is
   * the same 404. Then the password, counted like a sign-in (`INVALID_CREDENTIALS`). A deactivated
   * member comes back only through practice management (409), and is told so before anything
   * changes. An address nobody confirmed yet is confirmed, and the account's other sign-ins end. A new
   * member gets the invitation's base role, practice management and doctor, if no other account is
   * that doctor by now; an active member keeps its place.
   *
   * A grant of support opens what it names until its end (ADR 0005 §9.4). It is for someone from
   * outside: a member of the team, also a deactivated one, is refused (409). What an access of support
   * left behind becomes what the new invitation says, and every other sign-in of the account ends
   * then, so that none of before comes back with it.
   */
  async accept(
    actor: Actor,
    token: string,
    password: string,
    ip: string | undefined,
  ): Promise<MembershipDto> {
    const { practice } = requirePracticeContext(this.cls);
    const tokenHash = sha256(token);
    const account = await this.platform.user.findUnique({
      where: { id: actor.userId },
      select: { email: true, emailVerifiedAt: true },
    });
    if (account === null) throw new DomainException('NOT_FOUND');
    const address = invitationEmailOf(account.email);
    const found = await this.behindLink(tokenHash, address);
    await this.requirePassword(account.email, actor.userId, password);
    const before = await this.placeOf(actor.userId);
    if (placementOf(found.kind, before, this.clock.now()) === 'REFUSE') {
      // The link first, as under the lock below: a grant used twice at the same moment may have
      // opened this very access while the password was checked, and then the link is used up.
      await this.behindLink(tokenHash, address);
      throw new DomainException('ALREADY_A_MEMBER');
    }
    await this.passwordGiven(actor, {
      unconfirmed: account.emailVerifiedAt === null,
      startsAnew: found.kind === 'SUPPORT' || before?.kind === 'SUPPORT',
    });
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const isSupport = found.kind === 'SUPPORT';
    const change: AccessChange = {
      userId: actor.userId,
      capacity: 'STAFF',
      active: true,
      ...(isSupport ? { expiresAt: instantOf(found.expiresAt).toString() } : {}),
    };
    const outcome = await this.practiceTx.withTransaction(async () => {
      const db = this.practiceTx.tx;
      const invitation = await this.lockedInvitation(found.id);
      // Withdrawn, sent again or accepted while this request waited: the same answer.
      if (invitation.tokenHash !== tokenHash || !(await this.acceptableBy(invitation, address))) {
        throw new DomainException('NOT_FOUND');
      }
      const existing = await this.placeOf(actor.userId);
      const placement = placementOf(invitation.kind, existing, this.clock.now());
      if (placement === 'REFUSE') throw new DomainException('ALREADY_A_MEMBER');
      const membership =
        existing === null
          ? await this.joined(actor.userId, invitation, ipHash)
          : placement === 'KEEP'
            ? { id: existing.id, created: false }
            : await this.replaced(existing.id, actor.userId, invitation, ipHash);
      const joined = membership.created
        ? { version: await this.relay.recordAccessChange(change) }
        : undefined;
      await db.staffInvitation.update({
        where: { id: invitation.id },
        data: {
          acceptedAt: dbInstantOf(this.clock.now()),
          acceptedById: actor.userId,
          membershipId: membership.id,
        },
      });
      await this.audit.record({
        userId: actor.userId,
        subjectId: invitation.id,
        ipHash,
        ...(isSupport
          ? { action: SUPPORT_AUDIT.accept, support: true }
          : { action: INVITATION_AUDIT.accept }),
      });
      return { membershipId: membership.id, joined };
    });
    if (outcome.joined !== undefined) {
      await this.relay.applyNow(practice.id, outcome.joined.version, change);
    }
    const membership = await this.practiceTx.tx.membership.findUniqueOrThrow({
      where: { id: outcome.membershipId },
      select: {
        role: true,
        managesPractice: true,
        staffMemberId: true,
        kind: true,
        expiresAt: true,
        supportAreas: true,
      },
    });
    return membershipViewOf(this.practiceTx, {
      role: membership.role,
      managesPractice: membership.managesPractice,
      providerId: membership.staffMemberId,
      support:
        membership.expiresAt === null
          ? null
          : { endsAt: instantOf(membership.expiresAt), areas: membership.supportAreas },
    });
  }

  /**
   * Inside the acceptance's transaction: the account's membership, with the doctor when no other
   * account is that doctor by now (a role change can link it meanwhile; then the doctor is linked
   * later), and its audit rows. One that the operator's command made at the same moment is kept as
   * it is (`created: false`), but not for a grant of support: that person is on the team now.
   */
  private async joined(
    userId: string,
    invitation: InvitationRow,
    ipHash: string | null,
  ): Promise<{ readonly id: string; readonly created: boolean }> {
    const db = this.practiceTx.tx;
    const now = dbInstantOf(this.clock.now());
    const insert = (doctorId: string | null): Promise<{ id: string }[]> =>
      db.$queryRaw<{ id: string }[]>`
        INSERT INTO memberships (user_id, staff_member_id, role, manages_practice, kind, expires_at,
          support_areas, created_at, updated_at)
        VALUES (${userId}::uuid, ${doctorId}::uuid, ${invitation.role}::staff_role,
          ${invitation.managesPractice}, ${invitation.kind}::membership_kind,
          ${invitation.kind === 'SUPPORT' ? invitation.expiresAt : null}::timestamptz,
          ${[...invitation.supportAreas]}::text[]::support_area[], ${now}, ${now})
        ON CONFLICT DO NOTHING
        RETURNING id`;
    let rows = await insert(invitation.staffMemberId);
    let linked = invitation.staffMemberId !== null && rows.length > 0;
    if (rows.length === 0) {
      const existing = await db.membership.findUnique({ where: { userId }, select: { id: true } });
      if (existing !== null) {
        if (invitation.kind === 'SUPPORT') throw new DomainException('ALREADY_A_MEMBER');
        return { id: existing.id, created: false };
      }
      // Only the doctor was taken: the account joins without it.
      rows = await insert(null);
      linked = false;
    }
    const [row] = rows;
    if (row === undefined) throw new DomainException('CONFLICT');
    await this.recordJoin(userId, row.id, linked ? invitation : undefined, invitation.kind, ipHash);
    return { id: row.id, created: true };
  }

  /**
   * Inside the acceptance's transaction: what an access of support left behind (ended or run out)
   * becomes what this invitation says, the next access of support or a place on the team, with the
   * doctor when no other account is that doctor.
   */
  private async replaced(
    membershipId: string,
    userId: string,
    invitation: InvitationRow,
    ipHash: string | null,
  ): Promise<{ readonly id: string; readonly created: true }> {
    const db = this.practiceTx.tx;
    const isSupport = invitation.kind === 'SUPPORT';
    const doctor =
      invitation.staffMemberId === null
        ? null
        : await db.staffMember.findFirst({
            where: { id: invitation.staffMemberId, membership: null },
            select: { id: true },
          });
    const { count } = await db.membership.updateMany({
      where: { id: membershipId, kind: 'SUPPORT' },
      data: {
        kind: invitation.kind,
        expiresAt: isSupport ? invitation.expiresAt : null,
        supportAreas: [...invitation.supportAreas],
        role: invitation.role,
        managesPractice: invitation.managesPractice,
        staffMemberId: doctor?.id ?? null,
        status: 'ACTIVE',
      },
    });
    // The operator's command took the person into the team while this request waited.
    if (count === 0) throw new DomainException('ALREADY_A_MEMBER');
    await this.recordJoin(
      userId,
      membershipId,
      doctor === null ? undefined : invitation,
      invitation.kind,
      ipHash,
    );
    return { id: membershipId, created: true };
  }

  /** A new place on the team and its doctor; support does not join it, its acceptance says enough. */
  private async recordJoin(
    userId: string,
    membershipId: string,
    linked: Pick<InvitationRow, 'staffMemberId'> | undefined,
    kind: MembershipKind,
    ipHash: string | null,
  ): Promise<void> {
    if (kind === 'SUPPORT') return;
    await this.audit.record({
      userId,
      action: INVITATION_AUDIT.join,
      subjectId: membershipId,
      ipHash,
    });
    const doctorId = linked?.staffMemberId ?? null;
    if (doctorId === null) return;
    await this.audit.record({ userId, action: TEAM_AUDIT.link, subjectId: doctorId, ipHash });
  }

  private async placeOf(userId: string): Promise<ExistingPlace | null> {
    const row = await this.practiceTx.tx.membership.findUnique({
      where: { userId },
      select: { id: true, kind: true, status: true, expiresAt: true },
    });
    if (row === null) return null;
    return { ...row, expiresAt: row.expiresAt === null ? null : instantOf(row.expiresAt) };
  }

  /** The invitation a link opens for this address; every other link gets the same answer. */
  private async behindLink(tokenHash: string, address: string): Promise<InvitationRow> {
    const invitation = await this.practiceTx.tx.staffInvitation.findUnique({
      where: { tokenHash },
      select: INVITATION,
    });
    if (invitation === null || !(await this.acceptableBy(invitation, address))) {
      throw new DomainException('NOT_FOUND');
    }
    return invitation;
  }

  /**
   * Open, for this address, and from someone who still manages the practice: an invitation does not
   * outlive the management of the person who sent it (the security review of M03 part 2a). A grant of
   * support only while the installation allows it (ADR 0005 §9.4).
   */
  private async acceptableBy(invitation: InvitationRow, address: string): Promise<boolean> {
    if (invitation.kind === 'SUPPORT' && !this.env.SUPPORT_ACCESS_ENABLED) return false;
    const dates = {
      expiresAt: instantOf(invitation.expiresAt),
      acceptedAt: invitation.acceptedAt === null ? null : instantOf(invitation.acceptedAt),
      revokedAt: invitation.revokedAt === null ? null : instantOf(invitation.revokedAt),
    };
    if (stateOf(dates, this.clock.now()) !== 'OPEN' || invitation.email !== address) return false;
    const inviter = await this.practiceTx.tx.membership.findUnique({
      where: { userId: invitation.invitedById },
      select: { managesPractice: true, status: true },
    });
    return inviter?.managesPractice === true && inviter.status === 'ACTIVE';
  }

  /**
   * The account's password, counted like a sign-in under the lock of its row, so that this route is
   * no way around the wait of failed sign-ins (as A03's confirmation counts it). A failure is logged in
   * the platform's log and answered with INVALID_CREDENTIALS.
   */
  private async requirePassword(email: string, userId: string, password: string): Promise<void> {
    const attempt = await this.attempts.count(email);
    if (
      attempt?.userId !== userId ||
      attempt.waiting ||
      !(await verifyPassword(attempt.passwordHash, password))
    ) {
      await this.platformAudit.record({
        actor: auditActorOf(userId),
        action: PLATFORM_AUDIT.refused,
        outcome: 'FAILED',
        errorCode: 'INVALID_CREDENTIALS',
      });
      throw new DomainException('INVALID_CREDENTIALS');
    }
  }

  /**
   * After the password: the failed sign-ins of the account count no more, as after a sign-in. When
   * nobody had confirmed the address, the link confirms it now, as a confirmation does (A03), and the
   * account's other sign-ins end: whoever else holds one never showed the mailbox. They end as well
   * where support is involved (`startsAnew`), as when a deactivated member comes back. Before the
   * membership, so that a person on the team never keeps an address whose account the deletion of
   * unconfirmed accounts would take.
   */
  private async passwordGiven(
    actor: Actor,
    { unconfirmed, startsAnew }: { readonly unconfirmed: boolean; readonly startsAnew: boolean },
  ): Promise<void> {
    await this.platformTx.withTransaction(async () => {
      const db = this.platformTx.tx;
      const now = dbInstantOf(this.clock.now());
      await db.$queryRaw`SELECT 1 FROM users WHERE id = ${actor.userId}::uuid FOR UPDATE`;
      await db.user.update({ where: { id: actor.userId }, data: NO_FAILURES });
      const { count: confirmed } = unconfirmed
        ? await db.user.updateMany({
            where: { id: actor.userId, emailVerifiedAt: null },
            data: { emailVerifiedAt: now },
          })
        : { count: 0 };
      if (confirmed === 0 && !startsAnew) return;
      const current = await db.session.findUnique({
        where: { id: actor.sessionId },
        select: { familyId: true },
      });
      await db.session.updateMany({
        where: {
          userId: actor.userId,
          revokedAt: null,
          ...(current === null ? {} : { familyId: { not: current.familyId } }),
        },
        data: { revokedAt: now },
      });
      if (confirmed === 0) return;
      await this.platformAudit.record({
        actor: auditActorOf(actor.userId),
        action: PLATFORM_AUDIT.confirmed,
        outcome: 'SUCCEEDED',
      });
    });
  }

  /** An invitation, locked; with a kind, one of the other kind is none (404). */
  private async lockedInvitation(
    invitationId: string,
    kind?: MembershipKind,
  ): Promise<InvitationRow> {
    const db = this.practiceTx.tx;
    await db.$queryRaw`SELECT id FROM staff_invitations WHERE id = ${invitationId}::uuid FOR UPDATE`;
    const invitation = await db.staffInvitation.findUnique({
      where: { id: invitationId },
      select: INVITATION,
    });
    if (invitation === null || (kind !== undefined && invitation.kind !== kind)) {
      throw new DomainException('NOT_FOUND');
    }
    return invitation;
  }

  /**
   * No account of the team has the address, also not one an operator's command made meanwhile. What an
   * access of support left behind is no member; one that runs is ended first.
   */
  private async requireNoMember(email: string): Promise<void> {
    const account = await this.platform.user.findUnique({ where: { email }, select: { id: true } });
    if (account === null) return;
    const place = await this.placeOf(account.id);
    if (place !== null && !isSupportOver(place, this.clock.now())) {
      throw new DomainException('ALREADY_A_MEMBER');
    }
  }

  /** A doctor of the practice, and one no account is yet. */
  private async requireFreeDoctor(providerId: string): Promise<void> {
    const doctor = await this.practiceTx.tx.staffMember.findFirst({
      where: { id: providerId, isProvider: true },
      select: { membership: { select: { id: true } } },
    });
    if (doctor === null) throw providerProblem();
    if (doctor.membership !== null) throw new DomainException('DOCTOR_ALREADY_LINKED');
  }

  private async invitationOf(invitationId: string): Promise<StaffInvitationDto> {
    const row = await this.practiceTx.tx.staffInvitation.findUnique({
      where: { id: invitationId },
      select: INVITATION,
    });
    if (row === null) throw new DomainException('NOT_FOUND');
    const [dto] = await this.dtosOf([row]);
    if (dto === undefined) throw new DomainException('NOT_FOUND');
    return dto;
  }

  private async dtosOf(rows: readonly InvitationRow[]): Promise<StaffInvitationDto[]> {
    const doctorIds = rows.flatMap(({ staffMemberId }) =>
      staffMemberId === null ? [] : [staffMemberId],
    );
    const doctors =
      doctorIds.length === 0
        ? []
        : await this.practiceTx.tx.staffMember.findMany({
            where: { id: { in: doctorIds } },
            select: {
              id: true,
              title: true,
              firstName: true,
              lastName: true,
              membership: { select: { id: true } },
            },
          });
    const doctorById = new Map(doctors.map((doctor) => [doctor.id, doctor]));
    const now = this.clock.now();
    return rows.map((row) => {
      const doctor = row.staffMemberId === null ? undefined : doctorById.get(row.staffMemberId);
      const expiresAt = instantOf(row.expiresAt);
      return {
        id: row.id,
        email: row.email,
        role: row.role,
        managesPractice: row.managesPractice,
        doctor:
          doctor === undefined
            ? null
            : { id: doctor.id, name: nameOf(doctor), membershipId: doctor.membership?.id ?? null },
        locale: row.locale,
        createdAt: instantOf(row.createdAt).toString(),
        expiresAt: expiresAt.toString(),
        expired: Temporal.Instant.compare(expiresAt, now) <= 0,
        canResend: canSendAgain(row.sendCount),
      };
    });
  }
}
