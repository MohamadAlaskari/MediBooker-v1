import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { PlatformTransactionHost } from '../../common/database/platform-transactional.js';
import { auditActorOf, PlatformAudit } from '../../common/security/platform-audit.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { storedTexts } from '../practice-setup/domain/practice-setup.rules.js';

/** The platform's audit actions of a practice's entry in the registry. */
export const LISTING_AUDIT = {
  rename: 'practice.rename',
  publish: 'practice.publish',
  unpublish: 'practice.unpublish',
} as const;

export interface ListingState {
  readonly name: Readonly<Record<string, string>>;
  readonly published: boolean;
  /** The current one. */
  readonly slug: string;
}

/**
 * What a practice's management changes of its entry in the registry (M01): the name, which e-mails
 * and the page show, and whether the page is public. The platform database only, with the app role's
 * grant on these two columns; each change with a row in the platform's audit log.
 */
@Injectable()
export class PracticeListingSettings {
  constructor(
    private readonly platform: PlatformPrismaService,
    @InjectTransactionHost('platform') private readonly platformTx: PlatformTransactionHost,
    private readonly audit: PlatformAudit,
    private readonly clock: Clock,
  ) {}

  async read(practiceId: string): Promise<ListingState> {
    const row = await this.platform.practice.findUniqueOrThrow({
      where: { id: practiceId },
      select: {
        name: true,
        publishedAt: true,
        slugs: { where: { retiredAt: null }, select: { slug: true }, take: 1 },
      },
    });
    return {
      name: storedTexts(row.name),
      published: row.publishedAt !== null,
      slug: row.slugs[0]?.slug ?? '',
    };
  }

  async rename(
    userId: string,
    practiceId: string,
    name: Readonly<Record<string, string>>,
  ): Promise<void> {
    await this.platformTx.withTransaction(async () => {
      await this.platformTx.tx.practice.updateMany({ where: { id: practiceId }, data: { name } });
      await this.audit.record({
        actor: auditActorOf(userId),
        action: LISTING_AUDIT.rename,
        outcome: 'SUCCEEDED',
        practiceId,
      });
    });
  }

  /** Whether it changed: a second publish keeps the first one's time and writes no row. */
  async setPublished(userId: string, practiceId: string, published: boolean): Promise<boolean> {
    return this.platformTx.withTransaction(async () => {
      const { count } = await this.platformTx.tx.practice.updateMany({
        where: { id: practiceId, publishedAt: published ? null : { not: null } },
        data: { publishedAt: published ? dbInstantOf(this.clock.now()) : null },
      });
      if (count === 0) return false;
      await this.audit.record({
        actor: auditActorOf(userId),
        action: published ? LISTING_AUDIT.publish : LISTING_AUDIT.unpublish,
        outcome: 'SUCCEEDED',
        practiceId,
      });
      return true;
    });
  }
}
