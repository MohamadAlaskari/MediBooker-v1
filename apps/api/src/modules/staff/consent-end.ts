import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Revocation } from '../../common/tenancy/revocation-journal.js';
import type { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';

/** A revocation written in the transaction, for the journal after the commit (ADR 0005 §8). */
export interface Revoked {
  readonly version: bigint;
  readonly taken: Revocation;
}

/**
 * Why a consent ends without the person (the security review of M03 part 2b): a consent is the
 * person's, so it ends when the account stops being that doctor (a deactivation, another doctor or
 * none, the operator's NONE), and when practice management changes the name it agreed to be listed
 * under. The person agrees again for the listing to come back.
 */
export type ConsentEnd = 'link' | 'name';

/** The audit actions of a consent that ended without the person, by reason; subject: the doctor. */
export const CONSENT_END_AUDIT: Readonly<Record<ConsentEnd, string>> = {
  link: 'staff.consent.end.link',
  name: 'staff.consent.end.name',
};

/**
 * Inside the caller's practice transaction, with the memberships locked first (the order every path
 * takes): ends the doctor's public-profile consent in force, if any, audited through `record` with
 * the reason, and journaled with the doctor's id, so that a restore from before closes every consent
 * of the doctor given before then. The yes to the page about the doctor ends with it: it is this
 * person's, and whoever is the doctor next reads the page first (M01 part 2). The doctor's row is
 * locked as a decision locks it, so neither runs past the other; `FOR NO KEY UPDATE` leaves its
 * foreign keys (slots, working hours) unblocked.
 */
export async function endConsentOf(
  {
    txHost,
    relay,
    clock,
  }: {
    readonly txHost: PracticeTransactionHost;
    readonly relay: Pick<IntegrationRelay, 'recordRevocation'>;
    readonly clock: Clock;
  },
  doctorId: string,
  reason: ConsentEnd,
  record: (action: string, doctorId: string) => Promise<void>,
): Promise<Revoked | undefined> {
  const db = txHost.tx;
  await db.$queryRaw`SELECT id FROM staff_members WHERE id = ${doctorId}::uuid FOR NO KEY UPDATE`;
  await db.staffMember.updateMany({ where: { id: doctorId }, data: { pageAgreedRevision: null } });
  const now = clock.now();
  const { count } = await db.staffConsent.updateMany({
    where: { staffMemberId: doctorId, type: 'PUBLIC_PROFILE', withdrawnAt: null },
    data: { withdrawnAt: dbInstantOf(now) },
  });
  if (count === 0) return undefined;
  await record(CONSENT_END_AUDIT[reason], doctorId);
  const taken: Revocation = {
    kind: 'CONSENT_WITHDRAWN',
    subjectId: doctorId,
    occurredAt: now.toString(),
  };
  return { version: await relay.recordRevocation(taken), taken };
}
