import { LOCALES } from '@medibooker/i18n';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PAGE_ICONS, type PageIconName } from '../practice-setup/domain/page-icons.js';
import {
  HIGHLIGHTS_MAX,
  ITEM_TEXT_MAX,
  ITEM_TITLE_MAX,
  VISIT_NOTES_MAX,
} from '../practice-setup/domain/page-items.js';
import {
  ABOUT_MAX,
  ADDRESS_MAX,
  DIRECTIONS_MAX,
  HEX_COLOR,
  LEGAL_LINKS,
  LINK_MAX,
  PHONE,
  PRACTICE_EMAIL,
  PRACTICE_NAME_MAX,
  TAGLINE_MAX,
  THEME_PRESETS,
  type LegalLink,
  type ThemePresetName,
} from './domain/practice-settings.rules.js';

const HOUR_CYCLES = ['h12', 'h23'] as const;
const NUMBERING_SYSTEMS = ['latn', 'arab'] as const;
type HourCycle = (typeof HOUR_CYCLES)[number];
type NumberingSystem = (typeof NUMBERING_SYSTEMS)[number];

const MAX_EMAIL_LENGTH = 254;
/** What a field may hold before it is judged: a long text is refused by its rule, not read. */
const RAW_MAX = 2000;

/** The bounds of the database's CHECKs on `practice_settings` (BR-02 to BR-04). */
const HORIZON = { minimum: 1, maximum: 365 };
const LEAD_TIME = { minimum: 0, maximum: 10_080 };
const DEADLINE = { minimum: 0, maximum: 720 };
const FUTURE_APPOINTMENTS = { minimum: 1, maximum: 20 };
const WEEKDAY = { minimum: 1, maximum: 7 };

const perLocale = (description: string) =>
  ({
    type: 'object',
    additionalProperties: { type: 'string' },
    description,
  }) as const;

/** Checked when a change names it: left out it stays, and null is no text (M03 part 2b). */
const IfGiven = (): PropertyDecorator => ValidateIf((_, value: unknown) => value !== undefined);
/** As IfGiven, for what can be none: null takes it away. */
const IfGivenOrNone = (): PropertyDecorator =>
  ValidateIf((_, value: unknown) => value !== undefined && value !== null);

/**
 * Who the practice is and how patients book (W17). The texts hold every language it has written,
 * also one it does not offer now, so that a language can come back with its texts.
 */
export class PracticeSettingsDto {
  @ApiProperty({
    ...perLocale('The name per language'),
    example: { ar: 'عيادة النور', en: 'Al Noor Clinic' },
  })
  readonly name!: Readonly<Record<string, string>>;

  @ApiProperty(perLocale('The address in one line per language'))
  readonly address!: Readonly<Record<string, string>>;

  @ApiProperty({ type: String, nullable: true, example: '+966 11 000 0000' })
  readonly phone!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'info@al-noor.example' })
  readonly email!: string | null;

  @ApiProperty({
    enum: LOCALES,
    isArray: true,
    description: 'The languages the practice offers, in the order of the product',
  })
  readonly supportedLocales!: readonly string[];

  @ApiProperty({ enum: LOCALES, description: 'For people who ask for no language it offers' })
  readonly defaultLocale!: string;

  @ApiProperty({
    description:
      "The practice's IANA zone; every booked time depends on it, so only the operator changes it",
    example: 'Asia/Riyadh',
  })
  readonly timeZone!: string;

  @ApiProperty({ ...WEEKDAY, description: 'ISO weekday the week starts on', example: 7 })
  readonly weekStart!: number;

  @ApiProperty({ type: [Number], description: 'ISO weekdays', example: [5, 6] })
  readonly weekendDays!: readonly number[];

  @ApiProperty({ enum: HOUR_CYCLES })
  readonly hourCycle!: string;

  @ApiProperty({ enum: NUMBERING_SYSTEMS, description: 'The digits in Arabic texts' })
  readonly numberingSystem!: string;

  @ApiProperty({ ...HORIZON, description: 'How many days ahead patients book (BR-03)' })
  readonly maxHorizonDays!: number;

  @ApiProperty({ ...LEAD_TIME, description: 'How many minutes before the start at least (BR-03)' })
  readonly minLeadTimeMinutes!: number;

  @ApiProperty({
    ...DEADLINE,
    description: 'Until how many hours before the start patients cancel or move it (BR-04)',
  })
  readonly cancellationDeadlineHours!: number;

  @ApiProperty({ ...FUTURE_APPOINTMENTS, description: 'Per patient, not per account (BR-02)' })
  readonly maxFutureAppointmentsPerPatient!: number;
}

/** A change of these settings: what is left out stays. */
export class PracticeSettingsPatchDto {
  @ApiPropertyOptional({
    ...perLocale(
      `In every language the practice offers, at most ${String(PRACTICE_NAME_MAX)} characters`,
    ),
  })
  @IfGiven()
  @IsObject()
  readonly name?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional(perLocale(`At most ${String(ADDRESS_MAX)} characters per language`))
  @IfGiven()
  @IsObject()
  readonly address?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional({ type: String, nullable: true, pattern: PHONE.source })
  @IfGivenOrNone()
  @IsString()
  @Matches(PHONE)
  readonly phone?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'email',
    maxLength: MAX_EMAIL_LENGTH,
    pattern: PRACTICE_EMAIL.source,
  })
  @IfGivenOrNone()
  @IsEmail()
  @Matches(PRACTICE_EMAIL)
  @MaxLength(MAX_EMAIL_LENGTH)
  readonly email?: string | null;

  @ApiPropertyOptional({ enum: LOCALES, isArray: true, minItems: 1, maxItems: LOCALES.length })
  @IfGiven()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(LOCALES.length)
  @IsIn(LOCALES, { each: true })
  readonly supportedLocales?: readonly string[];

  @ApiPropertyOptional({ enum: LOCALES, description: 'One of the languages the practice offers' })
  @IfGiven()
  @IsIn(LOCALES)
  readonly defaultLocale?: string;

  @ApiPropertyOptional({ ...WEEKDAY })
  @IfGiven()
  @IsInt()
  @Min(WEEKDAY.minimum)
  @Max(WEEKDAY.maximum)
  readonly weekStart?: number;

  @ApiPropertyOptional({ type: [Number], maxItems: WEEKDAY.maximum, example: [5, 6] })
  @IfGiven()
  @IsArray()
  @ArrayMaxSize(WEEKDAY.maximum)
  @IsInt({ each: true })
  @Min(WEEKDAY.minimum, { each: true })
  @Max(WEEKDAY.maximum, { each: true })
  readonly weekendDays?: readonly number[];

  @ApiPropertyOptional({ enum: HOUR_CYCLES })
  @IfGiven()
  @IsIn(HOUR_CYCLES)
  readonly hourCycle?: HourCycle;

  @ApiPropertyOptional({ enum: NUMBERING_SYSTEMS })
  @IfGiven()
  @IsIn(NUMBERING_SYSTEMS)
  readonly numberingSystem?: NumberingSystem;

  @ApiPropertyOptional({ ...HORIZON })
  @IfGiven()
  @IsInt()
  @Min(HORIZON.minimum)
  @Max(HORIZON.maximum)
  readonly maxHorizonDays?: number;

  @ApiPropertyOptional({ ...LEAD_TIME })
  @IfGiven()
  @IsInt()
  @Min(LEAD_TIME.minimum)
  @Max(LEAD_TIME.maximum)
  readonly minLeadTimeMinutes?: number;

  @ApiPropertyOptional({ ...DEADLINE })
  @IfGiven()
  @IsInt()
  @Min(DEADLINE.minimum)
  @Max(DEADLINE.maximum)
  readonly cancellationDeadlineHours?: number;

  @ApiPropertyOptional({ ...FUTURE_APPOINTMENTS })
  @IfGiven()
  @IsInt()
  @Min(FUTURE_APPOINTMENTS.minimum)
  @Max(FUTURE_APPOINTMENTS.maximum)
  readonly maxFutureAppointmentsPerPatient?: number;
}

/** A highlight or a note for a visit: an icon, a title and a sentence, per language (M01 part 2). */
export class PageItemDto {
  @ApiProperty({ enum: PAGE_ICONS, enumName: 'PageIcon' })
  readonly icon!: PageIconName;

  @ApiProperty({ ...perLocale('The title per language'), example: { en: 'For the whole family' } })
  readonly title!: Readonly<Record<string, string>>;

  @ApiProperty(perLocale('One or two sentences per language'))
  readonly text!: Readonly<Record<string, string>>;
}

export class PageItemInputDto {
  @ApiProperty({ enum: PAGE_ICONS, enumName: 'PageIcon' })
  @IsIn(PAGE_ICONS)
  readonly icon!: PageIconName;

  @ApiProperty(
    perLocale(
      `Needed in the practice's default language, at most ${String(ITEM_TITLE_MAX)} characters`,
    ),
  )
  @IsObject()
  readonly title!: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional(perLocale(`At most ${String(ITEM_TEXT_MAX)} characters per language`))
  @IfGiven()
  @IsObject()
  readonly text?: Readonly<Record<string, unknown>>;
}

/** The public page as practice management sets it (W20, BR-22), and what it still needs. */
export class PracticePageSettingsDto {
  @ApiProperty({ description: 'Whether visitors see the page, and patients book online' })
  readonly published!: boolean;

  @ApiProperty({
    enum: LEGAL_LINKS,
    isArray: true,
    description: 'The legal pages this market asks for before the page is public',
  })
  readonly requiredLinks!: readonly LegalLink[];

  @ApiProperty(perLocale("The sentence below the practice's name, per language"))
  readonly tagline!: Readonly<Record<string, string>>;

  @ApiProperty(perLocale('What the practice says about itself, in paragraphs, per language'))
  readonly about!: Readonly<Record<string, string>>;

  @ApiProperty({ type: [PageItemDto], description: 'What the practice stands for, beside about' })
  readonly highlights!: readonly PageItemDto[];

  @ApiProperty(perLocale('How to find the practice, per language'))
  readonly directions!: Readonly<Record<string, string>>;

  @ApiProperty({ type: [PageItemDto], description: 'What to know before a visit' })
  readonly visitNotes!: readonly PageItemDto[];

  @ApiProperty({ description: 'While hidden, patients cannot book online' })
  readonly showServices!: boolean;

  @ApiProperty()
  readonly showOpeningHours!: boolean;

  @ApiProperty({ description: 'Only doctors who agreed are on the page (BR-24)' })
  readonly showTeam!: boolean;

  @ApiProperty({ description: 'The directions and the notes for a visit' })
  readonly showDirections!: boolean;

  @ApiProperty({ type: String, nullable: true, example: 'https://al-noor.example/privacy' })
  readonly privacyPolicyUrl!: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  readonly legalNoticeUrl!: string | null;

  @ApiProperty({ enum: LOCALES, isArray: true, description: 'The languages to write texts in' })
  readonly locales!: readonly string[];

  @ApiProperty({ enum: LOCALES })
  readonly defaultLocale!: string;
}

/** A change of the page: what is left out stays. Publishing is an operation of its own. */
export class PracticePagePatchDto {
  @ApiPropertyOptional(perLocale(`One line of at most ${String(TAGLINE_MAX)} characters each`))
  @IfGiven()
  @IsObject()
  readonly tagline?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional(perLocale(`At most ${String(ABOUT_MAX)} characters per language`))
  @IfGiven()
  @IsObject()
  readonly about?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional({
    type: [PageItemInputDto],
    maxItems: HIGHLIGHTS_MAX,
    description: 'Replaces the whole list, in the order the page shows it',
  })
  @IfGiven()
  @IsArray()
  @ArrayMaxSize(HIGHLIGHTS_MAX)
  @ValidateNested({ each: true })
  @Type(() => PageItemInputDto)
  readonly highlights?: readonly PageItemInputDto[];

  @ApiPropertyOptional(perLocale(`At most ${String(DIRECTIONS_MAX)} characters per language`))
  @IfGiven()
  @IsObject()
  readonly directions?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional({
    type: [PageItemInputDto],
    maxItems: VISIT_NOTES_MAX,
    description: 'Replaces the whole list, in the order the page shows it',
  })
  @IfGiven()
  @IsArray()
  @ArrayMaxSize(VISIT_NOTES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PageItemInputDto)
  readonly visitNotes?: readonly PageItemInputDto[];

  @ApiPropertyOptional()
  @IfGiven()
  @IsBoolean()
  readonly showServices?: boolean;

  @ApiPropertyOptional()
  @IfGiven()
  @IsBoolean()
  readonly showOpeningHours?: boolean;

  @ApiPropertyOptional()
  @IfGiven()
  @IsBoolean()
  readonly showTeam?: boolean;

  @ApiPropertyOptional()
  @IfGiven()
  @IsBoolean()
  readonly showDirections?: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: LINK_MAX,
    description: 'https only; a public page keeps the ones it needs',
  })
  @IfGivenOrNone()
  @IsString()
  @MaxLength(RAW_MAX)
  readonly privacyPolicyUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: LINK_MAX })
  @IfGivenOrNone()
  @IsString()
  @MaxLength(RAW_MAX)
  readonly legalNoticeUrl?: string | null;
}

export class PublicationDto {
  @ApiProperty({
    description:
      'True makes the page public; false answers 404 on the next request, and appointments stay',
  })
  @IsBoolean()
  readonly published!: boolean;
}

/** The practice's colours and letters (W19, BR-23). */
export class PracticeThemeDto {
  @ApiProperty({ enum: THEME_PRESETS })
  readonly preset!: ThemePresetName;

  @ApiProperty({ type: String, nullable: true, example: null })
  readonly customColor!: string | null;

  @ApiProperty({ type: [String], description: 'Empty, or the 11 steps of an own colour' })
  readonly scale!: readonly string[];

  @ApiProperty({ description: 'The own colour was made darker so that text on it can be read' })
  readonly adjusted!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The own letters beside the name; null: the first letters of the name',
    example: 'AN',
  })
  readonly initials!: string | null;
}

/** A change of the colours: what is left out stays. The server makes the scale of an own colour. */
export class PracticeThemePatchDto {
  @ApiPropertyOptional({ enum: THEME_PRESETS })
  @IfGiven()
  @IsIn(THEME_PRESETS)
  readonly preset?: ThemePresetName;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    pattern: HEX_COLOR.source,
    description: 'Only with the preset CUSTOM, which needs one',
  })
  @IfGivenOrNone()
  @IsString()
  @Matches(HEX_COLOR)
  readonly customColor?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'One or two letters or digits; null or empty: the first letters of the name',
  })
  @IfGivenOrNone()
  @IsString()
  @MaxLength(RAW_MAX)
  readonly initials?: string | null;
}
