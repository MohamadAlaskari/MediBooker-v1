import type { IncomingMessage } from 'node:http';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { requireStillManaging } from '../staff/management-lock.js';
import { PICTURE_FILES, pictureOf } from './picture.dto.js';
import { LOGO } from './picture-columns.js';
import { PictureIntake } from './picture-intake.js';
import { type PictureFiles, PictureStore } from './picture-store.js';
import type { PracticeLogoDto } from './pictures.dto.js';

/** The audit actions of the logo, with the practice as their subject. */
export const LOGO_AUDIT = { update: 'theme.logo.update', remove: 'theme.logo.remove' } as const;

/**
 * The practice's logo (W19, BR-23): beside its name on every page, at once; without one stand its
 * letters. A new one takes the place of the old in one transaction, so that no page is without.
 */
@Injectable()
export class PracticeLogo {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly intake: PictureIntake,
    private readonly store: PictureStore,
    private readonly audit: PracticeAudit,
    private readonly clock: Clock,
  ) {}

  async read(): Promise<PracticeLogoDto> {
    const row = await this.txHost.tx.picture.findFirst({ where: LOGO, select: PICTURE_FILES });
    return { picture: row === null ? null : pictureOf(row), uploads: this.store.ready };
  }

  /** From the raw body of the request. */
  async replace(
    { userId }: Actor,
    request: IncomingMessage,
    ip: string | undefined,
  ): Promise<PracticeLogoDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const before = await this.intake.take('LOGO', { userId }, request, (picture) =>
      this.store.add(practice.id, { kind: 'LOGO' }, picture, (pictureId) =>
        this.changing(async () => {
          const old = await this.takeOff();
          await this.store.finish(pictureId);
          await this.audit.record({
            userId,
            action: LOGO_AUDIT.update,
            subjectId: practice.id,
            ipHash,
          });
          return old;
        }),
      ),
    );
    await this.store.clear(practice.id, before);
    return this.read();
  }

  /** Without a logo it does nothing: the letters stand there already. */
  async remove({ userId }: Actor, ip: string | undefined): Promise<PracticeLogoDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    const before = await this.changing(async () => {
      const old = await this.takeOff();
      if (old.length > 0) {
        await this.audit.record({
          userId,
          action: LOGO_AUDIT.remove,
          subjectId: practice.id,
          ipHash,
        });
      }
      return old;
    });
    await this.store.clear(practice.id, before);
    return this.read();
  }

  /** One change of the logo or the colours at a time, by someone who still has practice management. */
  private changing<T>(work: () => Promise<T>): Promise<T> {
    const { staff } = requirePracticeContext(this.cls);
    return this.txHost.withTransaction(async () => {
      if (staff !== undefined) await requireStillManaging(this.txHost, staff.membershipId);
      await this.txHost.tx.$queryRaw`SELECT 1 FROM practice_themes WHERE id = 1 FOR NO KEY UPDATE`;
      return work();
    });
  }

  private async takeOff(): Promise<PictureFiles[]> {
    const tx = this.txHost.tx;
    const logos = await tx.picture.findMany({ where: LOGO, select: { id: true, widths: true } });
    await tx.picture.updateMany({
      where: LOGO,
      data: { removedAt: dbInstantOf(this.clock.now()) },
    });
    return logos;
  }
}
