import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PinoLogger } from 'nestjs-pino';
import { PracticeRunner, type PracticeRunSummary } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { UNFINISHED_UPLOAD_HOURS, WAITING_PHOTO_DAYS } from './domain/picture.rules.js';
import { DOCTOR_PHOTO, PHOTO_CONSENT } from './picture-columns.js';
import { PictureStore } from './picture-store.js';

export const PICTURE_SWEEP_JOB = 'picture-sweep';

/** A few at a time: every practice has its own database, and they share one connection budget. */
const CONCURRENCY = 4;

/**
 * Deletes the pictures nobody will see again, every hour (ADR 0018): a doctor's photo that nobody
 * agreed to for 30 days (BR-24), an upload that never finished, and the files that were still there
 * after their picture was removed. Several instances only repeat work: deleting twice is fine.
 */
@Injectable()
export class PictureSweepJob {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly runner: PracticeRunner,
    private readonly store: PictureStore,
    private readonly clock: Clock,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(PictureSweepJob.name);
  }

  /** One run over all practices; a practice that fails is logged and does not stop the others. */
  async run(): Promise<PracticeRunSummary> {
    // Without a storage there are no files, and no row could end: nothing could be deleted.
    if (!this.store.ready) return { succeeded: 0, failed: 0 };
    const summary = await this.runner.forEachPractice(({ id }) => this.sweep(id), {
      concurrency: CONCURRENCY,
    });
    this.logger.info(summary, 'picture sweep finished');
    return summary;
  }

  /** A run nobody waits for. Never rejects: the platform database may be away for the moment. */
  @Cron('20 * * * *', { name: PICTURE_SWEEP_JOB, timeZone: 'UTC' })
  async runInBackground(): Promise<void> {
    try {
      await this.run();
    } catch (error) {
      this.logger.error({ err: error }, 'picture sweep failed');
    }
  }

  private async sweep(practiceId: string): Promise<void> {
    const now = this.clock.now();
    await this.endWaitingPhotos(now);
    const db = this.txHost.tx;
    await db.picture.updateMany({
      where: {
        storedAt: null,
        removedAt: null,
        createdAt: { lt: dbInstantOf(now.subtract({ hours: UNFINISHED_UPLOAD_HOURS })) },
      },
      data: { removedAt: dbInstantOf(now) },
    });
    const removed = await db.picture.findMany({
      where: { removedAt: { not: null } },
      select: { id: true, widths: true },
    });
    await this.store.clear(practiceId, removed);
  }

  private async endWaitingPhotos(now: Temporal.Instant): Promise<void> {
    const waiting = {
      ...DOCTOR_PHOTO,
      storedAt: { lt: dbInstantOf(now.subtract({ hours: WAITING_PHOTO_DAYS * 24 })) },
    };
    const photos = await this.txHost.tx.picture.findMany({
      where: waiting,
      select: { id: true, staffMemberId: true },
    });
    for (const { id, staffMemberId } of photos) {
      if (staffMemberId === null) continue;
      await this.txHost.withTransaction(async () => {
        const tx = this.txHost.tx;
        // As a decision about it locks it: a yes given meanwhile keeps the photo.
        await tx.$queryRaw`
          SELECT 1 FROM staff_members WHERE id = ${staffMemberId}::uuid FOR NO KEY UPDATE`;
        const agreed = await tx.staffConsent.findFirst({
          where: { staffMemberId, pictureId: id, ...PHOTO_CONSENT },
          select: { id: true },
        });
        if (agreed !== null) return;
        await tx.picture.updateMany({
          where: { id, ...waiting },
          data: { removedAt: dbInstantOf(now) },
        });
      });
    }
  }
}
