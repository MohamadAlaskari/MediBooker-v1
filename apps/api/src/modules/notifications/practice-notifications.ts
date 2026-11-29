import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';

/**
 * The only way to queue an e-mail of a practice (ADR 0005 §1.2): inside the practice transaction of
 * its reason, never after the commit, so a committed change always has its e-mail and a failed one
 * has none. The PracticeOutbox sends it.
 */
@Injectable()
export class PracticeNotifications {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly clock: Clock,
  ) {}

  /** E09 for one version of an invitation's token: one e-mail per version. */
  async enqueueStaffInvitation(staffInvitationId: string, tokenVersion: number): Promise<void> {
    await this.txHost.tx.notificationOutbox.create({
      data: {
        template: 'STAFF_INVITATION',
        staffInvitationId,
        tokenVersion,
        dedupeKey: `staff-invitation:${staffInvitationId}:${String(tokenVersion)}`,
        nextAttemptAt: dbInstantOf(this.clock.now()),
        // The API's clock, not the database's: the daily limit of sends counts by it.
        createdAt: dbInstantOf(this.clock.now()),
      },
    });
  }
}
