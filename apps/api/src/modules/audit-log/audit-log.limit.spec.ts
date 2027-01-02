import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import type { Env } from '../../config/env.schema.js';
import { AuditLogLimit } from './audit-log.limit.js';

const cls = ClsServiceManager.getClsService<RequestContext>();

function setUp(poolMax: number) {
  const limit = new AuditLogLimit({ PRACTICE_POOL_MAX: poolMax } as Env, cls);
  return <T>(practiceId: string, look: () => Promise<T>): Promise<T> =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: practiceId, market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
      });
      return limit.run(look);
    });
}

const done = (): Promise<string> => Promise.resolve('done');

describe('AuditLogLimit (M03 part 3c)', () => {
  it.each([
    [3, 2],
    [2, 1],
    [1, 1],
  ])('of %i connections, leaves one to the front desk where it can', async (pool, atOnce) => {
    const look = setUp(pool);
    const waiting = Promise.withResolvers<string>();
    const running = Array.from({ length: atOnce }, () => look('a', () => waiting.promise));
    await expect(look('a', done)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      retryAfterSeconds: 1,
    });
    // Each practice has connections of its own.
    await expect(look('b', done)).resolves.toBe('done');
    waiting.resolve('done');
    await Promise.all(running);
    await expect(look('a', done)).resolves.toBe('done');
  });

  it('gives the place back after a look that failed', async () => {
    const look = setUp(2);
    await expect(look('a', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(look('a', done)).resolves.toBe('done');
  });
});
