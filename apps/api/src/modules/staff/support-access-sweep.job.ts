import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PinoLogger } from 'nestjs-pino';
import { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { AccessChange } from '../../common/tenancy/practice-access-index.js';
import { PracticeRunner, type PracticeRunSummary } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';

export const SUPPORT_ACCESS_SWEEP_JOB = 'support-access-sweep';

/** A few at a time: every practice has its own database, and they share one connection budget. */
const CONCURRENCY = 4;

/**
 * Closes the support accesses that ran out, every hour (ADR 0005 §9.4). They open nothing from their
 * end on, because every request asks for it. Here their rows end too: the membership is DISABLED and
 * its index row inactive, so that nothing opens them again that reads the status and not the end,
 * such as a version of the API from before support access, after a rollback. Several instances only
 * repeat work.
 */
@Injectable()
export class SupportAccessSweepJob {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly runner: PracticeRunner,
    private readonly relay: IntegrationRelay,
    private readonly clock: Clock,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupportAccessSweepJob.name);
  }

  /** One run over all practices; a practice that fails is logged and does not stop the others. */
  async run(): Promise<PracticeRunSummary> {
    const summary = await this.runner.forEachPractice(({ id }) => this.sweep(id), {
      concurrency: CONCURRENCY,
    });
    this.logger.info(summary, 'support access sweep finished');
    return summary;
  }

  /** A run nobody waits for. Never rejects: the platform database may be away for the moment. */
  @Cron('40 * * * *', { name: SUPPORT_ACCESS_SWEEP_JOB, timeZone: 'UTC' })
  async runInBackground(): Promise<void> {
    try {
      await this.run();
    } catch (error) {
      this.logger.error({ err: error }, 'support access sweep failed');
    }
  }

  private async sweep(practiceId: string): Promise<void> {
    const over = {
      kind: 'SUPPORT',
      status: 'ACTIVE',
      expiresAt: { lte: dbInstantOf(this.clock.now()) },
    } as const;
    const members = await this.txHost.tx.membership.findMany({
      where: over,
      select: { id: true, userId: true },
      orderBy: { id: 'asc' },
    });
    for (const { id, userId } of members) {
      const change: AccessChange = { userId, capacity: 'STAFF', active: false };
      const version = await this.txHost.withTransaction(async () => {
        // Asked again under the row's lock: let in anew meanwhile, it is another access by now.
        const { count } = await this.txHost.tx.membership.updateMany({
          where: { id, ...over },
          data: { status: 'DISABLED' },
        });
        return count === 0 ? undefined : this.relay.recordAccessChange(change);
      });
      if (version !== undefined) await this.relay.applyNow(practiceId, version, change);
    }
  }
}
