/**
 * The rules of the doctors' profiles and of the consent to list one on the practice's page (M03
 * part 2b, BR-24): practice management keeps the profiles, and only the person decides whether the
 * page lists theirs.
 */

/** A language a doctor speaks: an ISO 639 code, which the page names in its own language. */
export const LANGUAGE_CODE = /^[a-z]{2,3}$/;
/** More languages than a profile lists. */
export const MAX_LANGUAGES = 12;
/** The title before a name, for example "Dr." or "Prof. Dr.". */
export const DOCTOR_TITLE_MAX = 30;
export const DOCTOR_NAME_MAX = 60;
/** Per language, for example "General practice". */
export const SPECIALTY_MAX = 80;
/** More doctors than any practice has: what one account can create stays bounded. */
export const MAX_DOCTOR_PROFILES = 200;

/** A consent in force: the version of the text the person agreed to. */
export interface ActiveConsent {
  readonly id: string;
  readonly textVersion: string;
}

/** What a person's decision does to their consents (a history: rows are closed, never changed). */
export type ConsentStep =
  /** As it is already. */
  | { readonly kind: 'KEEP' }
  /** A new consent. */
  | { readonly kind: 'GIVE' }
  /** The consent to an older text is closed, and one to the current text given. */
  | { readonly kind: 'RENEW'; readonly closeId: string }
  /** The consent is withdrawn: the page leaves the profile out at once. */
  | { readonly kind: 'WITHDRAW'; readonly closeId: string };

export function consentStepOf(
  active: ActiveConsent | null,
  wanted: boolean,
  currentVersion: string,
): ConsentStep {
  if (!wanted) return active === null ? { kind: 'KEEP' } : { kind: 'WITHDRAW', closeId: active.id };
  if (active === null) return { kind: 'GIVE' };
  return active.textVersion === currentVersion
    ? { kind: 'KEEP' }
    : { kind: 'RENEW', closeId: active.id };
}

/** A title as it is stored: trimmed, and an empty one is none. */
export function titleOf(given: string | null): string | null {
  const title = given?.trim() ?? '';
  return title === '' ? null : title;
}

/** Title, first and last name, as the team reads a doctor's name. */
export function doctorNameOf({
  title,
  firstName,
  lastName,
}: {
  readonly title: string | null;
  readonly firstName: string;
  readonly lastName: string;
}): string {
  return [title, firstName, lastName].filter((part) => part !== null && part !== '').join(' ');
}
