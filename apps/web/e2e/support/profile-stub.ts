/**
 * The doctors' profiles and one's own consent to the listing (M03 part 2b, BR-24) as the API answers
 * them, in memory per signed-in account, so that tests in parallel do not meet. The rules a screen
 * shows are the API's: practice management keeps the profiles and hides one, only the doctor's own
 * account decides on its listing (`doctor-profiles.int-spec.ts` proves them on real databases).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  DoctorProfileDto,
  DoctorProfileInputDto,
  DoctorProfilePatchDto,
  PublicProfileDecisionDto,
} from '@medibooker/api-client';
import { PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { bodyOf, problem, respond, type FieldProblem } from './answers.ts';
import { PROVIDER_ID, type DeskAccess } from './desk-stub.ts';

const DOCTORS = /^\/api\/v1\/practices\/[^/]+\/staff\/doctors(?:\/([^/]+))?$/;
const MINE = /^\/api\/v1\/practices\/[^/]+\/me\/public-profile$/;
const LANGUAGE = /^[a-z]{2,3}$/;
const LOCALES = ['ar', 'en'];
/** The membership of the stub team whose account is Dr. Lina (team-stub.ts). */
const LINA_MEMBERSHIP = '80000000-0000-4000-8000-000000000002';

type Member = Exclude<DeskAccess, { readonly refusal: unknown }>;

interface Profile {
  readonly id: string;
  title: string | null;
  firstName: string;
  lastName: string;
  specialty: Record<string, string>;
  languages: string[];
  hidden: boolean;
  consent: { readonly textVersion: string; readonly givenAt: string } | null;
  readonly membershipId: string | null;
}

const practices = new Map<string, Profile[]>();
let created = 0;

function profilesOf(who: Member): Profile[] {
  const known = practices.get(who.email);
  if (known !== undefined) return known;
  const given = { textVersion: PUBLIC_PROFILE_CONSENT_VERSION, givenAt: '2026-11-20T08:00:00Z' };
  const profiles: Profile[] = [
    {
      id: PROVIDER_ID,
      title: 'Dr.',
      firstName: 'Lina',
      lastName: 'Example',
      specialty: { ar: 'طب عام', en: 'General practice' },
      languages: ['ar', 'en'],
      hidden: false,
      // A doctor who signs in as Dr. Lina has not agreed yet; to everyone else she has.
      consent: who.providerId === PROVIDER_ID ? null : given,
      membershipId: LINA_MEMBERSHIP,
    },
    {
      id: '70000000-0000-4000-8000-000000000002',
      title: 'Dr.',
      firstName: 'Omar',
      lastName: 'Example',
      specialty: {},
      languages: ['ar'],
      hidden: false,
      consent: null,
      membershipId: null,
    },
  ];
  practices.set(who.email, profiles);
  return profiles;
}

function dtoOf({ consent, ...profile }: Profile): DoctorProfileDto {
  return { ...profile, consent: consent !== null };
}

/** The field errors of the API's DTO and textsOf, for what the form sends. */
function problemsOf(input: DoctorProfilePatchDto, isNew: boolean): FieldProblem[] {
  const errors: FieldProblem[] = [];
  for (const name of ['firstName', 'lastName'] as const) {
    const value = input[name];
    if ((isNew || value !== undefined) && (value ?? '').trim() === '') {
      errors.push({ field: name, code: 'INVALID_FORMAT' });
    }
  }
  for (const [code, text] of Object.entries(input.specialty ?? {})) {
    if (!LOCALES.includes(code)) errors.push({ field: `specialty.${code}`, code: 'UNKNOWN_FIELD' });
    else if (typeof text === 'string' && text.trim().length > 80) {
      errors.push({ field: `specialty.${code}`, code: 'TOO_LONG' });
    }
  }
  if ((input.languages ?? []).some((code) => !LANGUAGE.test(code))) {
    errors.push({ field: 'languages', code: 'INVALID_FORMAT' });
  }
  return errors;
}

/** A title as stored: trimmed, and an empty one is none. */
function titleOf(title: string | null | undefined): string | null {
  const trimmed = title?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function specialtyOf(input: Readonly<Record<string, unknown>>): Record<string, string> {
  const texts: [string, string][] = Object.entries(input)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([code, text]) => [code, text.trim()]);
  return Object.fromEntries(texts.filter(([, text]) => text !== ''));
}

async function changeProfiles(
  profiles: Profile[],
  doctorId: string | undefined,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (doctorId === undefined) {
    const input = await bodyOf<DoctorProfileInputDto>(request);
    const errors = problemsOf(input, true);
    if (errors.length > 0) {
      problem(response, 'VALIDATION_FAILED', { errors });
      return;
    }
    created += 1;
    const profile: Profile = {
      id: `70000000-0000-4000-8000-${String(100 + created).padStart(12, '0')}`,
      title: titleOf(input.title),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      specialty: specialtyOf(input.specialty ?? {}),
      languages: [...(input.languages ?? [])],
      hidden: false,
      consent: null,
      membershipId: null,
    };
    profiles.push(profile);
    respond(response, 201, dtoOf(profile));
    return;
  }
  const profile = profiles.find(({ id }) => id === doctorId);
  if (profile === undefined) {
    problem(response, 'NOT_FOUND');
    return;
  }
  const input = await bodyOf<DoctorProfilePatchDto>(request);
  const errors = problemsOf(input, false);
  if (errors.length > 0) {
    problem(response, 'VALIDATION_FAILED', { errors });
    return;
  }
  if (input.title !== undefined) profile.title = titleOf(input.title);
  if (input.firstName !== undefined) profile.firstName = input.firstName.trim();
  if (input.lastName !== undefined) profile.lastName = input.lastName.trim();
  if (input.specialty !== undefined) profile.specialty = specialtyOf(input.specialty);
  if (input.languages !== undefined) profile.languages = [...input.languages];
  if (input.hidden !== undefined) profile.hidden = input.hidden;
  respond(response, 200, dtoOf(profile));
}

function mineOf(profile: Profile): object {
  return {
    doctorId: profile.id,
    title: profile.title,
    firstName: profile.firstName,
    lastName: profile.lastName,
    specialty: profile.specialty,
    languages: profile.languages,
    consent: profile.consent,
    hidden: profile.hidden,
    teamShown: true,
    textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
  };
}

async function decide(
  profile: Profile,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const input = await bodyOf<PublicProfileDecisionDto>(request);
  // The profile the person saw: another doctor since then is no decision about this one.
  if (input.doctorId !== profile.id) {
    problem(response, 'CONFLICT');
    return;
  }
  if (input.consent && input.textVersion !== PUBLIC_PROFILE_CONSENT_VERSION) {
    problem(response, 'VALIDATION_FAILED', {
      errors: [{ field: 'textVersion', code: 'INVALID_VALUE' }],
    });
    return;
  }
  if (!input.consent) profile.consent = null;
  else if (profile.consent?.textVersion !== PUBLIC_PROFILE_CONSENT_VERSION) {
    profile.consent = {
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      givenAt: new Date().toISOString(),
    };
  }
  respond(response, 200, mineOf(profile));
}

/** Takes the requests about the doctors' profiles and one's own, and answers whether it did. */
export function handleProfiles(
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
  access: () => DeskAccess,
): boolean {
  const doctors = DOCTORS.exec(pathname);
  const mine = MINE.test(pathname);
  if (doctors === null && !mine) return false;
  const who = access();
  if ('refusal' in who) {
    problem(response, who.refusal);
    return true;
  }
  const profiles = profilesOf(who);
  if (mine) {
    const own = profiles.find(({ id }) => id === who.providerId);
    if (own === undefined) problem(response, 'NOT_FOUND');
    else if (request.method === 'GET') respond(response, 200, mineOf(own));
    else if (request.method === 'PATCH') void decide(own, request, response);
    else problem(response, 'NOT_FOUND');
    return true;
  }
  if (!who.managesPractice) {
    problem(response, 'FORBIDDEN');
    return true;
  }
  const doctorId = doctors?.[1];
  if (doctorId === undefined && request.method === 'GET') {
    respond(response, 200, { doctors: profiles.map(dtoOf), locales: LOCALES });
  } else if (
    (doctorId === undefined && request.method === 'POST') ||
    (doctorId !== undefined && request.method === 'PATCH')
  ) {
    void changeProfiles(profiles, doctorId, request, response);
  } else problem(response, 'NOT_FOUND');
  return true;
}
