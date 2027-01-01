import type { MembershipKind, MembershipStatus } from '../../../generated/practice/enums.js';

/** The rules of a temporary support access (M03 part 3b, ADR 0005 §9.4). Pure. */

/** The longest access the ADR allows, in hours; an installation can only allow less. */
export const MAX_SUPPORT_HOURS = 72;

/** What practice management writes about why, as it stands in the grant. */
export const MAX_REASON_LENGTH = 300;

/**
 * The grants the list shows, newest first. More than a practice can send in 72 hours (50 e-mails a
 * day), so every access that is still open or running is among them.
 */
export const MAX_LISTED_GRANTS = 200;

/** The audit actions of support access: constants, and the subject of each is the grant. */
export const SUPPORT_AUDIT = {
  grant: 'staff.support.grant',
  resend: 'staff.support.resend',
  withdraw: 'staff.support.withdraw',
  end: 'staff.support.end',
  accept: 'staff.support.accept',
} as const;

/** What the sealed reason is bound to: copied into another row, it does not open there. */
export function reasonContextOf(grantId: string): string {
  return `support-access:${grantId}:reason`;
}

/** When an access granted now ends, the time until it is accepted included. */
export function supportEndOf(grantedAt: Temporal.Instant, hours: number): Temporal.Instant {
  return grantedAt.add({ hours });
}

export const SUPPORT_GRANT_STATES = ['INVITED', 'ACTIVE', 'ENDED'] as const;
export type SupportGrantState = (typeof SUPPORT_GRANT_STATES)[number];

export interface SupportGrantDates {
  readonly expiresAt: Temporal.Instant;
  readonly acceptedAt: Temporal.Instant | null;
  readonly revokedAt: Temporal.Instant | null;
  readonly endedAt: Temporal.Instant | null;
}

/** When a grant was over: withdrawn or ended before its time, or at its own end; null until then. */
export function supportOverSince(
  { expiresAt, revokedAt, endedAt }: SupportGrantDates,
  now: Temporal.Instant,
): Temporal.Instant | null {
  const early = endedAt ?? revokedAt;
  if (early !== null) return early;
  return Temporal.Instant.compare(expiresAt, now) <= 0 ? expiresAt : null;
}

/** Where a grant stands: waiting for its acceptance, running, or over for whatever reason. */
export function grantStateOf(grant: SupportGrantDates, now: Temporal.Instant): SupportGrantState {
  if (supportOverSince(grant, now) !== null) return 'ENDED';
  return grant.acceptedAt === null ? 'INVITED' : 'ACTIVE';
}

/** The membership an account has in the practice, as a new invitation finds it. */
export interface Place {
  readonly kind: MembershipKind;
  readonly status: MembershipStatus;
  readonly expiresAt: Temporal.Instant | null;
}

/** An access of support that was ended or ran out: only its row is left, and it opens nothing. */
export function isSupportOver({ kind, status, expiresAt }: Place, now: Temporal.Instant): boolean {
  if (kind !== 'SUPPORT') return false;
  return status !== 'ACTIVE' || expiresAt === null || Temporal.Instant.compare(expiresAt, now) <= 0;
}

/** What an acceptance does with the account's place in the practice. */
export type Placement =
  /** No membership yet: it gets one. */
  | 'JOIN'
  /** An active member of the team accepts an invitation to the team: nothing changes. */
  | 'KEEP'
  /** What an access of support left behind becomes what this invitation says. */
  | 'REPLACE'
  /**
   * Practice management decides about this person in the team list: a deactivated member comes back
   * there, a running access of support is ended there, and a member never becomes support.
   */
  | 'REFUSE';

export function placementOf(
  invited: MembershipKind,
  place: Place | null,
  now: Temporal.Instant,
): Placement {
  if (place === null) return 'JOIN';
  if (place.kind === 'SUPPORT') return isSupportOver(place, now) ? 'REPLACE' : 'REFUSE';
  return invited === 'MEMBER' && place.status === 'ACTIVE' ? 'KEEP' : 'REFUSE';
}
