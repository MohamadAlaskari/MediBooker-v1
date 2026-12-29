import { PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Prisma } from '../../generated/practice/client.js';
import { validationFailed } from '../practice-setup/practice-setup.errors.js';
import {
  type DoctorPageColumns,
  type DoctorPageRevisions,
  doctorPageOf,
  doctorPageStateOf,
  type DoctorPageTexts,
  isEmptyDoctorPage,
  sameDoctorPage,
  storedDoctorPage,
} from './domain/doctor-page.rules.js';
import type { DoctorPageDto, DoctorPageInputDto } from './doctor-page.dto.js';

/** The audit action of a change of a doctor's page, with the doctor as its subject. */
export const PAGE_AUDIT = { update: 'staff.page.update' } as const;

/** What a page is read from. */
export const DOCTOR_PAGE = {
  about: true,
  focusAreas: true,
  career: true,
  pageRevision: true,
  pageAgreedRevision: true,
} as const;

export function doctorPageDtoOf(row: DoctorPageColumns & DoctorPageRevisions): DoctorPageDto {
  return { ...storedDoctorPage(row), revision: row.pageRevision, state: doctorPageStateOf(row) };
}

/** The columns of a page as Prisma writes them: JSON of its own arrays and objects. */
function columnsOf({ about, focusAreas, career }: DoctorPageTexts): {
  about: Prisma.InputJsonObject;
  focusAreas: Prisma.InputJsonObject[];
  career: Prisma.InputJsonObject[];
} {
  return {
    about,
    focusAreas: [...focusAreas],
    career: career.map(({ period, title }) => ({ period, title })),
  };
}

/**
 * The page about a doctor (M01 part 2, BR-24). Practice management or the doctor writes it, and it
 * is public only while the doctor agrees to the revision it has now: a change by anybody else waits
 * for the doctor (`PublicProfiles.decide`), and what the doctor writes needs no second yes, unless
 * the page still holds words of somebody else that wait for one. A change names the revision it was
 * made from, so that two people never overwrite each other unseen.
 */
@Injectable()
export class DoctorPages {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly audit: PracticeAudit,
  ) {}

  /** Of any doctor of the practice, for practice management. */
  async read(doctorId: string): Promise<DoctorPageDto> {
    if (!isUuid(doctorId)) throw new DomainException('NOT_FOUND');
    const row = await this.txHost.tx.staffMember.findFirst({
      where: { id: doctorId, isProvider: true },
      select: DOCTOR_PAGE,
    });
    if (row === null) throw new DomainException('NOT_FOUND');
    return doctorPageDtoOf(row);
  }

  /** By practice management: of any doctor of the practice. */
  async write(
    actor: Actor,
    doctorId: string,
    input: DoctorPageInputDto,
    ip: string | undefined,
  ): Promise<DoctorPageDto> {
    if (!isUuid(doctorId)) throw new DomainException('NOT_FOUND');
    return this.save(actor, input, ip, (writer) => {
      if (!writer.manages) throw new ForbiddenException();
      return doctorId;
    });
  }

  /** By the doctor: only one's own, and 404 for an account that is no doctor of the practice. */
  async writeOwn(
    actor: Actor,
    input: DoctorPageInputDto,
    ip: string | undefined,
  ): Promise<DoctorPageDto> {
    return this.save(actor, input, ip, (writer) => {
      if (writer.doctor === null) throw new DomainException('NOT_FOUND');
      return writer.doctor;
    });
  }

  private async save(
    { userId }: Actor,
    input: DoctorPageInputDto,
    ip: string | undefined,
    doctorOf: (writer: { readonly doctor: string | null; readonly manages: boolean }) => string,
  ): Promise<DoctorPageDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (staff === undefined) throw new DomainException('NOT_FOUND');
    const { defaultLocale } = await this.txHost.tx.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { defaultLocale: true },
    });
    const page = doctorPageOf(input, defaultLocale);
    if (page.problems.length > 0) throw validationFailed(page.problems);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      // Who writes, as it is now: the request began before any change of the team (staff rows are
      // locked first, then the doctor, in the order every path takes).
      const writers = await db.$queryRaw<
        { doctor: string | null; manages: boolean; active: boolean }[]
      >`
        SELECT staff_member_id AS doctor, manages_practice AS manages, status = 'ACTIVE' AS active
        FROM memberships WHERE id = ${staff.membershipId}::uuid FOR SHARE`;
      const writer = writers[0];
      if (writer?.active !== true) throw new ForbiddenException();
      const doctorId = doctorOf(writer);
      // NO KEY: slots and working hours that name the doctor do not wait for it (consent-end.ts).
      await db.$queryRaw`
        SELECT id FROM staff_members WHERE id = ${doctorId}::uuid FOR NO KEY UPDATE`;
      const row = await db.staffMember.findFirst({
        where: { id: doctorId, isProvider: true },
        select: {
          ...DOCTOR_PAGE,
          consents: {
            where: {
              type: 'PUBLIC_PROFILE',
              withdrawnAt: null,
              textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
            },
            select: { id: true },
          },
        },
      });
      if (row === null) throw new DomainException('NOT_FOUND');
      if (row.pageRevision !== input.revision) throw new DomainException('CONFLICT');
      if (sameDoctorPage(storedDoctorPage(row), page.value)) return doctorPageDtoOf(row);
      const pageRevision = row.pageRevision + 1;
      // One's own words need no second yes, once one agreed to what the page does with them. A page
      // that waits holds words of somebody else too, in any of its languages: changing one's own
      // part is no yes to theirs (the security review of M01 part 2). Nor is there one to no words.
      const agrees =
        writer.doctor === doctorId &&
        row.consents.length > 0 &&
        doctorPageStateOf(row) !== 'WAITING' &&
        !isEmptyDoctorPage(page.value);
      const saved = await db.staffMember.update({
        where: { id: doctorId },
        data: {
          ...columnsOf(page.value),
          pageRevision,
          pageAgreedRevision: agrees ? pageRevision : null,
        },
        select: DOCTOR_PAGE,
      });
      await this.audit.record({
        userId,
        action: PAGE_AUDIT.update,
        subjectId: doctorId,
        ipHash,
      });
      return doctorPageDtoOf(saved);
    });
  }
}
