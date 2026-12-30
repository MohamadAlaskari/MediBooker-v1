import type { IncomingMessage } from 'node:http';
import { DOCTOR_PHOTO_CONSENT_VERSION } from '@medibooker/i18n';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { Actor } from '../../common/security/actor.js';
import { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { type EndedPhoto, endPhotoOf, type PhotoEnd } from '../staff/consent-end.js';
import { requireStillManaging } from '../staff/management-lock.js';
import { DOCTOR_PHOTO, doctorPhotoOf, PHOTO_CONSENT, PHOTO_OF_DOCTOR } from './picture-columns.js';
import type { DoctorPhotoDto } from './picture.dto.js';
import { PictureIntake } from './picture-intake.js';
import { PictureStore } from './picture-store.js';
import type { PhotoAgreementDto } from './pictures.dto.js';

/** The audit actions of a doctor's photo that are no end of one (consent-end.ts); subject: the doctor. */
export const PHOTO_AUDIT = {
  upload: 'staff.photo.upload',
  /** The doctor's own yes to exactly this photo. */
  agree: 'staff.photo.agree',
} as const;

/** Whose photo a request is about, and that the caller may still change it: inside the transaction. */
type LockDoctor = () => Promise<string>;

/**
 * The photos of the doctors (W15, W23, BR-24). Practice management or the doctor uploads one, and it
 * waits: the practice's page shows it only after the doctor has agreed to exactly this photo, with
 * the consent of its own. Another photo needs a new yes. Taking it back deletes it, and a photo
 * nobody agrees to is deleted after 30 days (`PictureSweepJob`). Memberships are locked first and
 * then the doctor's row, as everywhere else a consent changes.
 */
@Injectable()
export class DoctorPhotos {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly intake: PictureIntake,
    private readonly store: PictureStore,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
  ) {}

  /** By practice management, for a doctor whose own account can agree to it. */
  async replaceOf(
    actor: Actor,
    doctorId: string,
    request: IncomingMessage,
    ip: string | undefined,
  ): Promise<DoctorPhotoDto> {
    if (!isUuid(doctorId)) throw new DomainException('NOT_FOUND');
    // Said before the file is read; the transaction asks again.
    await this.requireAccountOf(doctorId);
    return this.replace(actor, doctorId, request, ip, async () => {
      await this.lockManaged(doctorId);
      await this.requireAccountOf(doctorId);
      return doctorId;
    });
  }

  /** By practice management; it needs no account, so that a photo can always go. */
  async removeOf(actor: Actor, doctorId: string, ip: string | undefined): Promise<DoctorPhotoDto> {
    if (!isUuid(doctorId)) throw new DomainException('NOT_FOUND');
    return this.remove(actor, ip, async () => {
      await this.lockManaged(doctorId);
      return doctorId;
    });
  }

  /** One's own. It waits like any other: choosing a file is not yet agreeing to what it means. */
  async replaceMine(
    actor: Actor,
    request: IncomingMessage,
    ip: string | undefined,
  ): Promise<DoctorPhotoDto> {
    return this.replace(actor, this.ownDoctor(), request, ip, () => this.lockOwn());
  }

  /** The person's yes to the photo they saw, and to the text they read. */
  async agree(
    { userId }: Actor,
    { pictureId, textVersion }: PhotoAgreementDto,
    ip: string | undefined,
  ): Promise<DoctorPhotoDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    const doctorId = this.ownDoctor();
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.txHost.withTransaction(async () => {
      await this.lockOwn();
      const tx = this.txHost.tx;
      const photo = await tx.picture.findFirst({
        where: { staffMemberId: doctorId, ...DOCTOR_PHOTO },
        select: { id: true },
      });
      // The photo the person saw: another one since then, or none, is not what they agreed to.
      if (photo?.id !== pictureId.toLowerCase()) throw new DomainException('CONFLICT');
      const active = await tx.staffConsent.findFirst({
        where: { staffMemberId: doctorId, ...PHOTO_CONSENT },
        select: { id: true, pictureId: true, textVersion: true },
      });
      if (active?.pictureId === photo.id && active.textVersion === textVersion) return;
      const now = dbInstantOf(this.clock.now());
      if (active !== null) {
        await tx.staffConsent.update({ where: { id: active.id }, data: { withdrawnAt: now } });
      }
      await tx.staffConsent.create({
        data: {
          staffMemberId: doctorId,
          type: 'PHOTO',
          pictureId: photo.id,
          textVersion: DOCTOR_PHOTO_CONSENT_VERSION,
          givenAt: now,
          // Who agreed, as proof (GDPR Art. 7(1)).
          givenById: staff?.membershipId ?? null,
        },
      });
      await this.audit.record({ userId, action: PHOTO_AUDIT.agree, subjectId: doctorId, ipHash });
    });
    return this.of(doctorId);
  }

  /** One's own: the yes to it, if there was one, ends with it, and its files are deleted. */
  async removeMine(actor: Actor, ip: string | undefined): Promise<DoctorPhotoDto> {
    this.ownDoctor();
    return this.remove(actor, ip, () => this.lockOwn(), 'withdraw');
  }

  private async replace(
    { userId }: Actor,
    doctorId: string,
    request: IncomingMessage,
    ip: string | undefined,
    lock: LockDoctor,
  ): Promise<DoctorPhotoDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const record = (action: string): Promise<void> =>
      this.audit.record({ userId, action, subjectId: doctorId, ipHash });
    const ended = await this.intake.take('DOCTOR_PHOTO', { userId }, request, (picture) =>
      this.store.add(
        practice.id,
        { kind: 'DOCTOR_PHOTO', staffMemberId: doctorId },
        picture,
        (pictureId) =>
          this.txHost.withTransaction(async () => {
            await lock();
            const before = await endPhotoOf(this.context(), doctorId, 'replace', record);
            await this.store.finish(pictureId);
            await record(PHOTO_AUDIT.upload);
            return before;
          }),
      ),
    );
    await this.afterCommit(practice.id, ended);
    return this.of(doctorId);
  }

  private async remove(
    { userId }: Actor,
    ip: string | undefined,
    lock: LockDoctor,
    /** What it is when the doctor had agreed to it; otherwise it is a removal like any other. */
    agreed: PhotoEnd = 'remove',
  ): Promise<DoctorPhotoDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const { doctorId, ended } = await this.txHost.withTransaction(async () => {
      const id = await lock();
      const consent = await this.txHost.tx.staffConsent.findFirst({
        where: { staffMemberId: id, ...PHOTO_CONSENT },
        select: { id: true },
      });
      return {
        doctorId: id,
        ended: await endPhotoOf(
          this.context(),
          id,
          consent === null ? 'remove' : agreed,
          (action) => this.audit.record({ userId, action, subjectId: id, ipHash }),
        ),
      };
    });
    await this.afterCommit(practice.id, ended);
    return this.of(doctorId);
  }

  private context() {
    return { txHost: this.txHost, relay: this.relay, clock: this.clock };
  }

  private async afterCommit(practiceId: string, ended: EndedPhoto | undefined): Promise<void> {
    if (ended === undefined) return;
    for (const { version, taken } of ended.revoked) {
      await this.relay.journalNow(practiceId, version, taken);
    }
    await this.store.clear(practiceId, [ended.picture]);
  }

  /** The doctor this account is; 404 for any other member: there is no photo of theirs. */
  private ownDoctor(): string {
    const doctorId = requirePracticeContext(this.cls).staff?.providerId ?? null;
    if (doctorId === null) throw new DomainException('NOT_FOUND');
    return doctorId;
  }

  /** Still the same doctor's account, and active: the request began before any change of the team. */
  private async lockOwn(): Promise<string> {
    const { staff } = requirePracticeContext(this.cls);
    const doctorId = this.ownDoctor();
    const members = await this.txHost.tx.$queryRaw<{ doctor: string | null; active: boolean }[]>`
      SELECT staff_member_id AS doctor, status = 'ACTIVE' AS active FROM memberships
      WHERE id = ${staff?.membershipId}::uuid FOR SHARE`;
    if (members[0]?.active !== true || members[0].doctor !== doctorId) {
      throw new DomainException('NOT_FOUND');
    }
    await this.lockDoctor(doctorId);
    return doctorId;
  }

  private async lockManaged(doctorId: string): Promise<void> {
    const { staff } = requirePracticeContext(this.cls);
    if (staff !== undefined) await requireStillManaging(this.txHost, staff.membershipId);
    await this.lockDoctor(doctorId);
  }

  /** NO KEY: slots and working hours that name the doctor do not wait for it (consent-end.ts). */
  private async lockDoctor(doctorId: string): Promise<void> {
    const rows = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM staff_members WHERE id = ${doctorId}::uuid AND is_provider
      FOR NO KEY UPDATE`;
    if (rows.length === 0) throw new DomainException('NOT_FOUND');
  }

  /**
   * A photo nobody can agree to would only lie there. An account that stops being the doctor ends
   * the photo under the lock of the doctor's row (`endConsentOf`), so none is stored past it.
   */
  private async requireAccountOf(doctorId: string): Promise<void> {
    const doctor = await this.txHost.tx.staffMember.findFirst({
      where: { id: doctorId, isProvider: true },
      select: { membership: { select: { status: true } } },
    });
    if (doctor === null) throw new DomainException('NOT_FOUND');
    if (doctor.membership?.status !== 'ACTIVE') throw new DomainException('DOCTOR_WITHOUT_ACCOUNT');
  }

  private async of(doctorId: string): Promise<DoctorPhotoDto> {
    const doctor = await this.txHost.tx.staffMember.findUniqueOrThrow({
      where: { id: doctorId },
      select: PHOTO_OF_DOCTOR,
    });
    return doctorPhotoOf(doctor);
  }
}
