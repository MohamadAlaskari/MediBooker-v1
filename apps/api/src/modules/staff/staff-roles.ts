import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Inject, Injectable } from '@nestjs/common';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { PlatformTransactionHost } from '../../common/database/platform-transactional.js';
import { isPrismaKnownRequestError } from '../../common/database/prisma-errors.js';
import { PlatformAudit } from '../../common/security/platform-audit.js';
import { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { AccessChange } from '../../common/tenancy/practice-access-index.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Revocation } from '../../common/tenancy/revocation-journal.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';
import type { StaffRole } from '../../generated/practice/enums.js';
import { endConsentOf, type Revoked } from './consent-end.js';
import { SUPPORT_AUDIT } from './domain/support-access.rules.js';

/** The doctor named for the link is none of the practice's doctors: nothing changes. */
class NoSuchDoctorError extends Error {
  override readonly name = 'NoSuchDoctorError';
}

/** The change would leave the practice without an active member with practice management. */
class LastManagerError extends Error {
  override readonly name = 'LastManagerError';
}

/** Someone from support, now or before, whom only practice management takes into its team. */
class FromSupportError extends Error {
  override readonly name = 'FromSupportError';
}

/** The base roles (D17): the practice team and the doctors; management is an add-on. */
export const STAFF_ROLES: readonly StaffRole[] = ['STAFF', 'DOCTOR'];

/** In the platform's log: the operator ended the sessions of an account it took the place from. */
const SESSIONS_ENDED_BY_OPERATOR = 'auth.sessions.revoke-by-operator';

/** What the operator's command did, or why it did nothing. */
export type StaffRoleOutcome =
  | {
      readonly result: 'SET';
      readonly role: StaffRole;
      readonly managesPractice: boolean;
      /** An app was set up before this: the operator asks the person whether it was them (RT-96). */
      readonly mfaEnabled: boolean;
    }
  | { readonly result: 'REMOVED' }
  | {
      readonly result:
        | 'NO_PRACTICE'
        | 'ACCOUNT_NOT_FOUND'
        | 'EMAIL_NOT_VERIFIED'
        | 'NOT_A_MEMBER'
        | 'NO_SUCH_DOCTOR'
        | 'LINK_NEEDS_DOCTOR_ROLE'
        | 'DOCTOR_ALREADY_LINKED'
        | 'LAST_PRACTICE_MANAGER'
        /** Practice management invites someone from support into the team (ADR 0017 §6). */
        | 'SUPPORT_NEEDS_INVITATION';
    };

/** What the operator gives along with a base role (D17). */
export interface StaffRoleOptions {
  /**
   * Practice management: the first one comes from the operator, before anyone can give it. Left
   * out, it stays as it is, and a new member has none.
   */
  readonly managesPractice?: boolean | undefined;
  /** The doctor this account is (M04); left out, the link stays as it was. */
  readonly providerId?: string;
}

/** What `write` did: the version of the index event, and what management became. */
interface Written {
  readonly version: bigint;
  readonly managesPractice: boolean;
  /** A membership ended: the revocation journal's entry after the commit (ADR 0005 §8). */
  readonly revoked?: { readonly version: bigint; readonly taken: Revocation };
  /** The consents of a doctor this account stopped being, ended (BR-24). */
  readonly ended: readonly Revoked[];
}

/**
 * The operator's way to give an account its place in the installation's practice (A04, ADR 0016,
 * D17), before anyone in the practice can: for example the first person with practice management.
 * The account must exist with a confirmed address. The membership and its index event commit in one
 * practice transaction, and the index follows at once, or through the relay. As on the team page,
 * nothing takes practice management from the last active member who has it, and ending a membership
 * ends every session of the account (the review of M03 part 1). It ends a support access, but makes
 * no member of it while someone manages the practice: that would lift the end and the areas that
 * practice management set (the review of M03 part 3b).
 */
@Injectable()
export class StaffRoles {
  constructor(
    private readonly platform: PlatformPrismaService,
    @InjectTransactionHost('platform') private readonly platformTx: PlatformTransactionHost,
    @InjectTransactionHost('practice') private readonly practiceTx: PracticeTransactionHost,
    private readonly runner: PracticeRunner,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly platformAudit: PlatformAudit,
    private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** `role` null: the membership ends, on the next request of that person. */
  async setRole(
    email: string,
    role: StaffRole | null,
    operator: string,
    { managesPractice, providerId }: StaffRoleOptions = {},
  ): Promise<StaffRoleOutcome> {
    const practiceId = await this.installationPracticeId();
    if (practiceId === undefined) return { result: 'NO_PRACTICE' };
    const user = await this.platform.user.findUnique({
      where: { email },
      select: { id: true, emailVerifiedAt: true, totpEnabledAt: true },
    });
    if (user === null) return { result: 'ACCOUNT_NOT_FOUND' };
    if (role !== null && user.emailVerifiedAt === null) return { result: 'EMAIL_NOT_VERIFIED' };
    // Only a doctor's account names the doctor it is (M04).
    if (providerId !== undefined && role !== 'DOCTOR') return { result: 'LINK_NEEDS_DOCTOR_ROLE' };
    const change: AccessChange = { userId: user.id, capacity: 'STAFF', active: role !== null };
    let written: Written | undefined;
    try {
      written = await this.runner.runInPractice(
        practiceId,
        async () => {
          const done = await this.practiceTx.withTransaction(() =>
            this.write(user.id, role, managesPractice, operator, change, providerId),
          );
          if (done !== undefined) await this.relay.applyNow(practiceId, done.version, change);
          if (done?.revoked !== undefined) {
            await this.relay.journalNow(practiceId, done.revoked.version, done.revoked.taken);
          }
          for (const { version, taken } of done?.ended ?? []) {
            await this.relay.journalNow(practiceId, version, taken);
          }
          return done;
        },
        { purpose: 'job' },
      );
    } catch (error) {
      if (error instanceof NoSuchDoctorError) return { result: 'NO_SUCH_DOCTOR' };
      if (error instanceof LastManagerError) return { result: 'LAST_PRACTICE_MANAGER' };
      if (error instanceof FromSupportError) return { result: 'SUPPORT_NEEDS_INVITATION' };
      if (isPrismaKnownRequestError(error) && error.code === 'P2002') {
        return { result: 'DOCTOR_ALREADY_LINKED' };
      }
      throw error;
    }
    if (role !== null) {
      return {
        result: 'SET',
        role,
        managesPractice: written?.managesPractice ?? false,
        mfaEnabled: user.totpEnabledAt !== null,
      };
    }
    if (written === undefined) return { result: 'NOT_A_MEMBER' };
    await this.endSessions(user.id, operator);
    return { result: 'REMOVED' };
  }

  /** The membership, its audit rows and its index event; undefined: nothing to remove. */
  private async write(
    userId: string,
    role: StaffRole | null,
    managesPractice: boolean | undefined,
    operator: string,
    change: AccessChange,
    providerId: string | undefined,
  ): Promise<Written | undefined> {
    const db = this.practiceTx.tx;
    if (providerId !== undefined) {
      const doctor = await db.staffMember.findFirst({
        where: { id: providerId, isProvider: true },
        select: { id: true },
      });
      if (doctor === null) throw new NoSuchDoctorError();
    }
    // A support access of this account first, then the memberships: in the order in which its end
    // takes them (SupportAccess.end), so that the two cannot wait for each other.
    await db.$queryRaw`SELECT i.id FROM staff_invitations i
      JOIN memberships m ON m.id = i.membership_id
      WHERE m.user_id = ${userId}::uuid AND i.kind = 'SUPPORT' AND i.ended_at IS NULL
      ORDER BY i.id FOR UPDATE OF i`;
    // The member and every active manager, in one order, as the team page locks them: two changes
    // at once count each other, and the last manager cannot leave through a gap between them.
    await db.$queryRaw`SELECT id FROM memberships
      WHERE user_id = ${userId}::uuid OR (manages_practice AND status = 'ACTIVE')
      ORDER BY id FOR UPDATE`;
    const before = await db.membership.findUnique({
      where: { userId },
      select: { managesPractice: true, status: true, staffMemberId: true, kind: true },
    });
    const managedBefore = before?.status === 'ACTIVE' && before.managesPractice;
    const managesAfter = role !== null && (managesPractice ?? before?.managesPractice ?? false);
    const managers = await db.membership.count({
      where: { managesPractice: true, status: 'ACTIVE' },
    });
    if (managedBefore && !managesAfter && managers <= 1) throw new LastManagerError();
    if (role !== null && before?.kind === 'SUPPORT' && managers > 0) throw new FromSupportError();
    if (role === null) {
      // An ended membership names no doctor: another account can be that doctor.
      const { count } = await db.membership.updateMany({
        where: { userId, status: 'ACTIVE' },
        data: { status: 'DISABLED', staffMemberId: null },
      });
      if (count === 0) return undefined;
    } else {
      // Only a doctor's account names a doctor; another role drops a link it had.
      const link =
        role !== 'DOCTOR'
          ? { staffMemberId: null }
          : providerId === undefined
            ? {}
            : { staffMemberId: providerId };
      await db.membership.upsert({
        where: { userId },
        create: { userId, role, managesPractice: managesAfter, ...link },
        update: {
          role,
          managesPractice: managesAfter,
          status: 'ACTIVE',
          // Someone from support, in a practice with nobody left who manages it, has no end then.
          kind: 'MEMBER',
          expiresAt: null,
          supportAreas: [],
          ...link,
        },
      });
      if (managedBefore !== managesAfter) {
        const { id: subjectId } = await db.membership.findUniqueOrThrow({
          where: { userId },
          select: { id: true },
        });
        await this.audit.recordOperator({
          operator,
          action: managesAfter ? 'staff.management.grant' : 'staff.management.revoke',
          subjectId,
        });
      }
    }
    const { id, staffMemberId: linkAfter } = await db.membership.findUniqueOrThrow({
      where: { userId },
      select: { id: true, staffMemberId: true },
    });
    await this.audit.recordOperator({
      operator,
      action: role === null ? 'staff.role.remove' : 'staff.role.set',
      subjectId: id,
    });
    if (before?.kind === 'SUPPORT') await this.endSupport(id, operator);
    // Linking an account to a doctor is a change of access: the doctor is named in its own row.
    if (providerId !== undefined && role !== null) {
      await this.audit.recordOperator({
        operator,
        action: 'staff.provider.link',
        subjectId: providerId,
      });
    }
    // A consent is the person's: the doctor this account stops being is listed no longer (BR-24).
    const linkBefore = before?.staffMemberId ?? null;
    const ended =
      linkBefore !== null && linkBefore !== linkAfter
        ? await endConsentOf(
            { txHost: this.practiceTx, relay: this.relay, clock: this.clock },
            linkBefore,
            'link',
            (action, subjectId) => this.audit.recordOperator({ operator, action, subjectId }),
          )
        : [];
    const version = await this.relay.recordAccessChange(change);
    if (role !== null) {
      return { version, managesPractice: managesAfter, ended };
    }
    // For a restore of the practice's database from before now (ADR 0005 §8).
    const taken: Revocation = {
      kind: 'MEMBERSHIP_REMOVED',
      subjectId: id,
      occurredAt: this.clock.now().toString(),
    };
    return {
      version,
      managesPractice: managesAfter,
      revoked: { version: await this.relay.recordRevocation(taken), taken },
      ended,
    };
  }

  /**
   * Inside the same transaction: the support access this membership was, if it still runs, is over,
   * also in its history and in the audit log (M03 part 3b).
   */
  private async endSupport(membershipId: string, operator: string): Promise<void> {
    const db = this.practiceTx.tx;
    const now = dbInstantOf(this.clock.now());
    const running = await db.staffInvitation.findMany({
      where: { membershipId, kind: 'SUPPORT', endedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    for (const { id } of running) {
      await db.staffInvitation.update({ where: { id }, data: { endedAt: now } });
      await this.audit.recordOperator({
        operator,
        action: SUPPORT_AUDIT.end,
        subjectId: id,
        support: true,
      });
    }
  }

  /**
   * After the practice's change has committed, as the team page does: every session of the account
   * ends, the users row's lock first, so that a refresh under way cannot leave one behind.
   */
  private async endSessions(userId: string, operator: string): Promise<void> {
    await this.platformTx.withTransaction(async () => {
      const db = this.platformTx.tx;
      await db.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      await db.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: dbInstantOf(this.clock.now()) },
      });
      await this.platformAudit.record({
        actor: operator,
        action: SESSIONS_ENDED_BY_OPERATOR,
        outcome: 'SUCCEEDED',
      });
    });
  }

  private async installationPracticeId(): Promise<string | undefined> {
    const slug = this.env.PRACTICE_SLUG;
    if (slug === undefined) return undefined;
    const row = await this.platform.practiceSlug.findUnique({
      where: { slug },
      select: { practiceId: true },
    });
    return row?.practiceId;
  }
}
