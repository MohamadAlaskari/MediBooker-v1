import { randomUUID } from 'node:crypto';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { PinoLogger } from 'nestjs-pino';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { isPrismaKnownRequestError } from '../../common/database/prisma-errors.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { FIELD_ERROR_MESSAGES } from '../../common/errors/field-error-codes.js';
import type { Actor } from '../../common/security/actor.js';
import { AuthSecrets, sha256 } from '../../common/security/auth-secrets.js';
import { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { AccessChange } from '../../common/tenancy/practice-access-index.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import { PracticeUnavailableError } from '../../common/tenancy/practice-errors.js';
import { PracticeKeys } from '../../common/tenancy/practice-keys.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Revocation } from '../../common/tenancy/revocation-journal.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf, instantOf } from '../../common/time/convert.js';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';
import type { SupportArea } from '../../generated/practice/enums.js';
import { PracticeNotifications } from '../notifications/practice-notifications.js';
import { PracticeOutbox } from '../notifications/practice-outbox.js';
import { canSendAgain, invitationEmailOf } from './domain/invitation.rules.js';
import {
  grantStateOf,
  isSupportOver,
  MAX_LISTED_GRANTS,
  reasonContextOf,
  SUPPORT_AUDIT,
  type SupportGrantDates,
  supportEndOf,
  supportOverSince,
} from './domain/support-access.rules.js';
import { requireStillManaging } from './management-lock.js';
import { lockInvitations, requireNoOpenInvitation, requireSendsLeft } from './open-invitations.js';
import type {
  GrantSupportAccessDto,
  SupportAccessDto,
  SupportGrantDto,
} from './support-access.dto.js';
import { Team } from './team.service.js';

const GRANT = {
  id: true,
  email: true,
  reasonEncrypted: true,
  supportAreas: true,
  tokenVersion: true,
  sendCount: true,
  invitedById: true,
  createdAt: true,
  expiresAt: true,
  acceptedAt: true,
  acceptedById: true,
  membershipId: true,
  revokedAt: true,
  endedAt: true,
  endedById: true,
} as const;

interface GrantRow {
  readonly id: string;
  readonly email: string;
  readonly reasonEncrypted: string | null;
  readonly supportAreas: readonly SupportArea[];
  readonly tokenVersion: number;
  readonly sendCount: number;
  readonly invitedById: string;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly acceptedAt: Date | null;
  readonly acceptedById: string | null;
  readonly membershipId: string | null;
  readonly revokedAt: Date | null;
  readonly endedAt: Date | null;
  readonly endedById: string | null;
}

/** A membership that ended, with what the index and the revocation journal get after the commit. */
interface EndedAccess {
  readonly member: { readonly id: string; readonly userId: string };
  readonly change: AccessChange;
  readonly changeVersion: bigint;
  readonly taken: Revocation;
  readonly takenVersion: bigint;
}

function instantOrNull(at: Date | null): Temporal.Instant | null {
  return at === null ? null : instantOf(at);
}

function datesOf(row: GrantRow): SupportGrantDates {
  return {
    expiresAt: instantOf(row.expiresAt),
    acceptedAt: instantOrNull(row.acceptedAt),
    revokedAt: instantOrNull(row.revokedAt),
    endedAt: instantOrNull(row.endedAt),
  };
}

/**
 * Temporary access for support (W15, W25, ADR 0005 §9.4). Practice management, and nobody else, lets a
 * person in: for an address, with a reason, with what it opens and with an end at most
 * SUPPORT_ACCESS_MAX_HOURS ahead, which nothing moves; who needs longer gets a new grant. A grant is
 * an invitation of the kind SUPPORT: one open per address, the same limits of sending, the same link,
 * accepted with the account's password (`StaffInvitations.accept`). From its end on the membership
 * counts as absent (the interceptor), and practice management can end it before.
 *
 * Every step is in the audit log and marked there, as is all that is done under the access. The reason
 * stands sealed in the grant and is shown to practice management only.
 */
@Injectable()
export class SupportAccess {
  constructor(
    @InjectTransactionHost('practice') private readonly practiceTx: PracticeTransactionHost,
    private readonly platform: PlatformPrismaService,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly keys: PracticeKeys,
    private readonly secrets: AuthSecrets,
    private readonly notifications: PracticeNotifications,
    private readonly outbox: PracticeOutbox,
    private readonly team: Team,
    private readonly clock: Clock,
    private readonly cls: ClsService<RequestContext>,
    private readonly logger: PinoLogger,
    @Inject(ENV) private readonly env: Env,
  ) {
    logger.setContext(SupportAccess.name);
  }

  /** The accesses and those of before, newest first; also where the installation allows none now. */
  async list(): Promise<SupportAccessDto> {
    const { practice } = requirePracticeContext(this.cls);
    const db = this.practiceTx.tx;
    const rows = await db.staffInvitation.findMany({
      where: { kind: 'SUPPORT' },
      select: GRANT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: MAX_LISTED_GRANTS,
    });
    const settings = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { timeZone: true, numberingSystem: true, hourCycle: true, supportedLocales: true },
    });
    return {
      enabled: this.env.SUPPORT_ACCESS_ENABLED,
      maxHours: this.env.SUPPORT_ACCESS_MAX_HOURS,
      grants: await this.dtosOf(practice.id, rows),
      locales: settings.supportedLocales,
      timeZone: settings.timeZone,
      numberingSystem: settings.numberingSystem,
      hourCycle: settings.hourCycle,
    };
  }

  async grant(
    actor: Actor,
    input: GrantSupportAccessDto,
    ip: string | undefined,
  ): Promise<SupportGrantDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    this.requireEnabled();
    if (input.hours > this.env.SUPPORT_ACCESS_MAX_HOURS) {
      throw new DomainException('VALIDATION_FAILED', {
        fieldErrors: [
          {
            field: 'hours',
            code: 'TOO_LARGE',
            message: FIELD_ERROR_MESSAGES.TOO_LARGE,
            params: { max: this.env.SUPPORT_ACCESS_MAX_HOURS },
          },
        ],
      });
    }
    const email = invitationEmailOf(input.email);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const id = randomUUID();
    const tokenHash = sha256(await this.secrets.staffInvitationTokenOf(practice.id, id, 1));
    const reasonEncrypted = await this.keys.encrypt(
      practice.id,
      input.reason.trim(),
      reasonContextOf(id),
    );
    try {
      await this.practiceTx.withTransaction(async () => {
        const db = this.practiceTx.tx;
        await lockInvitations(this.practiceTx);
        if (staff !== undefined) await requireStillManaging(this.practiceTx, staff.membershipId);
        await this.requireOutsider(email);
        await requireNoOpenInvitation(this.practiceTx, this.clock, email);
        await requireSendsLeft(this.practiceTx, this.clock, email);
        const now = this.clock.now();
        await db.staffInvitation.create({
          data: {
            id,
            kind: 'SUPPORT',
            email,
            role: 'STAFF',
            managesPractice: false,
            reasonEncrypted,
            supportAreas: [...input.areas],
            locale: input.locale,
            tokenHash,
            invitedById: actor.userId,
            createdAt: dbInstantOf(now),
            expiresAt: dbInstantOf(supportEndOf(now, input.hours)),
          },
        });
        await this.notifications.enqueueStaffInvitation(id, 1);
        await this.audit.record({
          userId: actor.userId,
          action: SUPPORT_AUDIT.grant,
          subjectId: id,
          ipHash,
          support: true,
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
    return this.grantOf(practice.id, id);
  }

  /** The e-mail of a grant nobody accepted yet once more: a new link, and the same end. */
  async resend(actor: Actor, grantId: string, ip: string | undefined): Promise<SupportGrantDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (!isUuid(grantId)) throw new DomainException('NOT_FOUND');
    this.requireEnabled();
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.practiceTx.withTransaction(async () => {
      await lockInvitations(this.practiceTx);
      const grant = await this.lockedGrant(grantId);
      if (staff !== undefined) await requireStillManaging(this.practiceTx, staff.membershipId);
      if (grantStateOf(datesOf(grant), this.clock.now()) !== 'INVITED') {
        throw new DomainException('NOT_FOUND');
      }
      if (!canSendAgain(grant.sendCount)) throw new DomainException('INVITATION_LIMIT_REACHED');
      await requireSendsLeft(this.practiceTx, this.clock, grant.email);
      await this.requireOutsider(grant.email);
      const version = grant.tokenVersion + 1;
      await this.practiceTx.tx.staffInvitation.update({
        where: { id: grant.id },
        data: {
          tokenVersion: version,
          tokenHash: sha256(
            await this.secrets.staffInvitationTokenOf(practice.id, grant.id, version),
          ),
          sendCount: grant.sendCount + 1,
        },
      });
      await this.notifications.enqueueStaffInvitation(grant.id, version);
      await this.audit.record({
        userId: actor.userId,
        action: SUPPORT_AUDIT.resend,
        subjectId: grant.id,
        ipHash,
        support: true,
      });
    });
    this.outbox.kick(practice.id);
    return this.grantOf(practice.id, grantId);
  }

  /**
   * Ends an access before its time, or withdraws one nobody accepted yet: the link stops working, or
   * the membership is DISABLED and answers 404 on the person's next request, the index follows, and
   * every session of the account ends, as for a member (`Team.deactivate`). It works also where the
   * installation allows no support access any more, and on one that is over it changes nothing.
   */
  async end(actor: Actor, grantId: string, ip: string | undefined): Promise<SupportGrantDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (!isUuid(grantId)) throw new DomainException('NOT_FOUND');
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const ended = await this.practiceTx.withTransaction(async () => {
      const grant = await this.lockedGrant(grantId);
      if (staff !== undefined) await requireStillManaging(this.practiceTx, staff.membershipId);
      const now = this.clock.now();
      const state = grantStateOf(datesOf(grant), now);
      if (state === 'ENDED') return undefined;
      const running = state === 'ACTIVE';
      await this.practiceTx.tx.staffInvitation.update({
        where: { id: grant.id },
        data: {
          ...(running ? { endedAt: dbInstantOf(now) } : { revokedAt: dbInstantOf(now) }),
          endedById: actor.userId,
        },
      });
      await this.audit.record({
        userId: actor.userId,
        action: running ? SUPPORT_AUDIT.end : SUPPORT_AUDIT.withdraw,
        subjectId: grant.id,
        ipHash,
        support: true,
      });
      return running ? this.endedMembership(grant, now) : undefined;
    });
    if (ended !== undefined) {
      await this.relay.applyNow(practice.id, ended.changeVersion, ended.change);
      await this.relay.journalNow(practice.id, ended.takenVersion, ended.taken);
      await this.team.endSessions(actor, ended.member);
    }
    return this.grantOf(practice.id, grantId);
  }

  /** Inside the transaction that ends the grant: its membership, and what follows from its end. */
  private async endedMembership(
    { membershipId }: GrantRow,
    now: Temporal.Instant,
  ): Promise<EndedAccess | undefined> {
    if (membershipId === null) return undefined;
    const db = this.practiceTx.tx;
    const { count } = await db.membership.updateMany({
      where: { id: membershipId, kind: 'SUPPORT', status: 'ACTIVE' },
      data: { status: 'DISABLED' },
    });
    if (count === 0) return undefined;
    const member = await db.membership.findUniqueOrThrow({
      where: { id: membershipId },
      select: { id: true, userId: true },
    });
    const change: AccessChange = { userId: member.userId, capacity: 'STAFF', active: false };
    // For a restore of the practice's database from before now (ADR 0005 §8).
    const taken: Revocation = {
      kind: 'MEMBERSHIP_REMOVED',
      subjectId: member.id,
      occurredAt: now.toString(),
    };
    return {
      member,
      change,
      changeVersion: await this.relay.recordAccessChange(change),
      taken,
      takenVersion: await this.relay.recordRevocation(taken),
    };
  }

  /** ADR 0005 §9.4: where the installation does not allow it, nothing is granted or sent again. */
  private requireEnabled(): void {
    if (!this.env.SUPPORT_ACCESS_ENABLED) throw new DomainException('SUPPORT_ACCESS_DISABLED');
  }

  /**
   * Someone from outside: a member of the team, also a deactivated one, is changed in the team list,
   * and a running access is ended before a new one. What an access of before left is no hindrance.
   */
  private async requireOutsider(email: string): Promise<void> {
    const account = await this.platform.user.findUnique({ where: { email }, select: { id: true } });
    if (account === null) return;
    const member = await this.practiceTx.tx.membership.findUnique({
      where: { userId: account.id },
      select: { kind: true, status: true, expiresAt: true },
    });
    if (member === null) return;
    const place = { ...member, expiresAt: instantOrNull(member.expiresAt) };
    if (isSupportOver(place, this.clock.now())) return;
    throw new DomainException(member.kind === 'SUPPORT' ? 'ALREADY_INVITED' : 'ALREADY_A_MEMBER');
  }

  /** A grant, locked; an invitation to the team is none (404). */
  private async lockedGrant(grantId: string): Promise<GrantRow> {
    const db = this.practiceTx.tx;
    await db.$queryRaw`SELECT id FROM staff_invitations WHERE id = ${grantId}::uuid FOR UPDATE`;
    const grant = await db.staffInvitation.findFirst({
      where: { id: grantId, kind: 'SUPPORT' },
      select: GRANT,
    });
    if (grant === null) throw new DomainException('NOT_FOUND');
    return grant;
  }

  private async grantOf(practiceId: string, grantId: string): Promise<SupportGrantDto> {
    const row = await this.practiceTx.tx.staffInvitation.findFirst({
      where: { id: grantId, kind: 'SUPPORT' },
      select: GRANT,
    });
    const [dto] = row === null ? [] : await this.dtosOf(practiceId, [row]);
    if (dto === undefined) throw new DomainException('NOT_FOUND');
    return dto;
  }

  private async dtosOf(
    practiceId: string,
    rows: readonly GrantRow[],
  ): Promise<readonly SupportGrantDto[]> {
    const ids = new Set(
      rows.flatMap(({ invitedById, acceptedById, endedById }) =>
        [invitedById, acceptedById, endedById].filter((id) => id !== null),
      ),
    );
    const accounts =
      ids.size === 0
        ? []
        : await this.platform.user.findMany({
            where: { id: { in: [...ids] } },
            select: {
              id: true,
              email: true,
              profile: { select: { firstName: true, lastName: true } },
            },
          });
    const names = new Map(
      accounts.map(({ id, profile }) => [
        id,
        profile === null ? null : `${profile.firstName} ${profile.lastName}`.trim(),
      ]),
    );
    const emails = new Map(accounts.map(({ id, email }) => [id, email]));
    /** The name of someone of the practice, or the address of an account without one. */
    const shown = (id: string | null): string | null =>
      id === null ? null : (names.get(id) ?? emails.get(id) ?? null);
    const now = this.clock.now();
    return Promise.all(
      rows.map(async (row): Promise<SupportGrantDto> => {
        const dates = datesOf(row);
        const state = grantStateOf(dates, now);
        return {
          id: row.id,
          email: row.email,
          name: row.acceptedById === null ? null : (names.get(row.acceptedById) ?? null),
          reason: await this.reasonOf(practiceId, row),
          areas: row.supportAreas,
          state,
          grantedBy: shown(row.invitedById),
          createdAt: instantOf(row.createdAt).toString(),
          acceptedAt: dates.acceptedAt?.toString() ?? null,
          // A person let in again keeps the membership: only the running access is theirs now.
          membershipId: state === 'ACTIVE' ? row.membershipId : null,
          endsAt: dates.expiresAt.toString(),
          endedAt: supportOverSince(dates, now)?.toString() ?? null,
          endedBy: shown(row.endedById),
          canResend: state === 'INVITED' && canSendAgain(row.sendCount),
        };
      }),
    );
  }

  /**
   * Why, or null where it cannot be opened any more (its key is gone, or the row was changed). The
   * list is the way to end an access, so one such row must not take it away (security review).
   */
  private async reasonOf(
    practiceId: string,
    { id, reasonEncrypted }: GrantRow,
  ): Promise<string | null> {
    if (reasonEncrypted === null) return null;
    try {
      return await this.keys.decrypt(practiceId, reasonEncrypted, reasonContextOf(id));
    } catch (error) {
      // No key can be read at the moment: the practice is unavailable (503), not this one reason.
      if (error instanceof PracticeUnavailableError) throw error;
      this.logger.error({ err: error }, 'the reason of a support access cannot be opened');
      return null;
    }
  }
}
