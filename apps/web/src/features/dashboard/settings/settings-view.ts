import {
  ApiError,
  type PageIcon,
  type PageItemInputDto,
  type PracticePagePatchDto,
  type PracticePageSettingsDto,
  type PracticeSettingsDto,
  type PracticeSettingsPatchDto,
  type PracticeThemeDto,
  type PracticeThemePatchDto,
} from '@medibooker/api-client';
import {
  BRAND_PRESETS,
  generateBrandScale,
  type BrandScale,
  type BrandStep,
} from '@medibooker/design-tokens';
import { scaleOf } from '@/lib/brand-style';
import { validationMessageOf, type ValidationIssue } from '@/lib/validation-message';
import { keptTexts, type Texts } from '../written-texts';

/**
 * What the settings pages hold and send (M01), without React: a page sends only what differs from
 * what is saved, so that two people who change two things at once do not undo each other.
 */

function textOrNone(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

/** The fields of a change whose value is another than before. */
function changesOf<Patch extends object>(before: Patch, after: Patch): Partial<Patch> {
  const old = new Map(Object.entries(before));
  return Object.fromEntries(
    Object.entries(after).filter(
      ([field, value]) => JSON.stringify(value) !== JSON.stringify(old.get(field)),
    ),
  ) as Partial<Patch>;
}

export function isEmpty(change: object): boolean {
  return Object.keys(change).length === 0;
}

/** What a schema found wrong, and where. */
interface SchemaIssue extends ValidationIssue {
  readonly path: readonly PropertyKey[];
}

/** Where it is wrong, as the API writes it: `phone`, `about.ar`, `highlights[1].title.ar`. */
function fieldOf(path: SchemaIssue['path']): string {
  return path.reduce<string>((field, step) => {
    if (typeof step === 'number') return `${field}[${String(step)}]`;
    return field === '' ? String(step) : `${field}.${String(step)}`;
  }, '');
}

/**
 * What the API would answer to a change that its own schema refuses (ADR 0012), without asking it:
 * a page then says it at the field, as it does with every other refusal.
 */
export function refusalOf(issues: readonly SchemaIssue[]): ApiError {
  return new ApiError({
    status: 400,
    code: 'VALIDATION_FAILED',
    fieldErrors: issues.map((issue) => {
      const { key, values } = validationMessageOf(issue);
      return { field: fieldOf(issue.path), code: key, params: values };
    }),
  });
}

/**
 * The language whose tab opens when texts were refused: the one that is open, when something is
 * wrong there too, or the first with something wrong; undefined when no text is.
 */
export function wrongLanguageOf<Language extends string>(
  fields: readonly string[],
  open: Language,
  languages: readonly Language[],
): Language | undefined {
  return [open, ...languages].find((language) =>
    fields.some((field) => field.endsWith(`.${language}`)),
  );
}

// General (W17)

type Languages = PracticeSettingsDto['supportedLocales'];

export interface GeneralDraft {
  readonly name: Texts;
  readonly address: Texts;
  readonly phone: string;
  readonly email: string;
  readonly supportedLocales: Languages;
  readonly defaultLocale: PracticeSettingsDto['defaultLocale'];
  readonly weekStart: number;
  readonly weekendDays: readonly number[];
  readonly hourCycle: PracticeSettingsDto['hourCycle'];
  readonly numberingSystem: PracticeSettingsDto['numberingSystem'];
  readonly maxHorizonDays: number;
  readonly minLeadTimeMinutes: number;
  readonly cancellationDeadlineHours: number;
  readonly maxFutureAppointmentsPerPatient: number;
}

/** Everything but the time zone, which only the operator changes. */
export function generalDraftOf(saved: PracticeSettingsDto): GeneralDraft {
  return {
    name: saved.name,
    address: saved.address,
    phone: saved.phone ?? '',
    email: saved.email ?? '',
    supportedLocales: saved.supportedLocales,
    defaultLocale: saved.defaultLocale,
    weekStart: saved.weekStart,
    weekendDays: saved.weekendDays,
    hourCycle: saved.hourCycle,
    numberingSystem: saved.numberingSystem,
    maxHorizonDays: saved.maxHorizonDays,
    minLeadTimeMinutes: saved.minLeadTimeMinutes,
    cancellationDeadlineHours: saved.cancellationDeadlineHours,
    maxFutureAppointmentsPerPatient: saved.maxFutureAppointmentsPerPatient,
  };
}

function generalPatchOf(draft: GeneralDraft): Required<PracticeSettingsPatchDto> {
  return {
    ...draft,
    // Also the texts of a language the practice does not offer now: the API keeps what it is sent.
    name: keptTexts(draft.name),
    address: keptTexts(draft.address),
    phone: textOrNone(draft.phone),
    email: textOrNone(draft.email),
    supportedLocales: [...draft.supportedLocales],
    weekendDays: [...draft.weekendDays],
  };
}

export function generalChangesOf(
  saved: PracticeSettingsDto,
  draft: GeneralDraft,
): PracticeSettingsPatchDto {
  return changesOf(generalPatchOf(generalDraftOf(saved)), generalPatchOf(draft));
}

/**
 * The languages after ticking or clearing one, in the product's order. At least one stays, and the
 * default is always one of them: the first, when the default was cleared.
 */
export function languagesAfter(
  { supportedLocales, defaultLocale }: Pick<GeneralDraft, 'supportedLocales' | 'defaultLocale'>,
  language: Languages[number],
  isOffered: boolean,
  order: Readonly<Languages>,
): Pick<GeneralDraft, 'supportedLocales' | 'defaultLocale'> {
  const next = order.filter((code) =>
    code === language ? isOffered : supportedLocales.includes(code),
  );
  const [first] = next;
  if (first === undefined) return { supportedLocales, defaultLocale };
  return {
    supportedLocales: next,
    defaultLocale: next.includes(defaultLocale) ? defaultLocale : first,
  };
}

/** What the selects of W17 offer; a practice's own value is always among them. */
export const HORIZON_DAYS = [7, 14, 30, 60, 90, 120, 180, 365];
export const NOTICE_MINUTES = [0, 30, 60, 120, 240, 720, 1440, 2880];
export const DEADLINE_HOURS = [0, 2, 4, 12, 24, 48, 72, 168];
export const PER_PATIENT = [1, 2, 3, 4, 5, 10, 20];

export function optionsWith(options: readonly number[], current: number): readonly number[] {
  return options.includes(current) ? options : [...options, current].toSorted((a, b) => a - b);
}

/** How long before an appointment, in the unit people say: "30 minutes", "2 hours". */
export type TimeBefore =
  | { readonly key: 'untilStart' }
  | { readonly key: 'minutesBefore'; readonly count: number }
  | { readonly key: 'hoursBefore'; readonly count: number };

export function timeBefore(minutes: number): TimeBefore {
  if (minutes === 0) return { key: 'untilStart' };
  return minutes % 60 === 0
    ? { key: 'hoursBefore', count: minutes / 60 }
    : { key: 'minutesBefore', count: minutes };
}

/** The usual weekends as ISO weekdays: Friday and Saturday, Saturday and Sunday, and so on. */
const WEEKENDS: readonly (readonly number[])[] = [[5, 6], [6, 7], [4, 5], [5], [7], []];

export interface WeekendOption {
  readonly key: string;
  readonly days: readonly number[];
}

export function weekendKeyOf(days: readonly number[]): string {
  return days.length === 0 ? 'none' : days.toSorted((a, b) => a - b).join('-');
}

export function weekendOptionsWith(current: readonly number[]): readonly WeekendOption[] {
  const usual = WEEKENDS.map((days) => ({ key: weekendKeyOf(days), days }));
  const own = { key: weekendKeyOf(current), days: current };
  return usual.some(({ key }) => key === own.key) ? usual : [...usual, own];
}

/** How far a zone is from UTC at an instant: "UTC+03:00". */
export function utcOffsetOf(timeZone: string, instant: number): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'longOffset',
  }).formatToParts(instant);
  const offset = parts.find(({ type }) => type === 'timeZoneName')?.value ?? 'GMT';
  return offset.replace('GMT', 'UTC');
}

// Practice page (W20)

/** One thing the practice stands for, or to know before a visit, as it is being written. */
export interface ItemDraft {
  readonly icon: PageIcon;
  readonly title: Texts;
  readonly text: Texts;
}

export interface PageDraft {
  readonly tagline: Texts;
  readonly about: Texts;
  readonly highlights: readonly ItemDraft[];
  readonly visitNotes: readonly ItemDraft[];
  readonly directions: Texts;
  readonly showServices: boolean;
  readonly showOpeningHours: boolean;
  readonly showTeam: boolean;
  readonly showDirections: boolean;
  readonly privacyPolicyUrl: string;
  readonly legalNoticeUrl: string;
}

export type LegalLink = PracticePageSettingsDto['requiredLinks'][number];

export function pageDraftOf(saved: PracticePageSettingsDto): PageDraft {
  const { about, directions, highlights, tagline, visitNotes } = saved;
  const { showServices, showOpeningHours, showTeam, showDirections } = saved;
  return {
    tagline,
    about,
    highlights,
    visitNotes,
    directions,
    showServices,
    showOpeningHours,
    showTeam,
    showDirections,
    privacyPolicyUrl: saved.privacyPolicyUrl ?? '',
    legalNoticeUrl: saved.legalNoticeUrl ?? '',
  };
}

function keptItems(items: readonly ItemDraft[]): PageItemInputDto[] {
  return items.map(({ icon, title, text }) => ({
    icon,
    title: keptTexts(title),
    text: keptTexts(text),
  }));
}

function pagePatchOf(draft: PageDraft): Required<PracticePagePatchDto> {
  return {
    ...draft,
    tagline: keptTexts(draft.tagline),
    about: keptTexts(draft.about),
    highlights: keptItems(draft.highlights),
    visitNotes: keptItems(draft.visitNotes),
    directions: keptTexts(draft.directions),
    privacyPolicyUrl: textOrNone(draft.privacyPolicyUrl),
    legalNoticeUrl: textOrNone(draft.legalNoticeUrl),
  };
}

export function pageChangesOf(
  saved: PracticePageSettingsDto,
  draft: PageDraft,
): PracticePagePatchDto {
  return changesOf(pagePatchOf(pageDraftOf(saved)), pagePatchOf(draft));
}

/** The legal pages the practice's market asks for that are not saved yet: without them no page. */
export function missingLinksOf(saved: PracticePageSettingsDto): readonly LegalLink[] {
  return saved.requiredLinks.filter((link) => saved[link] === null);
}

/** An address as people read it, without its scheme: "www.clinic.example". */
export function shownAddressOf(address: string): string {
  const { host, pathname } = new URL(address);
  return pathname === '/' ? host : `${host}${pathname}`;
}

// Appearance (W19)

export type ThemePreset = PracticeThemeDto['preset'];

/** In the order of Figma's swatches, the own colour last. */
export const THEME_PRESETS: readonly ThemePreset[] = [
  'TEAL',
  'OCEAN',
  'INDIGO',
  'VIOLET',
  'GRAPHITE',
  'CUSTOM',
];

/** The example beside the field of an own colour: a light violet, as Figma has it. */
export const EXAMPLE_COLOUR = BRAND_PRESETS.violet[400].toUpperCase();

export interface ThemeDraft {
  readonly preset: ThemePreset;
  /** The own colour as it is being typed. */
  readonly typed: string;
  /** The last one that was a colour: what the page shows while the next is being typed. */
  readonly colour: string;
  readonly initials: string;
}

const HEX_COLOUR = /^#[0-9A-Fa-f]{6}$/;

/** What was typed as a colour, or undefined while it is none; the `#` may be left out. */
export function colourOf(typed: string): string | undefined {
  const trimmed = typed.trim();
  const code = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  return HEX_COLOUR.test(code) ? code.toLowerCase() : undefined;
}

export function themeDraftOf(saved: PracticeThemeDto): ThemeDraft {
  // Without an own colour yet, one starts from the colour of the buttons as they are.
  const colour = saved.customColor ?? scaleOf(saved)[600];
  return {
    preset: saved.preset,
    typed: colour.toUpperCase(),
    colour,
    initials: saved.initials ?? '',
  };
}

function themePatchOf({ preset, typed, initials }: ThemeDraft): PracticeThemePatchDto {
  return {
    preset,
    // Only with an own colour: the API refuses one that nobody would see.
    ...(preset === 'CUSTOM' ? { customColor: colourOf(typed) ?? typed.trim() } : {}),
    initials: textOrNone(initials),
  };
}

export function themeChangesOf(saved: PracticeThemeDto, draft: ThemeDraft): PracticeThemePatchDto {
  return changesOf(themePatchOf(themeDraftOf(saved)), themePatchOf(draft));
}

export function presetScaleOf(preset: ThemePreset): BrandScale {
  return scaleOf({ preset, scale: [] });
}

/**
 * What choosing a swatch changes. The first own colour starts from the preset that was chosen
 * before it; one that was typed or saved stays, also after a look at a preset.
 */
export function themeAfterChoosing(
  saved: PracticeThemeDto,
  draft: ThemeDraft,
  preset: ThemePreset,
): Partial<ThemeDraft> {
  const isFirst = saved.customColor === null && draft.typed === themeDraftOf(saved).typed;
  if (preset !== 'CUSTOM' || draft.preset === 'CUSTOM' || !isFirst) return { preset };
  const colour = presetScaleOf(draft.preset)[600];
  return { preset, colour, typed: colour.toUpperCase() };
}

/** The colours of a choice, and whether the own colour was made darker to be readable (BR-23). */
export interface ShownColours {
  readonly scale: BrandScale;
  readonly adjusted: boolean;
}

export function shownColoursOf(saved: PracticeThemeDto, draft: ThemeDraft): ShownColours {
  if (draft.preset !== 'CUSTOM') {
    return { scale: presetScaleOf(draft.preset), adjusted: false };
  }
  // What is saved shows as it is, and not as the generator would make it today.
  return saved.preset === 'CUSTOM' && draft.colour === saved.customColor
    ? { scale: scaleOf(saved), adjusted: saved.adjusted }
    : generateBrandScale(draft.colour);
}

/** The scale as custom properties of an element, for its inline style. */
export function variablesOf(scale: BrandScale): Readonly<Record<string, string>> {
  return Object.fromEntries(
    (Object.keys(scale) as BrandStep[]).map((step) => [`--brand-${step}`, scale[step]]),
  );
}
