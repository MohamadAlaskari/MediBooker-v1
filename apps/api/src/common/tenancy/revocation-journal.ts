import { Injectable } from '@nestjs/common';
import type { RevocationKind } from '../../generated/platform/enums.js';
import { PlatformPrismaService } from '../database/platform-prisma.service.js';
import { Clock } from '../time/clock.js';
import { dbInstantOf } from '../time/convert.js';

/**
 * Something a practice took back (ADR 0005 §8): a membership removed, a consent withdrawn, a profile
 * hidden, a doctor's photo. Ids only, and no practice: its source names it, as for a change of access.
 */
export interface Revocation {
  readonly kind: RevocationKind;
  /** The row in the practice's database: the membership, or the doctor the rest is about. */
  readonly subjectId: string;
  /** When the practice took it back, as an ISO instant. */
  readonly occurredAt: string;
}

/**
 * The revocation journal in the platform database (ADR 0005 §1.1, §8): what a restore of a practice's
 * database from before an entry has to take back again. Written from the practice's integration
 * outbox, at least once: the outbox event is the key, so a second write of it changes nothing.
 */
@Injectable()
export class RevocationJournal {
  constructor(
    private readonly platform: PlatformPrismaService,
    private readonly clock: Clock,
  ) {}

  async record(
    practiceId: string,
    version: bigint,
    { kind, subjectId, occurredAt }: Revocation,
  ): Promise<void> {
    const at = dbInstantOf(this.clock.now());
    await this.platform.$executeRaw`
      INSERT INTO revocation_journal
        (practice_id, source_version, kind, subject_id, occurred_at, recorded_at)
      VALUES (${practiceId}::uuid, ${version}, ${kind}::revocation_kind, ${subjectId}::uuid,
        ${occurredAt}::timestamptz, ${at})
      ON CONFLICT (practice_id, source_version) DO NOTHING`;
  }
}
