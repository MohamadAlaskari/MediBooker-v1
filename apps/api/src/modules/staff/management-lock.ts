import { ForbiddenException } from '@nestjs/common';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';

/**
 * Inside a practice transaction: the caller's own membership, locked, still active and still with
 * practice management (the security review of M03 part 1). The route checked it when the request
 * began; another manager may have taken it away since, and then what management decides is no longer
 * the caller's to decide. A lock other changes of the team take as well, so they come one after the
 * other.
 */
export async function requireStillManaging(
  txHost: PracticeTransactionHost,
  membershipId: string,
): Promise<void> {
  const rows = await txHost.tx.$queryRaw<{ manages_practice: boolean; active: boolean }[]>`
    SELECT manages_practice, status = 'ACTIVE' AS active FROM memberships
    WHERE id = ${membershipId}::uuid FOR SHARE`;
  const row = rows[0];
  if (row?.manages_practice !== true || !row.active) throw new ForbiddenException();
}
