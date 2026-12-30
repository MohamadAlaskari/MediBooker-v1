import { DOCTOR_PHOTO_CONSENT_VERSION, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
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
import { doctorPhotoOf, PHOTO_OF_DOCTOR } from '../pictures/picture-columns.js';
import { storedTexts } from '../practice-setup/domain/practice-setup.rules.js';
import { ObjectStorage } from '../storage/object-storage.js';
import {
  type DoctorPageColumns,
  type DoctorPageRevisions,
  doctorPageStateOf,
} from './domain/doctor-page.rules.js';
import { consentStepOf } from './domain/doctor-profile.rules.js';
import { DOCTOR_PAGE, doctorPageDtoOf } from './doctor-pages.service.js';
import type { MyPublicProfileDto, PublicProfileDecisionDto } from './doctor-profiles.dto.js';

/** The audit actions of a person's own decision, with their doctor as the subject (BR-24). */
export const CONSENT_AUDIT = {
  give: 'staff.consent.give',
  withdraw: 'staff.consent.withdraw',
  /** Agreeing to the page about oneself as it is now (M01 part 2). */
  page: 'staff.page.agree',
} as const;

interface Decided {
  readonly doctorId: string;
  readonly revoked?: { readonly version: bigint; readonly taken: Revocation };
}

/**
 * One's own profile on the practice's page (M03 part 2b, BR-24): what the page would show, and the
 * consent to it, given and withdrawn only by the person whose account is that doctor, effective at
 * once (the page is never cached, D2). A withdrawal is a revocation (ADR 0005 §8). With the consent
 * the person agrees to the page about them as they read it: practice management may write it, but
 * nothing of it is public before (M01 part 2, `DoctorPages`).
 */
@Injectable()
export class PublicProfiles {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
    private readonly storage: ObjectStorage,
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
      const pages = await db.$queryRaw<(DoctorPageColumns & DoctorPageRevisions)[]>`
        SELECT about, focus_areas AS "focusAreas", career, page_revision AS "pageRevision",
          page_agreed_revision AS "pageAgreedRevision"
        FROM staff_members WHERE id = ${doctorId}::uuid FOR NO KEY UPDATE`;
      const page = pages[0];
      if (page === undefined) throw new DomainException('NOT_FOUND');
      // The profile the person read: words written since then are none they agreed to, and a new
      // name counts the revision up too (`DoctorProfiles.update`).
      if (input.consent && page.pageRevision !== input.pageRevision) {
        throw new DomainException('CONFLICT');
      }
      const active = await db.staffConsent.findFirst({
        where: { staffMemberId: doctorId, type: 'PUBLIC_PROFILE', withdrawnAt: null },
        select: { id: true, textVersion: true },
      });
      const step = consentStepOf(active, input.consent, PUBLIC_PROFILE_CONSENT_VERSION);
      const record = (action: string): Promise<void> =>
        this.audit.record({ userId, action, subjectId: doctorId, ipHash });
      if (input.consent && doctorPageStateOf(page) === 'WAITING') {
        await db.staffMember.update({
          where: { id: doctorId },
          data: { pageAgreedRevision: page.pageRevision },
        });
        await record(CONSENT_AUDIT.page);
      }
      if (step.kind === 'KEEP') return { doctorId };
      const now = this.clock.now();
      if (step.kind !== 'GIVE') {
        await db.staffConsent.update({
          where: { id: step.closeId },
          data: { withdrawnAt: dbInstantOf(now) },
        });
      }
      if (step.kind === 'WITHDRAW') {
        // With the consent goes the yes to the page: the next consent is one to words read then.
        await db.staffMember.update({
          where: { id: doctorId },
          data: { pageAgreedRevision: null },
        });
      } else {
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
      await record(step.kind === 'WITHDRAW' ? CONSENT_AUDIT.withdraw : CONSENT_AUDIT.give);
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
        ...DOCTOR_PAGE,
        pictures: PHOTO_OF_DOCTOR.pictures,
        consents: {
          where: { withdrawnAt: null },
          select: { type: true, pictureId: true, textVersion: true, givenAt: true },
        },
      },
    });
    if (doctor === null) throw new DomainException('NOT_FOUND');
    const page = await db.practicePage.findUnique({ where: { id: 1 }, select: { showTeam: true } });
    const { supportedLocales, defaultLocale } = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { supportedLocales: true, defaultLocale: true },
    });
    const consent = doctor.consents.find(({ type }) => type === 'PUBLIC_PROFILE');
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
      page: doctorPageDtoOf(doctor),
      photo: doctorPhotoOf(doctor),
      photoTextVersion: DOCTOR_PHOTO_CONSENT_VERSION,
      uploads: this.storage.configured,
      locales: supportedLocales,
      defaultLocale,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
    };
  }
}
