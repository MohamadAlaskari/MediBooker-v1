import type {
  DoctorPhotoDto,
  DoctorProfileDto,
  DoctorProfileInputDto,
  MyPublicProfileDto,
} from '@medibooker/api-client';
import { pictureSource, type PictureSource } from '@/lib/picture-files';

/**
 * The languages a profile offers to tick (ISO 639 codes, named in the page's language), and any
 * other its doctor already has: a practice in any market finds its usual ones here.
 */
export const OFFERED_LANGUAGES = [
  'ar',
  'en',
  'fr',
  'de',
  'es',
  'tr',
  'ur',
  'hi',
  'bn',
  'fa',
  'ru',
  'zh',
] as const;

export function languagesOffered(current: readonly string[]): string[] {
  const offered: string[] = [...OFFERED_LANGUAGES];
  return [...offered, ...current.filter((code) => !offered.includes(code))];
}

/** A language code by its name in the page's language. */
export function languageNameIn(locale: string, code: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Whether the page shows a profile: the person's consent, unless practice management hid it. */
export type Listing = 'LISTED' | 'NO_CONSENT' | 'HIDDEN';

export function listingOf({
  hidden,
  consent,
}: Pick<DoctorProfileDto, 'hidden' | 'consent'>): Listing {
  if (hidden) return 'HIDDEN';
  return consent ? 'LISTED' : 'NO_CONSENT';
}

/** Title, first and last name, as the team reads a doctor's name. */
export function doctorNameOf({
  title,
  firstName,
  lastName,
}: Pick<DoctorProfileDto, 'title' | 'firstName' | 'lastName'>): string {
  return [title, firstName, lastName].filter((part) => part !== null && part !== '').join(' ');
}

/** A doctor's photo as patients see it: only once the doctor agreed to exactly this one (BR-24). */
export function agreedPhotoOf(
  practiceId: string,
  { picture, state }: DoctorPhotoDto,
): PictureSource | null {
  return picture === null || state !== 'AGREED'
    ? null
    : pictureSource({ of: 'team', practiceId }, picture);
}

/** What the profile form holds. */
export interface ProfileFields {
  readonly title: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly specialty: Readonly<Record<string, string>>;
  readonly languages: readonly string[];
}

export function fieldsOf(profile: DoctorProfileDto | undefined): ProfileFields {
  return {
    title: profile?.title ?? '',
    firstName: profile?.firstName ?? '',
    lastName: profile?.lastName ?? '',
    specialty: { ...profile?.specialty },
    languages: [...(profile?.languages ?? [])],
  };
}

/** The names the form needs before it sends anything. */
export function missingOf(fields: ProfileFields): ('firstName' | 'lastName')[] {
  return (['firstName', 'lastName'] as const).filter((name) => fields[name].trim() === '');
}

/**
 * The profile as the API takes it: a title or none, the names trimmed, the specialty in each of the
 * practice's languages (an empty one is none), and the languages in the order offered.
 */
export function profileInputOf(
  fields: ProfileFields,
  locales: readonly string[],
): DoctorProfileInputDto {
  const title = fields.title.trim();
  return {
    title: title === '' ? null : title,
    firstName: fields.firstName.trim(),
    lastName: fields.lastName.trim(),
    specialty: Object.fromEntries(
      locales.map((code) => [code, (fields.specialty[code] ?? '').trim()]),
    ),
    languages: [...fields.languages],
  };
}

/** Where one's own profile stands (BR-24), and whether the text changed since one agreed. */
export interface MyListing {
  readonly state: 'NOT_AGREED' | 'HIDDEN' | 'TEAM_NOT_SHOWN' | 'LISTED';
  readonly renew: boolean;
}

export function myListingOf(
  mine: Pick<MyPublicProfileDto, 'consent' | 'hidden' | 'teamShown' | 'textVersion'>,
): MyListing {
  if (mine.consent === null) return { state: 'NOT_AGREED', renew: false };
  const renew = mine.consent.textVersion !== mine.textVersion;
  if (mine.hidden) return { state: 'HIDDEN', renew };
  return { state: mine.teamShown ? 'LISTED' : 'TEAM_NOT_SHOWN', renew };
}
