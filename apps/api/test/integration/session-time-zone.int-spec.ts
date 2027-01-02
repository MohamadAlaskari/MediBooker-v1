/**
 * The API's sessions run on UTC, also on a server that has another time zone of its own (found by
 * the security review of M03 part 3c). The Prisma adapter writes and reads a moment without its
 * offset, so in any other session the API would store every moment shifted, and agree only with
 * itself: not with now(), with the seed or with what another tool reads.
 */
import { practiceNames } from '@medibooker/db-migrate';
import { getTransactionHostToken } from '@nestjs-cls/transactional';
import { beforeAll, describe, expect, it } from 'vitest';
import { PlatformPrismaService } from '../../src/common/database/platform-prisma.service.js';
import { PracticeRunner } from '../../src/common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../src/common/tenancy/practice-transactional.adapter.js';
import { usePracticeDatabases } from '../support/practices.js';
import { useProbeApps } from './probes/probe-app.js';
import { quoteIdent, withClient } from './support/sql.js';

const MOMENT = new Date('2026-11-16T05:00:00.123Z');

interface Seen {
  readonly zone: string;
  /** What the database took the moment for, in milliseconds. */
  readonly written: number;
  /** The same moment, said by the database. */
  readonly read: Date;
}

const AS_IT_IS: readonly Seen[] = [{ zone: 'UTC', written: MOMENT.getTime(), read: MOMENT }];

describe("the time zone of the API's sessions", () => {
  const databases = usePracticeDatabases();
  const startApp = useProbeApps(() => databases.apiEnv);

  beforeAll(async () => {
    const platform = new URL(databases.platformOwnerUrl).pathname.slice(1);
    const { databaseName } = practiceNames(databases.practiceA.practiceId);
    await withClient(databases.superuserUrl(), async (admin) => {
      for (const name of [platform, databaseName]) {
        await admin.query(`ALTER DATABASE ${quoteIdent(name)} SET timezone TO 'Asia/Riyadh'`);
      }
    });
  });

  it('is UTC in the platform database', async () => {
    const platform = (await startApp()).get(PlatformPrismaService);
    const seen = await platform.$queryRaw<Seen[]>`
      SELECT current_setting('TimeZone') AS zone,
        (extract(epoch FROM ${MOMENT}::timestamptz) * 1000)::float8 AS written,
        to_timestamp(${MOMENT.getTime()}::float8 / 1000) AS read`;
    expect(seen).toEqual(AS_IT_IS);
  });

  it('is UTC in the database of a practice', async () => {
    const app = await startApp();
    const txHost = app.get<PracticeTransactionHost>(getTransactionHostToken('practice'), {
      strict: false,
    });
    const seen = await app.get(PracticeRunner).runInPractice(
      databases.practiceA.practiceId,
      () => txHost.tx.$queryRaw<Seen[]>`
        SELECT current_setting('TimeZone') AS zone,
          (extract(epoch FROM ${MOMENT}::timestamptz) * 1000)::float8 AS written,
          to_timestamp(${MOMENT.getTime()}::float8 / 1000) AS read`,
      { purpose: 'job' },
    );
    expect(seen).toEqual(AS_IT_IS);
  });
});
