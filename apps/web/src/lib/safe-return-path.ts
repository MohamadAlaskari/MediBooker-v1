import { isLocale } from '@medibooker/i18n';

const MAX_LENGTH = 512;
const PATH = /^\/([a-zA-Z-]+)((?:\/[a-z0-9-]+)*)\/?$/;
/**
 * The one way back that keeps a fragment (M03 part 2): the page of an invitation to the team, with
 * its practice and token, so that signing in or signing up returns to the invitation. Exactly that
 * page and those two values, in the characters they have: a UUID and a base64url token; and, for a
 * support access (M03 part 3b), the one word that says so.
 */
const INVITATION =
  /^\/([a-zA-Z-]+)\/staff-invitation#practice=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}&token=[A-Za-z0-9_-]{1,128}(?:&kind=support)?$/;

/**
 * A path a page may send a visitor to after signing in, or undefined (03 §7): a page of this site
 * and nothing else, so `//evil.example`, `/\evil.example`, an encoded slash, a URL scheme and a
 * query never get through, nor a fragment but the invitation's. It proves the same site, not the
 * same practice: what follows sign-in checks everything again.
 */
export function safeReturnPath(next: string | null | undefined): string | undefined {
  if (next === null || next === undefined || next.length > MAX_LENGTH) return undefined;
  const locale = PATH.exec(next)?.[1] ?? INVITATION.exec(next)?.[1];
  return locale !== undefined && isLocale(locale) ? next : undefined;
}

/**
 * Whether a safe way back leads to an invitation to the team: a sign-up for it skips the patient's
 * details, and the invitation's page confirms the address (M03 part 2).
 */
export function isInvitationPath(path: string | undefined): path is string {
  return path !== undefined && INVITATION.test(path);
}

/** The same page in another language: a safe path starts with its locale. */
export function inLocale(path: string, locale: string): string {
  return path.replace(/^\/[^/]+/, `/${locale}`);
}
