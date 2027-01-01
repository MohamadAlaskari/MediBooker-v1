import { LOCALES } from '@medibooker/i18n';
import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { SupportArea } from '../../generated/practice/enums.js';
import { NOTE_TEXT } from '../appointments/appointments.dto.js';
import { MAX_EMAIL_LENGTH, NEW_ACCOUNT_EMAIL } from '../auth/auth.dto.js';
import { SetupDisplayDto } from '../practice-setup/practice-setup.dto.js';
import {
  MAX_REASON_LENGTH,
  MAX_SUPPORT_HOURS,
  SUPPORT_GRANT_STATES,
  type SupportGrantState,
} from './domain/support-access.rules.js';
import { SUPPORT_AREAS } from './staff.dto.js';

/**
 * A temporary access for someone from support (W25, ADR 0005 §9.4): the address they accept with, why,
 * what it opens and for how long. No role to choose: support never manages the practice and is never
 * a doctor.
 */
export class GrantSupportAccessDto {
  @ApiProperty({
    format: 'email',
    maxLength: MAX_EMAIL_LENGTH,
    pattern: NEW_ACCOUNT_EMAIL.source,
    description: 'The address the invitation goes to; the person accepts signed in with it',
  })
  @IsEmail()
  @Matches(NEW_ACCOUNT_EMAIL)
  @MaxLength(MAX_EMAIL_LENGTH)
  readonly email!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: MAX_REASON_LENGTH,
    pattern: NOTE_TEXT.source,
    description:
      'What it is about, for practice management only: in no e-mail and not in the audit log. It names no patient; stored encrypted, never logged',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_REASON_LENGTH)
  @Matches(NOTE_TEXT)
  readonly reason!: string;

  @ApiProperty({
    enum: SUPPORT_AREAS,
    enumName: 'SupportArea',
    isArray: true,
    minItems: 1,
    description:
      'SETTINGS: services, opening hours, the practice page and the settings, without patient data. DESK: as the practice team, without clinical notes',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SUPPORT_AREAS.length)
  @ArrayUnique()
  @IsIn(SUPPORT_AREAS, { each: true })
  readonly areas!: readonly SupportArea[];

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: MAX_SUPPORT_HOURS,
    description:
      'Hours from now until it ends, accepted or not; at most the `maxHours` of the list',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_SUPPORT_HOURS)
  readonly hours!: number;

  @ApiProperty({ enum: LOCALES, description: 'The language of the e-mail' })
  @IsIn(LOCALES)
  readonly locale!: string;
}

/** One support access with its history, as practice management sees it in W15. */
export class SupportGrantDto {
  @ApiProperty({ format: 'uuid' })
  readonly id!: string;

  @ApiProperty({ format: 'email' })
  readonly email!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'First and last name of the account that accepted it, when it has them',
  })
  readonly name!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'What it is about, as practice management wrote it; null when it cannot be opened any more',
  })
  readonly reason!: string | null;

  @ApiProperty({ enum: SUPPORT_AREAS, enumName: 'SupportArea', isArray: true })
  readonly areas!: readonly SupportArea[];

  @ApiProperty({
    enum: SUPPORT_GRANT_STATES,
    enumName: 'SupportGrantState',
    description: 'INVITED: not accepted yet; ENDED: ended, withdrawn or run out',
  })
  readonly state!: SupportGrantState;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who granted it: the name, or the address without one; null for a deleted account',
  })
  readonly grantedBy!: string | null;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  readonly acceptedAt!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The membership in the list of the team while it is ACTIVE; null otherwise',
  })
  readonly membershipId!: string | null;

  @ApiProperty({ format: 'date-time', description: 'When it ends by itself, accepted or not' })
  readonly endsAt!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When it was over, before its time or at it; null while it is not',
  })
  readonly endedAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Who ended or withdrew it before its time; null when it ran out by itself',
  })
  readonly endedBy!: string | null;

  @ApiProperty({ description: 'Its e-mail may be sent once more' })
  readonly canResend!: boolean;
}

/** The support accesses of the practice, and what the form of a new one needs. */
export class SupportAccessDto extends SetupDisplayDto {
  @ApiProperty({
    description:
      'Whether this installation allows support access at all; without it nothing is granted and no access works',
  })
  readonly enabled!: boolean;

  @ApiProperty({ type: 'integer', description: 'The longest access it allows, in hours' })
  readonly maxHours!: number;

  @ApiProperty({ type: [SupportGrantDto], description: 'Newest first, with those that are over' })
  readonly grants!: readonly SupportGrantDto[];

  @ApiProperty({ type: [String], description: "The practice's languages, for the e-mail's" })
  readonly locales!: readonly string[];
}
