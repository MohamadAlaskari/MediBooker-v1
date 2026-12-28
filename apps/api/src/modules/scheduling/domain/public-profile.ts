/**
 * BR-24, as filters on staff members. Whom the API may name to the outside: not hidden by management,
 * and with the person's own consent, which takes effect at once when it is withdrawn.
 */
export const PUBLIC_PROFILE = {
  hiddenAt: null,
  consents: { some: { type: 'PUBLIC_PROFILE', withdrawnAt: null } },
} as const;

export const PUBLIC_PROVIDER = { ...PUBLIC_PROFILE, isProvider: true } as const;

/** The sections of the practice's page that decide what patients may ask for online. */
export const SHOWN_ON_PAGE = { showServices: true, showTeam: true } as const;

/**
 * BR-22, M01: patients see times and book only what the page shows: nothing while its services are
 * hidden, and no doctor by name while its team is.
 */
export function isOfferedOnPage(
  page: { readonly showServices: boolean; readonly showTeam: boolean },
  providerId: string | undefined,
): boolean {
  return page.showServices && (providerId === undefined || page.showTeam);
}
