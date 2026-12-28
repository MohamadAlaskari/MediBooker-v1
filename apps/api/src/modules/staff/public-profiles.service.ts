import { PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { Actor } from '../../common/security/actor.js';
import { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Revocation } from '../../common/tenancy/revocation-journal.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf, instantOf } from '../../common/time/convert.js';
import { storedTexts } from '../practice-setup/domain/practice-setup.rules.js';
import { consentStepOf } from './domain/doctor-profile.rules.js';
import type { MyPublicProfileDto, PublicProfileDecisionDto } from './doctor-profiles.dto.js';

/** The audit actions of a person's own decision, with their doctor as the subject (BR-24). */
export const CONSENT_AUDIT = {
  give: 'staff.consent.give',
  withdraw: 'staff.consent.withdraw',
} as const;

interface Decided {
  readonly doctorId: string;
  readonly revoked?: { readonly version: bigint; readonly taken: Revocation };
}

/**
 * One's own profile on the practice's page (M03 part 2b, BR-24): what the page would show, and the
 * consent to it, given and withdrawn only by the person whose account is that doctor, effective at
 * once (the page is never cached, D2). A withdrawal is a revocation (ADR 0005 §8).
 */
@Injectable()
export class PublicProfiles {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
  ) {}

  /** 404 for an account that is no doctor of the practice: it has no profile to decide on. */
  async mine(): Promise<MyPublicProfileDto> {
    const doctorId = requirePracticeContext(this.cls).staff?.providerId ?? null;
    if (doctorId === null) throw new DomainException('NOT_FOUND');
    return this.viewOf(doctorId);
  }

  async decide(
    { userId }: Actor,
    input: PublicProfileDecisionDto,
    ip: string | undefined,
  ): Promise<MyPublicProfileDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (staff === undefined) throw new DomainException('NOT_FOUND');
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const decided = await this.txHost.withTransaction(async (): Promise<Decided> => {
      const db = this.txHost.tx;
      // Still this doctor's account, and active: the request began before any change of the team.
      const members = await db.$queryRaw<{ doctor: string | null; active: boolean }[]>`
        SELECT staff_member_id AS doctor, status = 'ACTIVE' AS active FROM memberships
        WHERE id = ${staff.membershipId}::uuid FOR SHARE`;
      const doctorId = members[0]?.active === true ? members[0].doctor : null;
      if (doctorId === null) throw new DomainException('NOT_FOUND');
      // The profile the person saw: another doctor since then is no decision about this one.
      if (doctorId !== input.doctorId) throw new DomainException('CONFLICT');
      // One decision at a time per profile: at most one consent in force (a partial unique index).
      // NO KEY: slots and working hours that name the doctor do not wait for it (consent-end.ts).
      await db.$queryRaw`SELECT id FROM staff_members WHERE id = ${doctorId}::uuid FOR NO KEY UPDATE`;
      const active = await db.staffConsent.findFirst({
        where: { staffMemberId: doctorId, type: 'PUBLIC_PROFILE', withdrawnAt: null },
        select: { id: true, textVersion: true },
      });
      const step = consentStepOf(active, input.consent, PUBLIC_PROFILE_CONSENT_VERSION);
      if (step.kind === 'KEEP') return { doctorId };
      const now = this.clock.now();
      if (step.kind !== 'GIVE') {
        await db.staffConsent.update({
          where: { id: step.closeId },
          data: { withdrawnAt: dbInstantOf(now) },
        });
      }
      if (step.kind !== 'WITHDRAW') {
        await db.staffConsent.create({
          data: {
            staffMemberId: doctorId,
            type: 'PUBLIC_PROFILE',
            textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
            givenAt: dbInstantOf(now),
            // Who agreed, as proof (GDPR Art. 7(1)).
            givenById: staff.membershipId,
          },
        });
      }
      await this.audit.record({
        userId,
        action: step.kind === 'WITHDRAW' ? CONSENT_AUDIT.withdraw : CONSENT_AUDIT.give,
        subjectId: doctorId,
        ipHash,
      });
      if (step.kind !== 'WITHDRAW') return { doctorId };
      // The doctor, not the row: a restore from before closes every consent of the doctor given
      // before now, also one an older text was renewed from (ADR 0005 §8).
      const taken: Revocation = {
        kind: 'CONSENT_WITHDRAWN',
        subjectId: doctorId,
        occurredAt: now.toString(),
      };
      return { doctorId, revoked: { version: await this.relay.recordRevocation(taken), taken } };
    });
    if (decided.revoked !== undefined) {
      await this.relay.journalNow(practice.id, decided.revoked.version, decided.revoked.taken);
    }
    return this.viewOf(decided.doctorId);
  }

  private async viewOf(doctorId: string): Promise<MyPublicProfileDto> {
    const db = this.txHost.tx;
    const doctor = await db.staffMember.findFirst({
      where: { id: doctorId, isProvider: true },
      select: {
        title: true,
        firstName: true,
        lastName: true,
        specialty: true,
        languages: true,
        hiddenAt: true,
        consents: {
          where: { type: 'PUBLIC_PROFILE', withdrawnAt: null },
          select: { textVersion: true, givenAt: true },
        },
      },
    });
    if (doctor === null) throw new DomainException('NOT_FOUND');
    const page = await db.practicePage.findUnique({ where: { id: 1 }, select: { showTeam: true } });
    const consent = doctor.consents[0];
    return {
      doctorId,
      title: doctor.title,
      firstName: doctor.firstName,
      lastName: doctor.lastName,
      specialty: storedTexts(doctor.specialty),
      languages: [...doctor.languages],
      consent:
        consent === undefined
          ? null
          : { textVersion: consent.textVersion, givenAt: instantOf(consent.givenAt).toString() },
      hidden: doctor.hiddenAt !== null,
      teamShown: page?.showTeam ?? false,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
    };
  }
}
