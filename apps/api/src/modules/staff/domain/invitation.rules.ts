/** The rules of an invitation to a practice's team (E09, M03 part 2). Pure. */

/** How long a link works after it was sent: the seven days of the notification catalogue. */
export const INVITATION_DAYS = 7;

/** Open invitations a practice may have at once: each is an e-mail to an address it chooses. */
export const MAX_OPEN_INVITATIONS = 50;

/** How often one invitation may be sent, the first time included. */
export const MAX_SENDS = 5;

/**
 * E09 to one address in a day, over every invitation of it: a withdrawn one and a new one count
 * together (the security review of M03 part 2a).
 */
export const MAX_DAILY_SENDS_TO_ADDRESS = 5;

/** E09 of a practice in a day: its mailbox also sends the resets and the security e-mails. */
export const MAX_DAILY_SENDS_OF_PRACTICE = 50;

export type InvitationState = 'OPEN' | 'EXPIRED' | 'ACCEPTED' | 'REVOKED';

export interface InvitationDates {
  readonly expiresAt: Temporal.Instant;
  readonly acceptedAt: Temporal.Instant | null;
  readonly revokedAt: Temporal.Instant | null;
}

/** What became of an invitation: accepted and withdrawn are final, an open one can run out. */
export function stateOf(invitation: InvitationDates, now: Temporal.Instant): InvitationState {
  if (invitation.acceptedAt !== null) return 'ACCEPTED';
  if (invitation.revokedAt !== null) return 'REVOKED';
  return Temporal.Instant.compare(invitation.expiresAt, now) > 0 ? 'OPEN' : 'EXPIRED';
}

/** When a link sent at this moment stops working. */
export function expiryOf(sentAt: Temporal.Instant): Temporal.Instant {
  return sentAt.add({ hours: INVITATION_DAYS * 24 });
}

/**
 * An address as invitations keep and compare it: without spaces around it, in lower case. Only
 * ASCII gets this far (the pattern of new accounts), whose lower case is the database's too.
 */
export function invitationEmailOf(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Whether an invitation may be sent once more: each send is an e-mail to the address. */
export function canSendAgain(sendCount: number): boolean {
  return sendCount < MAX_SENDS;
}

/** Whether one more E09 fits the last day's sends to its address and of its practice. */
export function mayBeSent(sentToAddress: number, sentByPractice: number): boolean {
  return sentToAddress < MAX_DAILY_SENDS_TO_ADDRESS && sentByPractice < MAX_DAILY_SENDS_OF_PRACTICE;
}
