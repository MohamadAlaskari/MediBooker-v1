import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';
import { LINA, newId, NOW, picturesWorld, PRACTICE } from '../../../test/support/pictures-world.js';
import type { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import { UnconfiguredObjectStorage } from '../storage/unconfigured-object-storage.js';
import { PictureSweepJob } from './picture-sweep.job.js';

const ago = (hours: number): Date =>
  new Date(NOW.subtract({ minutes: hours * 60 }).epochMilliseconds);
const DAYS = 24;

function setUp(options: Parameters<typeof picturesWorld>[0] = {}) {
  const world = picturesWorld(options);
  const logger = { setContext: vi.fn(), info: vi.fn(), error: vi.fn() };
  const forEachPractice = vi.fn(async (work: (practice: { id: string }) => Promise<void>) => {
    await work({ id: PRACTICE });
    return { succeeded: 1, failed: 0 };
  });
  const job = new PictureSweepJob(
    world.txHost,
    { forEachPractice } as unknown as PracticeRunner,
    world.store,
    world.clock,
    logger as unknown as PinoLogger,
  );
  return { world, job, logger, forEachPractice };
}

describe('PictureSweepJob (ADR 0018)', () => {
  it('deletes a photo nobody agreed to after 30 days, and no other', async () => {
    const { world, job, logger } = setUp();
    const photo = { kind: 'DOCTOR_PHOTO', staffMemberId: LINA } as const;
    const old = await world.existing({ ...photo, storedAt: ago(30 * DAYS + 1) });
    const agreed = await world.existing({ ...photo, storedAt: ago(90 * DAYS) });
    const waits = await world.existing({ ...photo, storedAt: ago(30 * DAYS - 1) });
    const picture = await world.existing({ storedAt: ago(90 * DAYS) });
    world.consents.push({
      id: newId(),
      staffMemberId: LINA,
      type: 'PHOTO',
      pictureId: agreed.id,
      textVersion: 'v',
      withdrawnAt: null,
    });
    await expect(job.run()).resolves.toEqual({ succeeded: 1, failed: 0 });
    expect(world.pictures.map(({ id }) => id)).toEqual([agreed.id, waits.id, picture.id]);
    await expect(world.filesOf(old)).resolves.toEqual([]);
    // Under the doctor's lock, where a yes given meanwhile would show.
    expect(world.order).toContain('lock staff_members');
    expect(logger.info).toHaveBeenCalledWith({ succeeded: 1, failed: 0 }, 'picture sweep finished');
  });

  it('deletes what an upload left that never finished, after an hour', async () => {
    const { world, job } = setUp();
    const left = await world.existing({ storedAt: null, createdAt: ago(2) });
    const underWay = await world.existing({ storedAt: null, createdAt: ago(0.5) });
    await job.run();
    expect(world.pictures.map(({ id }) => id)).toEqual([underWay.id]);
    await expect(world.filesOf(left)).resolves.toEqual([]);
    await expect(world.filesOf(underWay)).resolves.toEqual([96, 512]);
  });

  it('deletes the files that were still there after their picture was removed', async () => {
    const { world, job } = setUp();
    const removed = await world.existing({ removedAt: ago(1) });
    await job.run();
    expect(world.pictures).toEqual([]);
    await expect(world.filesOf(removed)).resolves.toEqual([]);
  });

  it('opens no practice without a storage: there is nothing to delete', async () => {
    const { job, forEachPractice } = setUp({
      storage: (clock) => new UnconfiguredObjectStorage(clock),
    });
    await expect(job.run()).resolves.toEqual({ succeeded: 0, failed: 0 });
    expect(forEachPractice).not.toHaveBeenCalled();
  });

  it('never rejects in the background: the platform database may be away for the moment', async () => {
    const { job, logger, forEachPractice } = setUp();
    forEachPractice.mockRejectedValueOnce(new Error('refused'));
    await expect(job.runInBackground()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
    await expect(job.runInBackground()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
