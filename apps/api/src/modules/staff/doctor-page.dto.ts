import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { LINE_TEXT } from '../practice-setup/domain/practice-setup.rules.js';
import {
  CAREER_MAX,
  CAREER_PERIOD_MAX,
  CAREER_TITLE_MAX,
  DOCTOR_ABOUT_MAX,
  DOCTOR_PAGE_STATES,
  type DoctorPageState,
  FOCUS_AREA_MAX,
  FOCUS_AREAS_MAX,
} from './domain/doctor-page.rules.js';

const TEXTS = { type: 'object', additionalProperties: { type: 'string' } } as const;

const PERIOD = {
  type: String,
  nullable: true,
  maxLength: CAREER_PERIOD_MAX,
  example: '2012 – 2018',
} as const;

const REVISION =
  "Counts the changes of the page and of the doctor's name; a change or an agreement names the one it saw";

/** A step of a doctor's career. */
export class CareerStepDto {
  @ApiProperty({ ...PERIOD })
  readonly period!: string | null;

  @ApiProperty({ ...TEXTS, description: 'Per language' })
  readonly title!: Readonly<Record<string, string>>;
}

/** The page about a doctor (M01 part 2, BR-24), and whether the person agreed to it as it is. */
export class DoctorPageDto {
  @ApiProperty({ ...TEXTS, description: 'What the page says about the person, per language' })
  readonly about!: Readonly<Record<string, string>>;

  @ApiProperty({
    type: 'array',
    items: { ...TEXTS },
    description: 'Focus areas, each per language',
  })
  readonly focusAreas!: readonly Readonly<Record<string, string>>[];

  @ApiProperty({ type: [CareerStepDto], description: 'Training and career, in the order shown' })
  readonly career!: readonly CareerStepDto[];

  @ApiProperty({ type: 'integer', minimum: 0, description: REVISION })
  readonly revision!: number;

  @ApiProperty({
    enum: DOCTOR_PAGE_STATES,
    enumName: 'DoctorPageState',
    description: 'NONE: nothing written; WAITING: not public until the doctor agrees to it',
  })
  readonly state!: DoctorPageState;
}

export class CareerStepInputDto {
  @ApiPropertyOptional({ ...PERIOD })
  @ValidateIf(({ period }: CareerStepInputDto) => period !== undefined && period !== null)
  @IsString()
  @MaxLength(CAREER_PERIOD_MAX)
  @Matches(LINE_TEXT)
  readonly period?: string | null;

  @ApiProperty({
    ...TEXTS,
    description: `Needed in the practice's default language, at most ${String(CAREER_TITLE_MAX)} characters`,
  })
  @IsObject()
  readonly title!: Readonly<Record<string, unknown>>;
}

/** The whole page as it should be: what it leaves out is no longer on it. */
export class DoctorPageInputDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: `${REVISION}: CONFLICT when somebody changed it since`,
  })
  @IsInt()
  @Min(0)
  readonly revision!: number;

  @ApiProperty({
    ...TEXTS,
    description: `At most ${String(DOCTOR_ABOUT_MAX)} characters per language, in paragraphs`,
  })
  @IsObject()
  readonly about!: Readonly<Record<string, unknown>>;

  @ApiProperty({
    type: 'array',
    items: { ...TEXTS },
    maxItems: FOCUS_AREAS_MAX,
    description: `Each needed in the practice's default language, at most ${String(FOCUS_AREA_MAX)} characters`,
  })
  @IsArray()
  @ArrayMaxSize(FOCUS_AREAS_MAX)
  @IsObject({ each: true })
  readonly focusAreas!: readonly Readonly<Record<string, unknown>>[];

  @ApiProperty({ type: [CareerStepInputDto], maxItems: CAREER_MAX })
  @IsArray()
  @ArrayMaxSize(CAREER_MAX)
  @ValidateNested({ each: true })
  @Type(() => CareerStepInputDto)
  readonly career!: readonly CareerStepInputDto[];
}
