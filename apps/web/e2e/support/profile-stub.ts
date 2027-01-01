/**
 * The doctors' profiles and one's own consent to the listing (M03 part 2b, BR-24) as the API answers
 * them, in memory per signed-in account, so that tests in parallel do not meet. The rules a screen
 * shows are the API's: practice management keeps the profiles and hides one, only the doctor's own
 * account decides on its listing (`doctor-profiles.int-spec.ts` proves them on real databases).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  DoctorPageDto,
  DoctorPageInputDto,
  DoctorPhotoDto,
  DoctorProfileDto,
  DoctorProfileInputDto,
  DoctorProfilePatchDto,
  MyPublicProfileDto,
  PhotoAgreementDto,
  PublicProfileDecisionDto,
} from '@medibooker/api-client';
import { DOCTOR_PHOTO_CONSENT_VERSION, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { bodyOf, problem, respond, type FieldProblem } from './answers.ts';
import { can, PROVIDER_ID, type DeskAccess } from './desk-stub.ts';
import { dropPicture, hasStorage, takePicture } from './picture-stub.ts';
import { DOCTOR_PICTURE } from './pictures.ts';
import { textsOf } from './setup-stub.ts';

const DOCTORS = /^\/api\/v1\/practices\/[^/]+\/staff\/doctors(?:\/([^/]+)(\/page|\/photo)?)?$/;
const MINE = /^\/api\/v1\/practices\/[^/]+\/me\/public-profile(\/page|\/photo)?$/;
const LANGUAGE = /^[a-z]{2,3}$/;
const LOCALES = ['ar', 'en'];
const DEFAULT_LOCALE = 'ar';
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
  page: Page;
  photo: DoctorPhotoDto;
}

/** The page about a doctor, and the revision the doctor agreed to. */
interface Page extends Omit<DoctorPageDto, 'state'> {
  agreedRevision: number | null;
}

const NO_PAGE: Page = { about: {}, focusAreas: [], career: [], revision: 0, agreedRevision: null };
const NO_PHOTO: DoctorPhotoDto = { picture: null, state: 'NONE' };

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
      page: {
        about: { ar: 'أستمع أولًا، ثم أشرح كل خطوة.', en: 'I listen first, and then explain.' },
        focusAreas: [{ ar: 'متابعة السكري', en: 'Diabetes care' }],
        career: [{ period: '2009 – 2015', title: { ar: 'دراسة الطب', en: 'Medical degree' } }],
        revision: 1,
        agreedRevision: who.providerId === PROVIDER_ID ? null : 1,
      },
      photo: NO_PHOTO,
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
      page: NO_PAGE,
      photo: NO_PHOTO,
    },
  ];
  practices.set(who.email, profiles);
  return profiles;
}

function pageDtoOf({ agreedRevision, ...page }: Page): DoctorPageDto {
  const isEmpty =
    Object.keys(page.about).length === 0 &&
    page.focusAreas.length === 0 &&
    page.career.length === 0;
  const state = agreedRevision === page.revision ? 'AGREED' : 'WAITING';
  return { ...page, state: isEmpty ? 'NONE' : state };
}

function dtoOf({ consent, page, ...profile }: Profile): DoctorProfileDto {
  return { ...profile, consent: consent !== null, page: pageDtoOf(page).state };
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

function nameOf({ title, firstName, lastName }: Profile): string {
  return JSON.stringify([title, firstName, lastName]);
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
      specialty: textsOf(input.specialty ?? {}),
      languages: [...(input.languages ?? [])],
      hidden: false,
      consent: null,
      membershipId: null,
      page: NO_PAGE,
      photo: NO_PHOTO,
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
  const before = nameOf(profile);
  if (input.title !== undefined) profile.title = titleOf(input.title);
  if (input.firstName !== undefined) profile.firstName = input.firstName.trim();
  if (input.lastName !== undefined) profile.lastName = input.lastName.trim();
  // The doctor agreed under the name before: nothing of it counts under another.
  if (nameOf(profile) !== before) {
    profile.consent = null;
    profile.page = { ...profile.page, revision: profile.page.revision + 1, agreedRevision: null };
  }
  if (input.specialty !== undefined) profile.specialty = textsOf(input.specialty);
  if (input.languages !== undefined) profile.languages = [...input.languages];
  if (input.hidden !== undefined) profile.hidden = input.hidden;
  respond(response, 200, dtoOf(profile));
}

/**
 * The whole page anew (BR-24): what others write waits for the doctor, and what the doctor writes is
 * agreed at once, unless words of somebody else still wait on the same page.
 */
async function replacePage(
  profile: Profile,
  byDoctor: boolean,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const input = await bodyOf<DoctorPageInputDto>(request);
  if (input.revision !== profile.page.revision) {
    problem(response, 'CONFLICT');
    return;
  }
  const page: Page = {
    about: textsOf(input.about),
    focusAreas: input.focusAreas.map(textsOf),
    career: input.career.map(({ period, title }) => ({
      period: period ?? null,
      title: textsOf(title),
    })),
    revision: input.revision + 1,
    agreedRevision: null,
  };
  if (
    byDoctor &&
    profile.consent !== null &&
    pageDtoOf(profile.page).state !== 'WAITING' &&
    pageDtoOf(page).state !== 'NONE'
  ) {
    page.agreedRevision = page.revision;
  }
  const missing = [
    ...page.focusAreas.map((area, index) => ({
      text: area,
      field: `focusAreas[${String(index)}]`,
    })),
    ...page.career.map(({ title }, index) => ({
      text: title,
      field: `career[${String(index)}].title`,
    })),
  ].filter(({ text }) => text[DEFAULT_LOCALE] === undefined);
  if (missing.length > 0) {
    problem(response, 'VALIDATION_FAILED', {
      errors: missing.map(({ field }) => ({
        field: `${field}.${DEFAULT_LOCALE}`,
        code: 'REQUIRED' as const,
      })),
    });
    return;
  }
  profile.page = page;
  respond(response, 200, pageDtoOf(page));
}

/**
 * The photo of a doctor (BR-24): whoever adds one, it waits for the doctor's own yes to exactly that
 * one, and taking the yes back takes the photo along.
 */
async function changePhoto(
  profile: Profile,
  byDoctor: boolean,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const before = profile.photo.picture;
  if (request.method === 'DELETE') {
    profile.photo = NO_PHOTO;
    dropPicture(before);
  } else if (request.method === 'PUT') {
    if (profile.membershipId === null) {
      problem(response, 'DOCTOR_WITHOUT_ACCOUNT');
      return;
    }
    const picture = await takePicture(request, response, DOCTOR_PICTURE);
    if (picture === undefined) return;
    profile.photo = { picture, state: 'WAITING' };
    dropPicture(before);
  } else if (request.method === 'PATCH' && byDoctor) {
    // The photo the person saw. The contract itself only knows the text that applies now.
    const { pictureId } = await bodyOf<PhotoAgreementDto>(request);
    if (pictureId !== before?.id) {
      problem(response, 'CONFLICT');
      return;
    }
    profile.photo = { ...profile.photo, state: 'AGREED' };
  } else {
    problem(response, 'NOT_FOUND');
    return;
  }
  respond(response, 200, profile.photo);
}

function mineOf(profile: Profile, uploads: boolean): MyPublicProfileDto {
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
    page: pageDtoOf(profile.page),
    photo: profile.photo,
    photoTextVersion: DOCTOR_PHOTO_CONSENT_VERSION,
    uploads,
    locales: LOCALES,
    defaultLocale: DEFAULT_LOCALE,
  };
}

async function decide(
  profile: Profile,
  uploads: boolean,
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
  if (input.consent && input.pageRevision !== profile.page.revision) {
    problem(response, 'CONFLICT');
    return;
  }
  if (input.consent) {
    if (pageDtoOf(profile.page).state === 'WAITING') {
      profile.page = { ...profile.page, agreedRevision: profile.page.revision };
    }
    if (profile.consent?.textVersion !== PUBLIC_PROFILE_CONSENT_VERSION) {
      profile.consent = {
        textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
        givenAt: new Date().toISOString(),
      };
    }
  } else {
    profile.consent = null;
    profile.page = { ...profile.page, agreedRevision: null };
  }
  respond(response, 200, mineOf(profile, uploads));
}

/** Takes the requests about the doctors' profiles and one's own, and answers whether it did. */
export function handleProfiles(
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
  access: () => DeskAccess,
): boolean {
  const doctors = DOCTORS.exec(pathname);
  const mine = MINE.exec(pathname);
  if (doctors === null && mine === null) return false;
  const who = access();
  if ('refusal' in who) {
    problem(response, who.refusal);
    return true;
  }
  const profiles = profilesOf(who);
  const uploads = hasStorage(who.email);
  if (mine !== null) {
    const own = profiles.find(({ id }) => id === who.providerId);
    if (own === undefined) problem(response, 'NOT_FOUND');
    else if (mine[1] === '/photo') void changePhoto(own, true, request, response);
    else if (mine[1] !== undefined) {
      if (request.method === 'PUT') void replacePage(own, true, request, response);
      else problem(response, 'NOT_FOUND');
    } else if (request.method === 'GET') respond(response, 200, mineOf(own, uploads));
    else if (request.method === 'PATCH') void decide(own, uploads, request, response);
    else problem(response, 'NOT_FOUND');
    return true;
  }
  if (!can(who, 'MANAGEMENT')) {
    problem(response, 'FORBIDDEN');
    return true;
  }
  const doctorId = doctors?.[1];
  if (doctors?.[2] !== undefined) {
    const doctor = profiles.find(({ id }) => id === doctorId);
    if (doctor === undefined) problem(response, 'NOT_FOUND');
    else if (doctors[2] === '/photo') void changePhoto(doctor, false, request, response);
    else if (request.method === 'GET') respond(response, 200, pageDtoOf(doctor.page));
    else if (request.method === 'PUT') void replacePage(doctor, false, request, response);
    else problem(response, 'NOT_FOUND');
  } else if (doctorId === undefined && request.method === 'GET') {
    respond(response, 200, {
      doctors: profiles.map(dtoOf),
      uploads,
      locales: LOCALES,
      defaultLocale: DEFAULT_LOCALE,
    });
  } else if (
    (doctorId === undefined && request.method === 'POST') ||
    (doctorId !== undefined && request.method === 'PATCH')
  ) {
    void changeProfiles(profiles, doctorId, request, response);
  } else problem(response, 'NOT_FOUND');
  return true;
}
