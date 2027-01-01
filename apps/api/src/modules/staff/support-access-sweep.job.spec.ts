import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';
import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import { SupportAccessSweepJob } from './support-access-sweep.job.js';

const NOW = Temporal.Instant.from('2026-12-02T09:15:00Z');
const PRACTICE = 'practice-a';

interface Row {
  readonly id: string;
  readonly userId: string;
  readonly kind: 'MEMBER' | 'SUPPORT';
  status: 'ACTIVE' | 'DISABLED';
  expiresAt: Date | null;
}

interface Where {
  readonly id?: string;
  readonly kind: string;
  readonly status: string;
  readonly expiresAt: { readonly lte: Date };
}

function rowOf(id: string, place: Partial<Row> = {}): Row {
  return {
    id,
    userId: `user-${id}`,
    kind: 'SUPPORT',
    status: 'ACTIVE',
    expiresAt: new Date('2026-12-02T09:15:00Z'),
    ...place,
  };
}

function setUp(rows: Row[], beforeUpdate: () => void = () => undefined) {
  const order: string[] = [];
  const fits = (row: Row, where: Where): boolean =>
    (where.id === undefined || where.id === row.id) &&
    row.kind === where.kind &&
    row.status === where.status &&
    row.expiresAt !== null &&
    row.expiresAt <= where.expiresAt.lte;
  const membership = {
    findMany: vi.fn(({ where }: { where: Where }) =>
      Promise.resolve(
        rows.filter((row) => fits(row, where)).map(({ id, userId }) => ({ id, userId })),
      ),
    ),
    updateMany: vi.fn(({ where, data }: { where: Where; data: Partial<Row> }) => {
      beforeUpdate();
      const found = rows.filter((row) => fits(row, where));
      for (const row of found) Object.assign(row, data);
      return Promise.resolve({ count: found.length });
    }),
  };
  const txHost = {
    tx: { membership },
    withTransaction: async <T>(work: () => Promise<T>): Promise<T> => {
      order.push('begin');
      const result = await work();
      order.push('commit');
      return result;
    },
  } as unknown as PracticeTransactionHost;
  const relay = {
    recordAccessChange: vi.fn(() => {
      order.push('record');
      return Promise.resolve(7n);
    }),
    applyNow: vi.fn(() => {
      order.push('apply');
      return Promise.resolve();
    }),
  };
  const logger = { setContext: vi.fn(), info: vi.fn(), error: vi.fn() };
  const forEachPractice = vi.fn(async (work: (practice: { id: string }) => Promise<void>) => {
    await work({ id: PRACTICE });
    return { succeeded: 1, failed: 0 };
  });
  const job = new SupportAccessSweepJob(
    txHost,
    { forEachPractice } as unknown as PracticeRunner,
    relay as unknown as IntegrationRelay,
    new FixedClock(NOW),
    logger as unknown as PinoLogger,
  );
  return { job, order, relay, logger, forEachPractice };
}

describe('SupportAccessSweepJob (ADR 0005 §9.4)', () => {
  it('closes what ran out, in the practice and in the index, and nothing else', async () => {
    const rows = [
      rowOf('ran-out'),
      rowOf('runs', { expiresAt: new Date('2026-12-02T09:15:01Z') }),
      rowOf('ended', { status: 'DISABLED' }),
      rowOf('team', { kind: 'MEMBER', expiresAt: null }),
    ];
    const { job, order, relay, logger } = setUp(rows);
    await expect(job.run()).resolves.toEqual({ succeeded: 1, failed: 0 });
    expect(rows.map(({ id, status }) => [id, status])).toEqual([
      ['ran-out', 'DISABLED'],
      ['runs', 'ACTIVE'],
      ['ended', 'DISABLED'],
      ['team', 'ACTIVE'],
    ]);
    const change = { userId: 'user-ran-out', capacity: 'STAFF', active: false };
    expect(relay.recordAccessChange.mock.calls).toEqual([[change]]);
    expect(relay.applyNow.mock.calls).toEqual([[PRACTICE, 7n, change]]);
    // The event commits with the row; the index follows after it.
    expect(order).toEqual(['begin', 'record', 'commit', 'apply']);
    expect(logger.info).toHaveBeenCalledWith(
      { succeeded: 1, failed: 0 },
      'support access sweep finished',
    );
  });

  it('leaves one that was let in anew at the same moment', async () => {
    const row = rowOf('again');
    const { job, relay } = setUp([row], () => {
      row.expiresAt = new Date('2026-12-03T09:15:00Z');
    });
    await job.run();
    expect(row.status).toBe('ACTIVE');
    expect(relay.recordAccessChange).not.toHaveBeenCalled();
    expect(relay.applyNow).not.toHaveBeenCalled();
  });

  it('never rejects in the background: the platform database may be away for the moment', async () => {
    const { job, logger, forEachPractice } = setUp([]);
    forEachPractice.mockRejectedValueOnce(new Error('refused'));
    await expect(job.runInBackground()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
    await expect(job.runInBackground()).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
