import type { OfferedLocales } from '@medibooker/i18n';
import { offeredLocalesOf } from './offered-locales';
import type { ServerEnv } from './server-env';

/** The public route that names the installation's practice, its colours and languages (M01). */
const INSTALLATION_PATH = '/api/v1/public/installation';
/** How long a page waits for them at most: then the last answer stands. */
const TIMEOUT_MS = 1000;
/** The last answer of this server, for while the API gives none. */
let lastOffered: OfferedLocales | undefined;

interface Languages {
  readonly supportedLocales: readonly string[];
  readonly defaultLocale: string;
}

function areLanguages(value: unknown): value is Languages {
  return (
    typeof value === 'object' &&
    value !== null &&
    'supportedLocales' in value &&
    Array.isArray(value.supportedLocales) &&
    'defaultLocale' in value &&
    typeof value.defaultLocale === 'string'
  );
}

/**
 * The languages of the installation's practice, which the proxy needs before a page renders (M01).
 * Asked for on every request, so that a change of the settings holds at once; the last answer stands
 * while the API gives none, or has answered one address too often (security review of M01).
 * undefined for an installation without a practice, and before the first answer: nobody is led away
 * from a language because of an outage.
 */
export async function offeredLanguages(
  { API_INTERNAL_URL, PRACTICE_SLUG }: Pick<ServerEnv, 'API_INTERNAL_URL' | 'PRACTICE_SLUG'>,
  /** The visitor's address as this server got it: the API throttles per visitor (see api.server). */
  forwardedFor: string | null,
): Promise<OfferedLocales | undefined> {
  if (PRACTICE_SLUG === undefined) return undefined;
  try {
    const response = await fetch(new URL(INSTALLATION_PATH, API_INTERNAL_URL), {
      cache: 'no-store',
      headers: forwardedFor === null ? {} : { 'X-Forwarded-For': forwardedFor },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404) lastOffered = undefined;
    const answer: unknown = response.ok ? await response.json() : undefined;
    if (areLanguages(answer)) lastOffered = offeredLocalesOf(answer);
  } catch {
    // No answer in time, or none that can be read.
  }
  return lastOffered;
}
