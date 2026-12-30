import { DOCTOR_PHOTO_CONSENT_VERSION, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { ApiProperty, type ApiPropertyOptions, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { DoctorPhotoDto } from '../pictures/picture.dto.js';
import { LINE_TEXT } from '../practice-setup/domain/practice-setup.rules.js';
import { DoctorPageDto } from './doctor-page.dto.js';
import { DOCTOR_PAGE_STATES, type DoctorPageState } from './domain/doctor-page.rules.js';
import {
  DOCTOR_NAME_MAX,
  DOCTOR_TITLE_MAX,
  LANGUAGE_CODE,
  MAX_LANGUAGES,
  SPECIALTY_MAX,
} from './domain/doctor-profile.rules.js';

const perLocale = (description: string) =>
  ({
    type: 'object',
    additionalProperties: { type: 'string' },
    description,
  }) as const;

const LANGUAGES: ApiPropertyOptions = {
  type: [String],
  maxItems: MAX_LANGUAGES,
  uniqueItems: true,
  description: 'ISO 639 codes of the languages the doctor speaks, for example ar and en',
  example: ['ar', 'en'],
};

/** A doctor of the practice as practice management keeps the profile (M03 part 2b, BR-24). */
export class DoctorProfileDto {
  @ApiProperty({ format: 'uuid' })
  readonly id!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Dr.' })
  readonly title!: string | null;

  @ApiProperty()
  readonly firstName!: string;

  @ApiProperty()
  readonly lastName!: string;

  @ApiProperty(perLocale('Per language of the practice; a language without one is left out'))
  readonly specialty!: Readonly<Record<string, string>>;

  @ApiProperty({ ...LANGUAGES })
  readonly languages!: readonly string[];

  @ApiProperty({ description: 'Practice management hid the profile from the page' })
  readonly hidden!: boolean;

  @ApiProperty({
    description:
      "The person's own consent to the listing on the practice's page is in force; only the person gives or withdraws it (BR-24)",
  })
  readonly consent!: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The membership whose account is this doctor; null when none is',
  })
  readonly membershipId!: string | null;

  @ApiProperty({
    enum: DOCTOR_PAGE_STATES,
    enumName: 'DoctorPageState',
    description:
      'The page about the doctor: none, one the doctor has yet to agree to, or one the doctor agreed to as it is',
  })
  readonly page!: DoctorPageState;

  @ApiProperty({ type: DoctorPhotoDto })
  readonly photo!: DoctorPhotoDto;
}

export class DoctorProfilesDto {
  @ApiProperty({ type: [DoctorProfileDto] })
  readonly doctors!: readonly DoctorProfileDto[];

  @ApiProperty({
    description:
      'Whether this installation can take files at all: false until it has a file storage',
  })
  readonly uploads!: boolean;

  @ApiProperty({ type: [String], description: 'The languages the practice writes texts in' })
  readonly locales!: readonly string[];

  @ApiProperty({
    description: 'The language people of another one read until a text is translated',
  })
  readonly defaultLocale!: string;
}

/** A new doctor's profile; nobody but the person consents to its listing (BR-24). */
export class DoctorProfileInputDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: DOCTOR_TITLE_MAX })
  @IsOptional()
  @ValidateIf(({ title }: DoctorProfileInputDto) => title !== null)
  @IsString()
  @MaxLength(DOCTOR_TITLE_MAX)
  @Matches(LINE_TEXT)
  readonly title?: string | null;

  @ApiProperty({ maxLength: DOCTOR_NAME_MAX })
  @IsString()
  @MaxLength(DOCTOR_NAME_MAX)
  @Matches(LINE_TEXT)
  readonly firstName!: string;

  @ApiProperty({ maxLength: DOCTOR_NAME_MAX })
  @IsString()
  @MaxLength(DOCTOR_NAME_MAX)
  @Matches(LINE_TEXT)
  readonly lastName!: string;

  @ApiPropertyOptional({
    ...perLocale(`At most ${String(SPECIALTY_MAX)} characters per language of the practice`),
    example: { ar: 'طب عام', en: 'General practice' },
  })
  @IsOptional()
  @IsObject()
  readonly specialty?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional({ ...LANGUAGES })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LANGUAGES)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(LANGUAGE_CODE, { each: true })
  readonly languages?: readonly string[];
}

/**
 * A change of a profile: what is left out stays; `hidden` takes it off the page or back. Only the
 * title may be null; any other null is refused, not taken as left out (the review of M03 part 2b).
 */
export class DoctorProfilePatchDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: DOCTOR_TITLE_MAX })
  @IsOptional()
  @ValidateIf(({ title }: DoctorProfilePatchDto) => title !== null)
  @IsString()
  @MaxLength(DOCTOR_TITLE_MAX)
  @Matches(LINE_TEXT)
  readonly title?: string | null;

  @ApiPropertyOptional({ maxLength: DOCTOR_NAME_MAX })
  @ValidateIf(({ firstName }: DoctorProfilePatchDto) => firstName !== undefined)
  @IsString()
  @MaxLength(DOCTOR_NAME_MAX)
  @Matches(LINE_TEXT)
  readonly firstName?: string;

  @ApiPropertyOptional({ maxLength: DOCTOR_NAME_MAX })
  @ValidateIf(({ lastName }: DoctorProfilePatchDto) => lastName !== undefined)
  @IsString()
  @MaxLength(DOCTOR_NAME_MAX)
  @Matches(LINE_TEXT)
  readonly lastName?: string;

  @ApiPropertyOptional({
    ...perLocale(`At most ${String(SPECIALTY_MAX)} characters per language of the practice`),
  })
  @ValidateIf(({ specialty }: DoctorProfilePatchDto) => specialty !== undefined)
  @IsObject()
  readonly specialty?: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional({ ...LANGUAGES })
  @ValidateIf(({ languages }: DoctorProfilePatchDto) => languages !== undefined)
  @IsArray()
  @ArrayMaxSize(MAX_LANGUAGES)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(LANGUAGE_CODE, { each: true })
  readonly languages?: readonly string[];

  @ApiPropertyOptional({
    description:
      "True takes the profile off the practice's page whatever the person decided; false gives it back to the person's consent",
  })
  @ValidateIf(({ hidden }: DoctorProfilePatchDto) => hidden !== undefined)
  @IsBoolean()
  readonly hidden?: boolean;
}

/** The consent a person gave to the listing of their profile. */
export class PublicProfileConsentDto {
  @ApiProperty({ description: 'The version of the text agreed to' })
  readonly textVersion!: string;

  @ApiProperty({ format: 'date-time' })
  readonly givenAt!: string;
}

/** One's own profile as the practice's page would show it, and one's decision (BR-24). */
export class MyPublicProfileDto {
  @ApiProperty({ format: 'uuid', description: 'The doctor this account is: a decision names it' })
  readonly doctorId!: string;

  @ApiProperty({ type: String, nullable: true })
  readonly title!: string | null;

  @ApiProperty()
  readonly firstName!: string;

  @ApiProperty()
  readonly lastName!: string;

  @ApiProperty(perLocale('Per language of the practice'))
  readonly specialty!: Readonly<Record<string, string>>;

  @ApiProperty({ ...LANGUAGES })
  readonly languages!: readonly string[];

  @ApiProperty({ type: PublicProfileConsentDto, nullable: true })
  readonly consent!: PublicProfileConsentDto | null;

  @ApiProperty({ description: 'Practice management hid the profile from the page' })
  readonly hidden!: boolean;

  @ApiProperty({ description: "The practice's page shows its team at all" })
  readonly teamShown!: boolean;

  @ApiProperty({ type: DoctorPageDto })
  readonly page!: DoctorPageDto;

  @ApiProperty({ type: DoctorPhotoDto })
  readonly photo!: DoctorPhotoDto;

  @ApiProperty({
    enum: [DOCTOR_PHOTO_CONSENT_VERSION],
    description: 'The version of the text about the photo that is shown now',
  })
  readonly photoTextVersion!: string;

  @ApiProperty({
    description:
      'Whether this installation can take files at all: false until it has a file storage',
  })
  readonly uploads!: boolean;

  @ApiProperty({ type: [String], description: 'The languages the practice writes texts in' })
  readonly locales!: readonly string[];

  @ApiProperty({
    description: 'The language people of another one read until a text is translated',
  })
  readonly defaultLocale!: string;

  @ApiProperty({
    enum: [PUBLIC_PROFILE_CONSENT_VERSION],
    description: 'The version of the text the page shows now: a consent is given to it',
  })
  readonly textVersion!: string;
}

/** The person's own decision: list my profile on the practice's page, or no longer. */
export class PublicProfileDecisionDto {
  @ApiProperty({ description: 'True: the page may list the profile; false: it no longer does' })
  @IsBoolean()
  readonly consent!: boolean;

  @ApiProperty({
    format: 'uuid',
    description:
      'The doctor whose profile the person saw (MyPublicProfileDto.doctorId); CONFLICT when the account is another doctor by now. Never who decides: that is the token',
  })
  @IsUUID()
  readonly doctorId!: string;

  @ApiPropertyOptional({
    enum: [PUBLIC_PROFILE_CONSENT_VERSION],
    description: 'With consent true: the version of the text the person read, the current one',
  })
  @ValidateIf(({ consent }: PublicProfileDecisionDto) => consent)
  @IsIn([PUBLIC_PROFILE_CONSENT_VERSION])
  readonly textVersion?: string;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description:
      'With consent true: the revision of the page about oneself the person read (DoctorPageDto.revision); CONFLICT when somebody changed it, or the name, since',
  })
  @ValidateIf(({ consent }: PublicProfileDecisionDto) => consent)
  @IsInt()
  @Min(0)
  readonly pageRevision?: number;
}
