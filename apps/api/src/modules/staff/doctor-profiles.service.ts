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
import type { Revocation } from '../../common/tenancy/revocation-journal.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { doctorPhotoOf, PHOTO_OF_DOCTOR, type PhotoRows } from '../pictures/picture-columns.js';
import {
  LINE_TEXT,
  storedTexts,
  textsOf,
  withOtherLanguages,
} from '../practice-setup/domain/practice-setup.rules.js';
import { validationFailed } from '../practice-setup/practice-setup.errors.js';
import { ObjectStorage } from '../storage/object-storage.js';
import {
  type DoctorPageColumns,
  type DoctorPageRevisions,
  doctorPageStateOf,
} from './domain/doctor-page.rules.js';
import { MAX_DOCTOR_PROFILES, SPECIALTY_MAX, titleOf } from './domain/doctor-profile.rules.js';
import type {
  DoctorProfileDto,
  DoctorProfileInputDto,
  DoctorProfilePatchDto,
  DoctorProfilesDto,
} from './doctor-profiles.dto.js';
import { endConsentOf, type Revoked } from './consent-end.js';
import { DOCTOR_PAGE } from './doctor-pages.service.js';
import { requireStillManaging } from './management-lock.js';

/** The audit actions of the doctors' profiles, each with the doctor as its subject. */
export const PROFILE_AUDIT = {
  create: 'staff.profile.create',
  update: 'staff.profile.update',
  hide: 'staff.profile.hide',
  show: 'staff.profile.show',
} as const;

/** One lock for every new profile of the practice: the count and its cap come one at a time. */
const NEW_PROFILE_LOCK = 'doctor-profile:create';

const PROFILE = {
  id: true,
  title: true,
  firstName: true,
  lastName: true,
  specialty: true,
  languages: true,
  hiddenAt: true,
  ...DOCTOR_PAGE,
  membership: { select: { id: true, status: true } },
  pictures: PHOTO_OF_DOCTOR.pictures,
  // Both the person can give: to the listing and to the photo.
  consents: { where: { withdrawnAt: null }, select: { type: true, pictureId: true } },
} as const;

interface ProfileRow extends DoctorPageColumns, DoctorPageRevisions, PhotoRows {
  readonly id: string;
  readonly title: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly specialty: unknown;
  readonly languages: readonly string[];
  readonly hiddenAt: Date | null;
  readonly membership: { readonly id: string; readonly status: string } | null;
  readonly consents: readonly { readonly type: string; readonly pictureId: string | null }[];
}

function viewOf(row: ProfileRow): DoctorProfileDto {
  return {
    id: row.id,
    title: row.title,
    firstName: row.firstName,
    lastName: row.lastName,
    specialty: storedTexts(row.specialty),
    languages: [...row.languages],
    hidden: row.hiddenAt !== null,
    consent: row.consents.some(({ type }) => type === 'PUBLIC_PROFILE'),
    // A deactivated member is no longer this doctor's account: its link went with it.
    membershipId: row.membership?.status === 'ACTIVE' ? row.membership.id : null,
    page: doctorPageStateOf(row),
    photo: doctorPhotoOf(row),
  };
}

/**
 * The practice's doctors as practice management keeps them (M03 part 2b): their names, specialty
 * and languages, and whether the page may show them at all. Whether it does is the person's own
 * decision (BR-24, `PublicProfiles`): nothing here consents for anyone.
 */
@Injectable()
export class DoctorProfiles {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly relay: IntegrationRelay,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
    private readonly storage: ObjectStorage,
  ) {}

  async list(): Promise<DoctorProfilesDto> {
    const db = this.txHost.tx;
    const settings = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { supportedLocales: true, defaultLocale: true },
    });
    const rows = await db.staffMember.findMany({
      where: { isProvider: true },
      select: PROFILE,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    });
    return {
      doctors: rows.map(viewOf),
      uploads: this.storage.configured,
      locales: settings.supportedLocales,
      defaultLocale: settings.defaultLocale,
    };
  }

  async create(
    { userId }: Actor,
    input: DoctorProfileInputDto,
    ip: string | undefined,
  ): Promise<DoctorProfileDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    const { value: specialty } = await this.specialtyOf(input.specialty ?? {});
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const id = await this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      if (staff !== undefined) await requireStillManaging(this.txHost, staff.membershipId);
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${NEW_PROFILE_LOCK}, 0))`;
      const count = await db.staffMember.count({ where: { isProvider: true } });
      if (count >= MAX_DOCTOR_PROFILES) throw new DomainException('DOCTOR_LIMIT_REACHED');
      const created = await db.staffMember.create({
        data: {
          title: titleOf(input.title ?? null),
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          specialty,
          languages: [...(input.languages ?? [])],
          isProvider: true,
        },
        select: { id: true },
      });
      await this.audit.record({
        userId,
        action: PROFILE_AUDIT.create,
        subjectId: created.id,
        ipHash,
      });
      return created.id;
    });
    return this.one(id);
  }

  /**
   * Names, specialty and languages as practice management corrects them, and whether the page may
   * show the profile. Hiding is a revocation (ADR 0005 §8): a restore from before it hides again.
   */
  async update(
    { userId }: Actor,
    doctorId: string,
    input: DoctorProfilePatchDto,
    ip: string | undefined,
  ): Promise<DoctorProfileDto> {
    const { practice, staff } = requirePracticeContext(this.cls);
    if (!isUuid(doctorId)) throw new DomainException('NOT_FOUND');
    const specialty =
      input.specialty === undefined ? undefined : await this.specialtyOf(input.specialty);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const revoked = await this.txHost.withTransaction(async (): Promise<Revoked[]> => {
      const db = this.txHost.tx;
      if (staff !== undefined) await requireStillManaging(this.txHost, staff.membershipId);
      // NO KEY: slots and working hours that name the doctor do not wait for it (consent-end.ts).
      const rows = await db.$queryRaw<
        {
          hidden: boolean;
          title: string | null;
          first_name: string;
          last_name: string;
          specialty: unknown;
        }[]
      >`
          SELECT hidden_at IS NOT NULL AS hidden, title, first_name, last_name, specialty
          FROM staff_members
          WHERE id = ${doctorId}::uuid AND is_provider FOR NO KEY UPDATE`;
      const row = rows[0];
      if (row === undefined) throw new DomainException('NOT_FOUND');
      const fields = {
        ...(input.title === undefined ? {} : { title: titleOf(input.title) }),
        ...(input.firstName === undefined ? {} : { firstName: input.firstName.trim() }),
        ...(input.lastName === undefined ? {} : { lastName: input.lastName.trim() }),
        ...(specialty === undefined
          ? {}
          : { specialty: withOtherLanguages(specialty.value, row.specialty, specialty.locales) }),
        ...(input.languages === undefined ? {} : { languages: [...input.languages] }),
      };
      const hide = input.hidden !== undefined && input.hidden !== row.hidden;
      const now = this.clock.now();
      if (Object.keys(fields).length === 0 && !hide) return [];
      const renamed =
        (fields.title !== undefined && fields.title !== row.title) ||
        (fields.firstName !== undefined && fields.firstName !== row.first_name) ||
        (fields.lastName !== undefined && fields.lastName !== row.last_name);
      await db.staffMember.update({
        where: { id: doctorId },
        data: {
          ...fields,
          ...(hide ? { hiddenAt: input.hidden ? dbInstantOf(now) : null } : {}),
          // A page the doctor still has open shows the old name: its yes is none to the new one.
          ...(renamed ? { pageRevision: { increment: 1 } } : {}),
        },
      });
      const record = (action: string): Promise<void> =>
        this.audit.record({ userId, action, subjectId: doctorId, ipHash });
      if (Object.keys(fields).length > 0) await record(PROFILE_AUDIT.update);
      const revocations: Revoked[] = [];
      // The person agreed to be listed under the name it had: under another, they agree again.
      if (renamed) {
        const ended = await endConsentOf(
          { txHost: this.txHost, relay: this.relay, clock: this.clock },
          doctorId,
          'name',
          (action) => record(action),
        );
        revocations.push(...ended);
      }
      if (!hide) return revocations;
      await record(input.hidden ? PROFILE_AUDIT.hide : PROFILE_AUDIT.show);
      if (!input.hidden) return revocations;
      const taken: Revocation = {
        kind: 'PROFILE_HIDDEN',
        subjectId: doctorId,
        occurredAt: now.toString(),
      };
      return [...revocations, { version: await this.relay.recordRevocation(taken), taken }];
    });
    for (const { version, taken } of revoked) {
      await this.relay.journalNow(practice.id, version, taken);
    }
    return this.one(doctorId);
  }

  /** The specialty per language of the practice, all optional, and which languages those are. */
  private async specialtyOf(input: Readonly<Record<string, unknown>>): Promise<{
    readonly value: Readonly<Record<string, string>>;
    readonly locales: readonly string[];
  }> {
    const settings = await this.txHost.tx.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { supportedLocales: true },
    });
    const specialty = textsOf('specialty', input, settings.supportedLocales, {
      required: false,
      max: SPECIALTY_MAX,
      pattern: LINE_TEXT,
    });
    if (specialty.problems.length > 0) throw validationFailed(specialty.problems);
    return { value: specialty.value, locales: settings.supportedLocales };
  }

  private async one(doctorId: string): Promise<DoctorProfileDto> {
    const row = await this.txHost.tx.staffMember.findFirst({
      where: { id: doctorId, isProvider: true },
      select: PROFILE,
    });
    if (row === null) throw new DomainException('NOT_FOUND');
    return viewOf(row);
  }
}
