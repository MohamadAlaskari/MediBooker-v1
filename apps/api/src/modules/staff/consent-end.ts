import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Revocation } from '../../common/tenancy/revocation-journal.js';
import type { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { LIVE_PICTURE } from '../pictures/domain/picture.rules.js';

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
 * Why a doctor's photo leaves the practice's page (M01 part 3, BR-24), with the audit action of each
 * reason; subject: the doctor.
 */
export const PHOTO_END_AUDIT = {
  /** The account stopped being this doctor. */
  link: 'staff.photo.end.link',
  /** Another photo took its place, and needs a yes of its own. */
  replace: 'staff.photo.end.replace',
  /** Practice management took it away, or the doctor before agreeing to it. */
  remove: 'staff.photo.remove',
  /** The doctor took back the yes to it. */
  withdraw: 'staff.photo.withdraw',
} as const;
export type PhotoEnd = keyof typeof PHOTO_END_AUDIT;

/** What ending a consent takes from its caller: the transaction, the outbox and the time. */
export interface ConsentContext {
  readonly txHost: PracticeTransactionHost;
  readonly relay: Pick<IntegrationRelay, 'recordRevocation'>;
  readonly clock: Clock;
}

type RecordAudit = (action: string, doctorId: string) => Promise<void>;

/** A photo that ended: which files to delete after the commit, and what the journal gets. */
export interface EndedPhoto {
  readonly picture: { readonly id: string; readonly widths: readonly number[] };
  readonly revoked: readonly Revoked[];
}

/**
 * Inside the caller's practice transaction, with the doctor's row locked: takes the doctor's photo
 * off the page and ends the consent to it, audited with the reason. Nothing of it is shown from the
 * commit on; its files are deleted after it, by the caller or by the hourly sweep. Only a photo the
 * doctor had agreed to was public, so only that one is journaled (ADR 0005 §8).
 */
export async function endPhotoOf(
  { txHost, relay, clock }: ConsentContext,
  doctorId: string,
  reason: PhotoEnd,
  record: RecordAudit,
): Promise<EndedPhoto | undefined> {
  const db = txHost.tx;
  const picture = await db.picture.findFirst({
    where: { kind: 'DOCTOR_PHOTO', staffMemberId: doctorId, ...LIVE_PICTURE },
    select: { id: true, widths: true },
  });
  if (picture === null) return undefined;
  const now = clock.now();
  await db.picture.update({
    where: { id: picture.id },
    data: { removedAt: dbInstantOf(now) },
    select: { id: true },
  });
  const { count } = await db.staffConsent.updateMany({
    where: { staffMemberId: doctorId, type: 'PHOTO', withdrawnAt: null },
    data: { withdrawnAt: dbInstantOf(now) },
  });
  await record(PHOTO_END_AUDIT[reason], doctorId);
  if (count === 0) return { picture, revoked: [] };
  const taken: Revocation = {
    kind: 'PHOTO_WITHDRAWN',
    subjectId: doctorId,
    occurredAt: now.toString(),
  };
  return { picture, revoked: [{ version: await relay.recordRevocation(taken), taken }] };
}

/**
 * Inside the caller's practice transaction, with the memberships locked first (the order every path
 * takes): ends the doctor's public-profile consent in force, if any, audited through `record` with
 * the reason, and journaled with the doctor's id, so that a restore from before closes every consent
 * of the doctor given before then. The yes to the page about the doctor ends with it: it is this
 * person's, and whoever is the doctor next reads the page first (M01 part 2). So does the photo when
 * the account stops being the doctor, also one nobody agreed to yet (M01 part 3); a new name leaves
 * it, because it is of the same person, and no page shows it before the person agrees to be listed
 * again. The doctor's row is locked as a decision locks it, so neither runs past the other;
 * `FOR NO KEY UPDATE` leaves its foreign keys (slots, working hours) unblocked. Answers what the
 * journal gets after the commit.
 */
export async function endConsentOf(
  context: ConsentContext,
  doctorId: string,
  reason: ConsentEnd,
  record: RecordAudit,
): Promise<readonly Revoked[]> {
  const { txHost, relay, clock } = context;
  const db = txHost.tx;
  await db.$queryRaw`SELECT id FROM staff_members WHERE id = ${doctorId}::uuid FOR NO KEY UPDATE`;
  const photo = reason === 'link' ? await endPhotoOf(context, doctorId, 'link', record) : undefined;
  const revoked = photo?.revoked ?? [];
  await db.staffMember.updateMany({ where: { id: doctorId }, data: { pageAgreedRevision: null } });
  const now = clock.now();
  const { count } = await db.staffConsent.updateMany({
    where: { staffMemberId: doctorId, type: 'PUBLIC_PROFILE', withdrawnAt: null },
    data: { withdrawnAt: dbInstantOf(now) },
  });
  if (count === 0) return revoked;
  await record(CONSENT_END_AUDIT[reason], doctorId);
  const taken: Revocation = {
    kind: 'CONSENT_WITHDRAWN',
    subjectId: doctorId,
    occurredAt: now.toString(),
  };
  return [...revoked, { version: await relay.recordRevocation(taken), taken }];
}
