import type { IncomingMessage } from 'node:http';
import { LOCALES } from '@medibooker/i18n';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { LINE_TEXT, storedTexts, textsOf } from '../practice-setup/domain/practice-setup.rules.js';
import { validationFailed } from '../practice-setup/practice-setup.errors.js';
import { requireStillManaging } from '../staff/management-lock.js';
import { isOrderOf, MAX_GALLERY_PICTURES, PICTURE_ALT_MAX } from './domain/picture.rules.js';
import { PICTURE_FILES, pictureOf } from './picture.dto.js';
import { GALLERY, GALLERY_ORDER } from './picture-columns.js';
import { PictureIntake } from './picture-intake.js';
import { type PictureFiles, PictureStore } from './picture-store.js';
import type {
  PictureDescriptionDto,
  PictureOrderDto,
  PracticePictureDto,
  PracticePicturesDto,
} from './pictures.dto.js';

/** The audit actions of the page's pictures, with the practice as their subject. */
export const PICTURE_AUDIT = {
  add: 'practice_page.picture.add',
  describe: 'practice_page.picture.describe',
  order: 'practice_page.picture.order',
  remove: 'practice_page.picture.remove',
} as const;

/**
 * The pictures of the practice's page (W20, BR-22): up to 12, in an order, each described in the
 * practice's languages. A change is public at once, because it is no part of the page's draft; one
 * without a description in the default language is not shown (`isDescribed`). All changes take the
 * page's row first, so that neither the limit nor the order is passed by two at a time.
 */
@Injectable()
export class PracticePictures {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly intake: PictureIntake,
    private readonly store: PictureStore,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
  ) {}

  async list(): Promise<PracticePicturesDto> {
    const db = this.txHost.tx;
    const { supportedLocales, defaultLocale } = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { supportedLocales: true, defaultLocale: true },
    });
    const rows = await db.picture.findMany({
      where: GALLERY,
      select: { ...PICTURE_FILES, alt: true },
      orderBy: GALLERY_ORDER,
    });
    return {
      pictures: rows.map((row) => ({ ...pictureOf(row), alt: storedTexts(row.alt) })),
      max: MAX_GALLERY_PICTURES,
      uploads: this.store.ready,
      locales: LOCALES.filter((locale) => supportedLocales.includes(locale)),
      defaultLocale,
    };
  }

  /** From the raw body of the request; the new one comes last. */
  async add(
    { userId }: Actor,
    request: IncomingMessage,
    ip: string | undefined,
  ): Promise<PracticePictureDto> {
    const { practice } = requirePracticeContext(this.cls);
    // Said before the file is read; the transaction asks again.
    await this.requireRoom();
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const id = await this.intake.take('GALLERY', { userId }, request, (picture) =>
      this.store.add(practice.id, { kind: 'GALLERY' }, picture, (pictureId) =>
        this.changing(async () => {
          await this.requireRoom();
          const { _max } = await this.txHost.tx.picture.aggregate({
            where: GALLERY,
            _max: { sortOrder: true },
          });
          await this.store.finish(pictureId, { sortOrder: (_max.sortOrder ?? -1) + 1 });
          await this.audit.record({
            userId,
            action: PICTURE_AUDIT.add,
            subjectId: practice.id,
            ipHash,
          });
          return pictureId;
        }),
      ),
    );
    return this.one(id);
  }

  async describe(
    { userId }: Actor,
    pictureId: string,
    input: PictureDescriptionDto,
    ip: string | undefined,
  ): Promise<PracticePictureDto> {
    const { practice } = requirePracticeContext(this.cls);
    if (!isUuid(pictureId)) throw new DomainException('NOT_FOUND');
    const alt = textsOf('alt', input.alt, LOCALES, {
      required: false,
      max: PICTURE_ALT_MAX,
      pattern: LINE_TEXT,
    });
    if (alt.problems.length > 0) throw validationFailed(alt.problems);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.changing(async () => {
      const { count } = await this.txHost.tx.picture.updateMany({
        where: { id: pictureId, ...GALLERY },
        data: { alt: alt.value },
      });
      if (count === 0) throw new DomainException('NOT_FOUND');
      await this.audit.record({
        userId,
        action: PICTURE_AUDIT.describe,
        subjectId: practice.id,
        ipHash,
      });
    });
    return this.one(pictureId);
  }

  /** CONFLICT when a picture came or went since the order was made. */
  async order(
    { userId }: Actor,
    { pictureIds }: PictureOrderDto,
    ip: string | undefined,
  ): Promise<PracticePicturesDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.changing(async () => {
      const tx = this.txHost.tx;
      const stored = await tx.picture.findMany({ where: GALLERY, select: { id: true } });
      const given = pictureIds.map((id) => id.toLowerCase());
      const known = stored.map(({ id }) => id);
      if (!isOrderOf(given, known)) throw new DomainException('CONFLICT');
      for (const [sortOrder, id] of given.entries()) {
        await tx.picture.update({ where: { id }, data: { sortOrder }, select: { id: true } });
      }
      await this.audit.record({
        userId,
        action: PICTURE_AUDIT.order,
        subjectId: practice.id,
        ipHash,
      });
    });
    return this.list();
  }

  /** Off the page with the commit, and its files deleted right after it. */
  async remove({ userId }: Actor, pictureId: string, ip: string | undefined): Promise<void> {
    const { practice } = requirePracticeContext(this.cls);
    if (!isUuid(pictureId)) throw new DomainException('NOT_FOUND');
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const removed = await this.changing(async (): Promise<PictureFiles> => {
      const tx = this.txHost.tx;
      const picture = await tx.picture.findFirst({
        where: { id: pictureId, ...GALLERY },
        select: { id: true, widths: true },
      });
      if (picture === null) throw new DomainException('NOT_FOUND');
      await tx.picture.update({
        where: { id: picture.id },
        data: { removedAt: dbInstantOf(this.clock.now()), alt: {} },
        select: { id: true },
      });
      await this.audit.record({
        userId,
        action: PICTURE_AUDIT.remove,
        subjectId: practice.id,
        ipHash,
      });
      return picture;
    });
    await this.store.clear(practice.id, [removed]);
  }

  /** One change of the pictures at a time, by someone who still has practice management. */
  private changing<T>(work: () => Promise<T>): Promise<T> {
    const { staff } = requirePracticeContext(this.cls);
    return this.txHost.withTransaction(async () => {
      if (staff !== undefined) await requireStillManaging(this.txHost, staff.membershipId);
      await this.txHost.tx.$queryRaw`SELECT 1 FROM practice_pages WHERE id = 1 FOR NO KEY UPDATE`;
      return work();
    });
  }

  private async requireRoom(): Promise<void> {
    const count = await this.txHost.tx.picture.count({ where: GALLERY });
    if (count < MAX_GALLERY_PICTURES) return;
    throw new DomainException('PICTURE_LIMIT_REACHED', { params: { max: MAX_GALLERY_PICTURES } });
  }

  private async one(id: string): Promise<PracticePictureDto> {
    const row = await this.txHost.tx.picture.findFirst({
      where: { id, ...GALLERY },
      select: { ...PICTURE_FILES, alt: true },
    });
    if (row === null) throw new DomainException('NOT_FOUND');
    return { ...pictureOf(row), alt: storedTexts(row.alt) };
  }
}
