import { DomainException } from '../../common/errors/domain.exception.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { MAX_OPEN_INVITATIONS, mayBeSent } from './domain/invitation.rules.js';

/**
 * What invitations to the team and grants of support access share (M03): both are rows of
 * `staff_invitations`, one open per address, and both send e-mails to an address practice
 * management chose. Each function runs inside the practice transaction of its caller.
 */

/** One lock per practice database: what sends an invitation goes one after the other. */
const INVITATIONS_LOCK = 'staff-invitations';

/** The lock of the practice's invitations: creations and resends count their sends under it. */
export async function lockInvitations(txHost: PracticeTransactionHost): Promise<void> {
  await txHost.tx.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${INVITATIONS_LOCK}, 0))`;
}

/**
 * Under the lock: no open invitation for this address, of either kind, and room for one more. A
 * grant of support that ran out before anyone accepted it is over, because its end does not move:
 * it is closed at that end first, or it would keep its address for ever.
 */
export async function requireNoOpenInvitation(
  txHost: PracticeTransactionHost,
  clock: Clock,
  email: string,
): Promise<void> {
  const db = txHost.tx;
  await db.$executeRaw`
    UPDATE staff_invitations SET revoked_at = expires_at
    WHERE kind = 'SUPPORT' AND accepted_at IS NULL AND revoked_at IS NULL
      AND expires_at <= ${dbInstantOf(clock.now())}`;
  const open = await db.staffInvitation.findFirst({
    where: { email, acceptedAt: null, revokedAt: null },
    select: { id: true },
  });
  if (open !== null) throw new DomainException('ALREADY_INVITED');
  const count = await db.staffInvitation.count({ where: { acceptedAt: null, revokedAt: null } });
  if (count >= MAX_OPEN_INVITATIONS) throw new DomainException('INVITATION_LIMIT_REACHED');
}

/**
 * Under the lock: the e-mails of the last day to this address and from this practice leave room for
 * one more. A withdrawn invitation and a new one count as the same address, so they are no way
 * around the limit of sends (the security review of M03 part 2a).
 */
export async function requireSendsLeft(
  txHost: PracticeTransactionHost,
  clock: Clock,
  email: string,
): Promise<void> {
  const since = dbInstantOf(clock.now().subtract({ hours: 24 }));
  const [sent] = await txHost.tx.$queryRaw<{ address: bigint; practice: bigint }[]>`
    SELECT count(*) FILTER (WHERE i.email = ${email}) AS address, count(*) AS practice
    FROM notification_outbox o
    JOIN staff_invitations i ON i.id = o.staff_invitation_id
    WHERE o.template = 'STAFF_INVITATION' AND o.created_at >= ${since}`;
  if (!mayBeSent(Number(sent?.address ?? 0), Number(sent?.practice ?? 0))) {
    throw new DomainException('INVITATION_LIMIT_REACHED');
  }
}
