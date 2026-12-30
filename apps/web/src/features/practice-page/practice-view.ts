import type {
  PageIcon,
  PictureDto,
  PublicDoctorDto,
  PublicOpeningHoursDto,
  PublicPracticeDto,
  PublicSpecialDayDto,
  PublicTeamMemberDto,
} from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import type { LightboxPicture } from '@/components/lightbox';
import type { PracticeFormat } from '@/lib/format';
import { initialsOf } from '@/lib/initials';
import { pictureSource, type PictureFiles, type PictureSource } from '@/lib/picture-files';

/** Whether patients book online here: a practice that hides its services takes no booking (M01). */
export function takesBookings({ services }: Pick<PublicPracticeDto, 'services'>): boolean {
  return services.length > 0;
}

/** Whether there is something to read about the practice: its own words, or what it stands for. */
export function hasAbout({
  about,
  highlights,
}: Pick<PublicPracticeDto, 'about' | 'highlights'>): boolean {
  return about !== null || highlights.length > 0;
}

/** A practice's own words, one entry per paragraph: an empty line starts a new one. */
export function paragraphsOf(text: string): readonly string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}

/** The pictures of the practice as the page shows them, large and small. */
export function galleryOf(
  { pictures }: Pick<PublicPracticeDto, 'pictures'>,
  files: PictureFiles,
  format: PracticeFormat,
): readonly LightboxPicture[] {
  return pictures.map((picture, index) => ({
    id: picture.id,
    number: format.number(index + 1),
    description: picture.alt,
    source: pictureSource(files, picture),
  }));
}

/** What the icons of the first screen show, besides the practice's own. */
const COMMON_ICONS: readonly PageIcon[] = [
  'stethoscope',
  'heart-pulse',
  'activity',
  'shield-check',
  'calendar-check',
  'clock',
  'users',
  'heart-handshake',
];

/** Eight different icons for the first screen: of its services, of what it stands for, and common ones. */
export function heroIconsOf({
  services,
  highlights,
}: Pick<PublicPracticeDto, 'services' | 'highlights'>): readonly PageIcon[] {
  const own = [...services, ...highlights].map(({ icon }) => icon);
  return [...new Set([...own, ...COMMON_ICONS])].slice(0, COMMON_ICONS.length);
}

/** Which languages people speak here: those of the page, and those of the team it shows. */
export function spokenLanguagesOf({
  supportedLocales,
  team,
}: Pick<PublicPracticeDto, 'supportedLocales' | 'team'>): readonly string[] {
  return [...new Set([...supportedLocales, ...team.flatMap(({ languages }) => languages)])];
}

/** What the status badge says, as a message key with its arguments. */
export type OpenStatus =
  | { readonly key: 'open' }
  | { readonly key: 'openUntil'; readonly time: string }
  | { readonly key: 'closed' }
  | { readonly key: 'closedUntilToday'; readonly time: string }
  | { readonly key: 'closedUntilDay'; readonly day: string; readonly time: string };

/** Undefined when the practice hides its opening hours. */
export function openStatusOf(
  practice: Pick<PublicPracticeDto, 'openNow' | 'nextChangeAt' | 'today'>,
  format: PracticeFormat,
): OpenStatus | undefined {
  const { openNow, nextChangeAt, today } = practice;
  if (openNow === null) return undefined;
  if (nextChangeAt === null) return { key: openNow ? 'open' : 'closed' };
  const time = format.instantTime(nextChangeAt);
  if (openNow) return { key: 'openUntil', time };
  return format.instantDate(nextChangeAt) === today
    ? { key: 'closedUntilToday', time }
    : { key: 'closedUntilDay', day: format.instantWeekday(nextChangeAt), time };
}

/** The ISO weekday of a date, 1 Monday to 7 Sunday. */
export function isoWeekdayOf(isoDate: string): number {
  const [year = 0, month = 1, day = 1] = isoDate.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

export interface OpenRange {
  readonly from: string;
  readonly to: string;
}

export interface OpeningRow {
  readonly weekday: number;
  readonly name: string;
  readonly ranges: readonly OpenRange[];
  readonly isToday: boolean;
}

/** One row per day, starting on the practice's first day of the week. */
export function openingRowsOf(
  practice: { readonly openingHours: readonly PublicOpeningHoursDto[] } & Pick<
    PublicPracticeDto,
    'weekStart' | 'today'
  >,
  format: PracticeFormat,
): readonly OpeningRow[] {
  const todayWeekday = isoWeekdayOf(practice.today);
  return Array.from({ length: 7 }, (_, offset) => {
    const weekday = ((practice.weekStart - 1 + offset) % 7) + 1;
    const ranges = practice.openingHours
      .filter((hours) => hours.weekday === weekday)
      .sort((a, b) => a.opensAt.localeCompare(b.opensAt))
      .map(({ opensAt, closesAt }) => ({
        from: format.clock(opensAt),
        to: format.clock(closesAt),
      }));
    return { weekday, name: format.weekday(weekday), ranges, isToday: weekday === todayWeekday };
  });
}

/** Today's hours, none when it is closed: a special day replaces those of its weekday. */
export function todayRangesOf(
  practice: Parameters<typeof openingRowsOf>[0] & Pick<PublicPracticeDto, 'specialDays'>,
  format: PracticeFormat,
): readonly OpenRange[] {
  const special = practice.specialDays.find(({ date }) => date === practice.today);
  if (special === undefined) {
    return openingRowsOf(practice, format).find(({ isToday }) => isToday)?.ranges ?? [];
  }
  const { closed, opensAt, closesAt } = special;
  return closed || opensAt === null || closesAt === null
    ? []
    : [{ from: format.clock(opensAt), to: format.clock(closesAt) }];
}

export type SpecialDayLine =
  | { readonly key: 'specialClosed'; readonly date: string }
  | { readonly key: 'specialClosedLabel'; readonly date: string; readonly label: string }
  | {
      readonly key: 'specialOpen';
      readonly date: string;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly key: 'specialOpenLabel';
      readonly date: string;
      readonly from: string;
      readonly to: string;
      readonly label: string;
    };

export function specialDayLineOf(day: PublicSpecialDayDto, format: PracticeFormat): SpecialDayLine {
  const date = format.day(day.date);
  const { label, opensAt, closesAt } = day;
  if (day.closed || opensAt === null || closesAt === null) {
    return label === null
      ? { key: 'specialClosed', date }
      : { key: 'specialClosedLabel', date, label: isolate(label) };
  }
  const from = format.clock(opensAt);
  const to = format.clock(closesAt);
  return label === null
    ? { key: 'specialOpen', date, from, to }
    : { key: 'specialOpenLabel', date, from, to, label: isolate(label) };
}

export function fullNameOf(
  member: Pick<PublicTeamMemberDto, 'title' | 'firstName' | 'lastName'>,
): string {
  return [member.title, member.firstName, member.lastName]
    .filter((part) => part !== null)
    .join(' ');
}

/** Whom a person can choose in a picker of free times. */
export function doctorsOf(
  { slug, team }: Pick<PublicPracticeDto, 'slug' | 'team'>,
  locale: string,
): readonly {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
  readonly photo: PictureSource | null;
}[] {
  return team
    .filter(({ isProvider }) => isProvider)
    .map((member) => ({
      id: member.id,
      name: fullNameOf(member),
      initials: initialsOf(member.firstName, member.lastName, locale),
      photo: member.photo === null ? null : pictureSource({ of: 'page', slug }, member.photo),
    }));
}

/** A link target a practice wrote: only https reaches the page, so `javascript:` never does. */
export function safeHttpsUrl(value: string | null): string | undefined {
  if (value === null || !URL.canParse(value)) return undefined;
  return new URL(value).protocol === 'https:' ? value : undefined;
}

/**
 * A link for writing to an address, or none: only a plain `name@domain`, because `?`, `&` or `#` in a
 * mailto would add recipients, a subject or a body to what a person writes (security review of B06).
 */
export function mailtoHref(email: string): string | undefined {
  return /^[^\s?&#%,;:<>"'()[\]\\@]+@[^\s?&#%,;:<>"'()[\]\\@]+$/u.test(email)
    ? `mailto:${email}`
    : undefined;
}

/** A phone number as a link target: only what dialling uses. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

/** A plain link to a map: nothing is embedded, so the page itself contacts no map service. */
export function mapsHref(address: string): string {
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(address)}`;
}

/** What a search engine shows below a title, about: it cuts what is longer. */
const DESCRIPTION_LENGTH = 160;

/** The start of a text on one line, up to a word's end. */
function startOf(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= DESCRIPTION_LENGTH) return line;
  const start = line.slice(0, DESCRIPTION_LENGTH);
  return `${start.slice(0, Math.max(start.lastIndexOf(' '), 1))}…`;
}

/** The practice in one sentence: its own, or the start of what it wrote about itself. */
export function descriptionOf({
  tagline,
  about,
}: Pick<PublicPracticeDto, 'tagline' | 'about'>): string | undefined {
  return tagline ?? (about === null ? undefined : startOf(about));
}

/** For a script in the page: `<` is escaped, so no text a practice wrote ends it. */
function jsonLd(data: Readonly<Record<string, unknown>>): string {
  return JSON.stringify({ '@context': 'https://schema.org', ...data }).replaceAll('<', '\\u003c');
}

const SCHEMA_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The address of a picture's largest file on the practice's public page. */
function publicFileOf(slug: string, picture: PictureDto, url: string): string {
  return new URL(pictureSource({ of: 'page', slug }, picture).src, url).href;
}

/** Structured data for search engines. */
export function practiceJsonLd(practice: PublicPracticeDto, url: string): string {
  const description = descriptionOf(practice);
  const { pictures, slug, theme } = practice;
  return jsonLd({
    '@type': 'MedicalClinic',
    name: practice.name,
    url,
    ...(description === undefined ? {} : { description }),
    ...(theme.logo === null ? {} : { logo: publicFileOf(slug, theme.logo, url) }),
    ...(pictures.length === 0
      ? {}
      : { image: pictures.map((picture) => publicFileOf(slug, picture, url)) }),
    ...(practice.phone === null ? {} : { telephone: practice.phone }),
    ...(practice.email === null ? {} : { email: practice.email }),
    ...(practice.address === null
      ? {}
      : { address: { '@type': 'PostalAddress', streetAddress: practice.address } }),
    openingHoursSpecification: practice.openingHours.map((hours) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: SCHEMA_DAYS[hours.weekday - 1],
      opens: hours.opensAt,
      closes: hours.closesAt,
    })),
  });
}

/** The same for the page of its pictures. */
export function picturesJsonLd(
  practice: Pick<PublicPracticeDto, 'name' | 'pictures' | 'slug'>,
  title: string,
  urls: { readonly pictures: string; readonly practice: string },
): string {
  return jsonLd({
    '@type': 'ImageGallery',
    name: title,
    url: urls.pictures,
    about: { '@type': 'MedicalClinic', name: practice.name, url: urls.practice },
    image: practice.pictures.map((picture) => ({
      '@type': 'ImageObject',
      contentUrl: publicFileOf(practice.slug, picture, urls.pictures),
      caption: picture.alt,
    })),
  });
}

/**
 * The same for the page about a doctor: a person who works at the practice. Without the photo, which
 * search engines are asked not to keep (BR-24).
 */
export function doctorJsonLd(
  doctor: PublicDoctorDto,
  practice: Pick<PublicPracticeDto, 'name'>,
  urls: { readonly doctor: string; readonly practice: string },
): string {
  const job = doctor.specialty ?? doctor.position;
  return jsonLd({
    '@type': 'Person',
    name: fullNameOf(doctor),
    url: urls.doctor,
    ...(job === null ? {} : { jobTitle: job }),
    ...(doctor.about === null ? {} : { description: startOf(doctor.about) }),
    knowsLanguage: doctor.languages,
    worksFor: { '@type': 'MedicalClinic', name: practice.name, url: urls.practice },
  });
}
