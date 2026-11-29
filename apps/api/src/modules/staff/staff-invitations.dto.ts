import { LOCALES } from '@medibooker/i18n';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { StaffRole } from '../../generated/practice/enums.js';
import { MAX_EMAIL_LENGTH, NEW_ACCOUNT_EMAIL } from '../auth/auth.dto.js';
import { MAX_PASSWORD_LENGTH } from '../auth/domain/password-policy.js';
import { SetupDisplayDto } from '../practice-setup/practice-setup.dto.js';
import { STAFF_ROLES } from './staff-roles.js';
import { TeamDoctorDto } from './team.dto.js';

/** A derived token is 43 characters of base64url; anything up to this length is only looked up. */
const MAX_TOKEN_LENGTH = 128;

/**
 * An invitation to the team (W16, D17): the address the person accepts with, the base role,
 * practice management and for a doctor the doctor, and the language of the e-mail. No name: the
 * person's account brings its own.
 */
export class CreateStaffInvitationDto {
  @ApiProperty({
    format: 'email',
    maxLength: MAX_EMAIL_LENGTH,
    pattern: NEW_ACCOUNT_EMAIL.source,
    description: 'The address it goes to; the person accepts signed in with it',
  })
  @IsEmail()
  @Matches(NEW_ACCOUNT_EMAIL)
  @MaxLength(MAX_EMAIL_LENGTH)
  readonly email!: string;

  @ApiProperty({ enum: STAFF_ROLES, description: 'The base role: STAFF the practice team' })
  @IsIn(STAFF_ROLES)
  readonly role!: StaffRole;

  @ApiProperty({ description: 'Practice management (D17) from the start' })
  @IsBoolean()
  readonly managesPractice!: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    description:
      'Only with DOCTOR: the doctor the account will be, one that no account is yet; without it the doctor is linked later',
  })
  @IsOptional()
  @IsUUID()
  readonly providerId?: string;

  @ApiProperty({ enum: LOCALES, description: 'The language of the e-mail' })
  @IsIn(LOCALES)
  readonly locale!: string;
}

/** An open invitation, as practice management sees it in W15. */
export class StaffInvitationDto {
  @ApiProperty({ format: 'uuid' })
  readonly id!: string;

  @ApiProperty({ format: 'email' })
  readonly email!: string;

  @ApiProperty({ enum: STAFF_ROLES })
  readonly role!: StaffRole;

  @ApiProperty({ description: 'Practice management (D17) from the start' })
  readonly managesPractice!: boolean;

  @ApiProperty({
    type: TeamDoctorDto,
    nullable: true,
    description: 'The doctor the account will be',
  })
  readonly doctor!: TeamDoctorDto | null;

  @ApiProperty({ enum: LOCALES, description: 'The language of its e-mail' })
  readonly locale!: string;

  @ApiProperty({ format: 'date-time', description: 'When practice management invited' })
  readonly createdAt!: string;

  @ApiProperty({ format: 'date-time', description: 'When its link stops working' })
  readonly expiresAt!: string;

  @ApiProperty({ description: 'Its link ran out: send it again, or withdraw it' })
  readonly expired!: boolean;

  @ApiProperty({ description: 'It may be sent once more' })
  readonly canResend!: boolean;
}

/** The open invitations, and how the practice writes their dates (03 §8). */
export class StaffInvitationsDto extends SetupDisplayDto {
  @ApiProperty({
    type: [StaffInvitationDto],
    description: 'Open invitations, newest first: neither accepted nor withdrawn, also run out',
  })
  readonly invitations!: readonly StaffInvitationDto[];

  @ApiProperty({ type: [String], description: "The practice's languages, for the e-mail's" })
  readonly locales!: readonly string[];
}

/**
 * The token of the e-mail's link (E09), which travels in the fragment and then in this body, and the
 * password of the signed-in account: the link proves the mailbox, the password who signed up.
 */
export class AcceptStaffInvitationDto {
  @ApiProperty({ minLength: 1, maxLength: MAX_TOKEN_LENGTH })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TOKEN_LENGTH)
  readonly token!: string;

  @ApiProperty({ maxLength: MAX_PASSWORD_LENGTH, description: 'The password of this account' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH)
  readonly password!: string;
}
