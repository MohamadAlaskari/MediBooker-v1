import 'server-only';
import {
  configureApiClient,
  getInstallation,
  getPublicDoctor,
  getPublicPractice,
  isApiError,
  type PublicDoctorDto,
  type PublicInstallationDto,
  type PublicPracticeDto,
} from '@medibooker/api-client';
import { headers } from 'next/headers';
import { cache } from 'react';
import { parseServerEnv, type ServerEnv } from './server-env';

let serverEnv: ServerEnv | undefined;

/** On first use, not at import: `next build` loads this module without the run-time environment. */
function environment(): ServerEnv {
  if (serverEnv === undefined) {
    serverEnv = parseServerEnv(process.env);
    configureApiClient({
      baseUrl: serverEnv.API_INTERNAL_URL,
      // The API trusts one proxy hop, so it throttles per visitor and not per web container.
      getHeaders: async (): Promise<Record<string, string>> => {
        const forwardedFor = (await headers()).get('x-forwarded-for');
        return forwardedFor === null ? {} : { 'X-Forwarded-For': forwardedFor };
      },
    });
  }
  return serverEnv;
}

export function publicSiteUrl(): string {
  return environment().PUBLIC_SITE_URL;
}

/** The practice this installation serves (ADR 0016); undefined where it serves several. */
export function installationPractice(): string | undefined {
  return environment().PRACTICE_SLUG;
}

/** Where a practice's page is: the installation's own at the root of its domain. */
export function practicePath(locale: string, slug: string): string {
  return slug === installationPractice() ? `/${locale}` : `/${locale}/${slug}`;
}

/** The last answer in each language, only for the frame of a page while the API gives none. */
const lastInstallation = new Map<string, PublicInstallationDto>();

/**
 * The installation's practice as the API names it, also while its practice page is not public: its
 * name, colours and languages (M01). One call per request, never cached across them: a change of
 * the settings holds at once. undefined where the installation has no practice of its own.
 */
export const loadInstallation = cache(
  async (locale: string): Promise<PublicInstallationDto | undefined> => {
    if (installationPractice() === undefined) return undefined;
    const installation = await getInstallation(
      { 'Accept-Language': locale },
      { cache: 'no-store' },
    );
    lastInstallation.set(locale, installation);
    return installation;
  },
);

/**
 * The same for the frame of a page, which no outage may fail (ADR 0016): the last answer stands
 * while the API gives none, or has answered one address too often (security review of M01).
 * undefined where the installation has no practice, and before the first answer.
 */
export async function installationForFrame(
  locale: string,
): Promise<PublicInstallationDto | undefined> {
  try {
    return await loadInstallation(locale);
  } catch (error) {
    if (isApiError(error, 'NOT_FOUND')) lastInstallation.delete(locale);
    return lastInstallation.get(locale);
  }
}

/**
 * Whether the installation's practice page is public: only then do patients book online (M01). An
 * outage says nothing against it, and neither does an installation of several practices.
 */
export async function isPracticePublic(locale: string): Promise<boolean> {
  return (await installationForFrame(locale))?.published ?? true;
}

/** A practice slug as the API accepts it: anything else never reaches the API's path. */
const PRACTICE_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** The same for the id of a doctor, a UUID in the form the API gives it. */
const DOCTOR_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type Nothing =
  | { readonly kind: 'missing' }
  | { readonly kind: 'unavailable'; readonly requestId: string | undefined };

export type PublicPracticeResult =
  { readonly kind: 'found'; readonly practice: PublicPracticeDto } | Nothing;

export type PublicDoctorResult =
  { readonly kind: 'found'; readonly doctor: PublicDoctorDto } | Nothing;

/** Why a public page has nothing to show: it is not there, or the API gives no answer now. */
function nothingFrom(error: unknown): Nothing {
  if (isApiError(error, 'NOT_FOUND')) return { kind: 'missing' };
  if (isApiError(error)) return { kind: 'unavailable', requestId: error.requestId };
  throw error;
}

/**
 * One practice for one request, public endpoints only (03 §7); metadata and page share the call.
 * Never cached across requests (decision D2): a withdrawn consent must disappear at once (BR-24).
 */
export const loadPublicPractice = cache(
  async (slug: string, locale: string): Promise<PublicPracticeResult> => {
    if (!PRACTICE_SLUG.test(slug)) return { kind: 'missing' };
    environment();
    try {
      const practice = await getPublicPractice(
        slug,
        { 'Accept-Language': locale },
        { cache: 'no-store' },
      );
      return { kind: 'found', practice };
    } catch (error) {
      return nothingFrom(error);
    }
  },
);

/** The page about a doctor, under the same rules: there while the doctor agrees to it (BR-24). */
export const loadPublicDoctor = cache(
  async (slug: string, doctorId: string, locale: string): Promise<PublicDoctorResult> => {
    if (!PRACTICE_SLUG.test(slug) || !DOCTOR_ID.test(doctorId)) return { kind: 'missing' };
    environment();
    try {
      const doctor = await getPublicDoctor(
        slug,
        doctorId,
        { 'Accept-Language': locale },
        { cache: 'no-store' },
      );
      return { kind: 'found', doctor };
    } catch (error) {
      return nothingFrom(error);
    }
  },
);
