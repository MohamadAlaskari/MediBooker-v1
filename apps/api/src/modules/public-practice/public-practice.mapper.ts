import { practiceInitials } from '@medibooker/i18n';
import { plainDateOf } from '../../common/time/convert.js';
import type {
  OpeningHours,
  PracticePage,
  PracticeSettings,
  PracticeTheme,
  Service,
  SpecialDay,
  StaffMember,
} from '../../generated/practice/client.js';
import {
  INSURANCE_TYPES,
  type InsuranceTypeName,
} from '../account-profile/domain/profile.rules.js';
import { isDescribed } from '../pictures/domain/picture.rules.js';
import { type PictureColumns, pictureOf } from '../pictures/picture.dto.js';
import { agreedPhotoOf, PHOTO_OF_DOCTOR, type PhotoRows } from '../pictures/picture-columns.js';
import { DEFAULT_SERVICE_ICON, pageIconOf } from '../practice-setup/domain/page-icons.js';
import { storedPageItems } from '../practice-setup/domain/page-items.js';
import {
  doctorPageStateOf,
  isPageAgreed,
  storedDoctorPage,
} from '../staff/domain/doctor-page.rules.js';
import { negotiateLocale, textFor } from './domain/locale.js';
import { computeOpenNow } from './domain/open-now.js';
import type {
  PublicDoctorDto,
  PublicPageItemDto,
  PublicPictureDto,
  PublicPracticeDto,
  PublicThemeDto,
} from './public-practice.dto.js';

const TEAM_COLUMNS = {
  id: true,
  title: true,
  firstName: true,
  lastName: true,
  position: true,
  specialty: true,
  languages: true,
  isProvider: true,
  pageRevision: true,
  pageAgreedRevision: true,
} as const;

/** What the card of a doctor needs: not the texts of the page, which only that page shows. */
export const TEAM_CARD = { ...TEAM_COLUMNS, ...PHOTO_OF_DOCTOR } as const;

/** What the database and the registry say about a practice, as the service read it. */
export interface PublicPracticeRows {
  readonly id: string;
  readonly slug: string;
  readonly name: unknown;
  readonly settings: PracticeSettings;
  readonly page: PracticePage;
  readonly theme: PracticeTheme;
  readonly openingHours: readonly OpeningHours[];
  readonly specialDays: readonly SpecialDay[];
  readonly services: readonly Service[];
  /** Filtered by the query: an active public-profile consent, not hidden (BR-24). */
  readonly team: readonly (Pick<StaffMember, keyof typeof TEAM_COLUMNS> & PhotoRows)[];
  /** Whether the practice has an active member of its reception (D14). */
  readonly receptionTeam: boolean;
  /** In the order of the page, also those that do not say yet what they show. */
  readonly pictures: readonly (PictureColumns & { readonly alt: unknown })[];
  readonly logo: PictureColumns | null;
}

/** Minutes after local midnight as a wall-clock time; 1440 is 24:00. */
export function clockOf(minutes: number): string {
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
  return `${hours}:${String(minutes % 60).padStart(2, '0')}`;
}

function nullableClockOf(minutes: number | null): string | null {
  return minutes === null ? null : clockOf(minutes);
}

/** The columns are free text, and the contract names the types: a client knows no other. */
function insuranceTypesOf(stored: readonly string[]): readonly InsuranceTypeName[] {
  return INSURANCE_TYPES.filter((type) => stored.includes(type));
}

/**
 * The practice's colours, its logo and its letters: its own, or the first letters of its name (W19),
 * so that the mark beside the name is never empty.
 */
export function toPublicTheme(
  theme: PracticeTheme,
  name: string | null,
  logo: PictureColumns | null,
): PublicThemeDto {
  const ofName = practiceInitials(name ?? '');
  return {
    preset: theme.preset,
    customColor: theme.customColor,
    scale: theme.scale,
    adjusted: theme.adjusted,
    logo: logo === null ? null : pictureOf(logo),
    initials: theme.initials ?? (ofName === '' ? null : ofName),
  };
}

/**
 * The items of a list in one language each: that of the response when the title is written in it,
 * otherwise the default one with its own text. An item without a title in either stays away.
 */
function pageItemsIn(stored: unknown, locale: string, defaultLocale: string): PublicPageItemDto[] {
  return storedPageItems(stored).flatMap(({ icon, title, text }) => {
    const language = title[locale] === undefined ? defaultLocale : locale;
    const written = title[language];
    return written === undefined ? [] : [{ icon, title: written, text: text[language] ?? null }];
  });
}

/**
 * The page about a doctor for one request, or null: nothing was written, or not agreed to as it is
 * now (BR-24). The query already left out everyone the practice's page does not list.
 */
export function toPublicDoctor(
  member: StaffMember & PhotoRows,
  { defaultLocale, supportedLocales }: Pick<PracticeSettings, 'defaultLocale' | 'supportedLocales'>,
  acceptLanguage: string | undefined,
): PublicDoctorDto | null {
  if (doctorPageStateOf(member) !== 'AGREED') return null;
  const locale = negotiateLocale(acceptLanguage, supportedLocales, defaultLocale);
  const text = (value: unknown): string | null => textFor(value, locale, defaultLocale);
  const { about, focusAreas, career } = storedDoctorPage(member);
  return {
    id: member.id,
    title: member.title,
    firstName: member.firstName,
    lastName: member.lastName,
    position: text(member.position),
    specialty: text(member.specialty),
    languages: member.languages,
    photo: agreedPhotoOf(member),
    about: text(about),
    focusAreas: focusAreas.flatMap((area) => text(area) ?? []),
    career: career.flatMap(({ period, title }) => {
      const what = text(title);
      return what === null ? [] : [{ period, title: what }];
    }),
    locale,
  };
}

/**
 * The public view of a practice (BR-22, BR-24) for one request: the texts in the negotiated locale
 * and every field copied by name. Pure: `now` comes from the Clock, `acceptLanguage` from the
 * request.
 */
export function toPublicPractice(
  rows: PublicPracticeRows,
  now: Temporal.Instant,
  acceptLanguage: string | undefined,
): PublicPracticeDto {
  const { settings, page, theme } = rows;
  const { defaultLocale, supportedLocales, timeZone } = settings;
  const locale = negotiateLocale(acceptLanguage, supportedLocales, defaultLocale);
  const text = (value: unknown): string | null => textFor(value, locale, defaultLocale);
  const pictures = rows.pictures.flatMap((picture): PublicPictureDto[] => {
    const alt = text(picture.alt);
    if (alt === null || !isDescribed(picture.alt, defaultLocale)) return [];
    return [{ ...pictureOf(picture), alt }];
  });
  const name = text(rows.name);
  const specialDays = rows.specialDays.map((day) => ({
    ...day,
    isoDate: plainDateOf(day.date).toString(),
  }));
  const open = page.showOpeningHours
    ? computeOpenNow(now, {
        timeZone,
        openingHours: rows.openingHours,
        specialDays: specialDays.map((day) => ({
          date: day.isoDate,
          closed: day.closed,
          opensAt: day.opensAt,
          closesAt: day.closesAt,
        })),
      })
    : null;
  return {
    id: rows.id,
    insuranceTypes: insuranceTypesOf(settings.insuranceTypes),
    insuranceProviderTypes: insuranceTypesOf(settings.insuranceProviderTypes),
    insuranceNumberTypes: insuranceTypesOf(settings.insuranceNumberTypes),
    cancellationDeadlineHours: settings.cancellationDeadlineHours,
    slug: rows.slug,
    name,
    locale,
    defaultLocale,
    supportedLocales,
    timeZone,
    today: now.toZonedDateTimeISO(timeZone).toPlainDate().toString(),
    weekStart: settings.weekStart,
    weekendDays: settings.weekendDays,
    numberingSystem: settings.numberingSystem,
    hourCycle: settings.hourCycle,
    phone: settings.phone,
    email: settings.email,
    address: text(settings.address),
    tagline: text(page.tagline),
    about: text(page.about),
    highlights: pageItemsIn(page.highlights, locale, defaultLocale),
    pictures,
    directions: page.showDirections ? text(page.directions) : null,
    visitNotes: page.showDirections ? pageItemsIn(page.visitNotes, locale, defaultLocale) : [],
    legalNoticeUrl: page.legalNoticeUrl,
    privacyPolicyUrl: page.privacyPolicyUrl,
    theme: toPublicTheme(theme, name, rows.logo),
    openNow: open === null ? null : open.openNow,
    nextChangeAt: open?.nextChangeAt?.toString() ?? null,
    openingHours: page.showOpeningHours
      ? [...rows.openingHours]
          .sort((a, b) => a.weekday - b.weekday || a.opensAt - b.opensAt)
          .map((hours) => ({
            weekday: hours.weekday,
            opensAt: clockOf(hours.opensAt),
            closesAt: clockOf(hours.closesAt),
          }))
      : [],
    specialDays: page.showOpeningHours
      ? specialDays.map((day) => ({
          date: day.isoDate,
          closed: day.closed,
          opensAt: nullableClockOf(day.opensAt),
          closesAt: nullableClockOf(day.closesAt),
          label: text(day.label),
        }))
      : [],
    services: page.showServices
      ? rows.services.map((service) => ({
          id: service.id,
          name: text(service.name),
          description: text(service.description),
          icon: pageIconOf(service.icon, DEFAULT_SERVICE_ICON),
          durationMinutes: service.durationMinutes,
          referralRequired: service.referralRequired,
        }))
      : [],
    team: page.showTeam
      ? [...rows.team]
          .sort((a, b) => a.lastName.localeCompare(b.lastName, locale))
          .map((member) => ({
            id: member.id,
            title: member.title,
            firstName: member.firstName,
            lastName: member.lastName,
            position: text(member.position),
            specialty: text(member.specialty),
            languages: member.languages,
            isProvider: member.isProvider,
            photo: agreedPhotoOf(member),
            hasPage: isPageAgreed(member),
          }))
      : [],
    receptionTeam: page.showTeam && rows.receptionTeam,
  };
}
