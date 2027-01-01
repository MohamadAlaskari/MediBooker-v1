import { ApiProperty, ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { CursorQueryDto } from '../../common/http/cursor-page.js';
import type { StaffRole } from '../../generated/practice/enums.js';
import { STAFF_ROLES } from '../staff/staff-roles.js';
import {
  AUDIT_CATEGORIES,
  AUDIT_SUBJECT_KINDS,
  type AuditCategory,
  type AuditSubjectKind,
  MAX_AUDIT_DAYS,
} from './domain/audit-log.rules.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Who wrote a row: a member of the team, someone from support during an access (M03 part 3b), a
 * patient with their own account, or an operator.
 */
export const AUDIT_PERSON_KINDS = ['MEMBER', 'SUPPORT', 'PATIENT', 'OPERATOR', 'UNKNOWN'] as const;
export type AuditPersonKind = (typeof AUDIT_PERSON_KINDS)[number];

/**
 * What W18 narrows the log to (D18): days, a person of the team, a patient and a group of actions.
 * The body of a POST that only reads, as W5's: which patient someone looks up stays out of every URL.
 */
export class AuditLogFilterDto {
  @ApiPropertyOptional({
    format: 'date',
    pattern: ISO_DATE.source,
    description: "The first day, on the practice's calendar; left out, six days before the last",
  })
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE)
  readonly from?: string;

  @ApiPropertyOptional({
    format: 'date',
    pattern: ISO_DATE.source,
    description: `The last day, included; left out, today. At most ${String(MAX_AUDIT_DAYS)} days`,
  })
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE)
  readonly to?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'A membership of the team (W15): what this person did',
  })
  @IsOptional()
  @IsUUID('all')
  readonly personId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'A patient: what happened to them and to their appointments',
  })
  @IsOptional()
  @IsUUID('all')
  readonly patientId?: string;

  @ApiPropertyOptional({
    description: 'True: only what people from support did, whoever they were (M03 part 3b)',
  })
  @IsOptional()
  @IsBoolean()
  readonly support?: boolean;

  @ApiPropertyOptional({ enum: AUDIT_CATEGORIES, description: 'A group of actions' })
  @IsOptional()
  @IsIn(AUDIT_CATEGORIES)
  readonly category?: AuditCategory;
}

export class AuditLogSearchDto extends IntersectionType(CursorQueryDto, AuditLogFilterDto) {}

/** Who wrote a row, as W18 names them; an operator's name stays in the log. */
export class AuditPersonDto {
  @ApiProperty({ enum: AUDIT_PERSON_KINDS })
  readonly kind!: AuditPersonKind;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'For a member, and for support',
  })
  readonly membershipId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'For a patient' })
  readonly patientId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'First and last name, when the account or the patient has them',
  })
  readonly name!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The address of a member or of someone from support',
  })
  readonly email!: string | null;

  @ApiProperty({
    enum: STAFF_ROLES,
    nullable: true,
    description: "A member's base role today; the log itself says when it changed",
  })
  readonly role!: StaffRole | null;

  @ApiProperty({ description: 'Whether a member has practice management today' })
  readonly managesPractice!: boolean;
}

/** What a row happened to; never what a visit was for (D18: no clinical content). */
export class AuditSubjectDto {
  @ApiProperty({ enum: AUDIT_SUBJECT_KINDS })
  readonly kind!: AuditSubjectKind;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  readonly id!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The name of the patient, the team member or the doctor, or an invitation's address",
  })
  readonly name!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The patient it concerns: the patient, or the patient of the appointment',
  })
  readonly patientId!: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: "An appointment's start",
  })
  readonly startsAt!: string | null;
}

export class AuditEventDto {
  @ApiProperty({ format: 'uuid' })
  readonly id!: string;

  @ApiProperty({ format: 'date-time' })
  readonly at!: string;

  @ApiProperty({ description: 'A constant such as appointment.cancel_by_practice' })
  readonly action!: string;

  @ApiProperty({ enum: AUDIT_CATEGORIES, nullable: true })
  readonly category!: AuditCategory | null;

  @ApiProperty({
    description: 'Marked as support: done under a support access, or a step of one',
  })
  readonly support!: boolean;

  @ApiProperty({ type: AuditPersonDto })
  readonly actor!: AuditPersonDto;

  @ApiProperty({ type: AuditSubjectDto })
  readonly subject!: AuditSubjectDto;
}

export class AuditPageDto {
  @ApiProperty({ type: [AuditEventDto], description: 'Newest first' })
  readonly items!: readonly AuditEventDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Null on the last page' })
  readonly nextCursor!: string | null;

  @ApiProperty({ format: 'date' })
  readonly from!: string;

  @ApiProperty({ format: 'date' })
  readonly to!: string;

  @ApiProperty({ format: 'date', description: "Today on the practice's calendar" })
  readonly today!: string;

  @ApiProperty({ description: "The practice's IANA time zone, in which to show the times" })
  readonly timeZone!: string;

  @ApiProperty({ description: "The practice's digits, for showing the times" })
  readonly numberingSystem!: string;

  @ApiProperty({ description: "The practice's hour cycle, for showing the times" })
  readonly hourCycle!: string;
}

/**
 * A row of the export for the data protection officer (D18): who, by name, and what, by ids. A
 * patient is named by id only, so that a file that leaves the practice is no list of its patients.
 */
export class AuditExportRowDto {
  @ApiProperty({ format: 'uuid' })
  readonly id!: string;

  @ApiProperty({ format: 'date-time' })
  readonly at!: string;

  @ApiProperty()
  readonly action!: string;

  @ApiProperty({ enum: AUDIT_CATEGORIES, nullable: true })
  readonly category!: AuditCategory | null;

  @ApiProperty({
    description: 'Marked as support: done under a support access, or a step of one',
  })
  readonly support!: boolean;

  @ApiProperty({ enum: AUDIT_PERSON_KINDS })
  readonly actorKind!: AuditPersonKind;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  readonly actorMembershipId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The name of a member or of someone from support; null otherwise',
  })
  readonly actorName!: string | null;

  @ApiProperty({ enum: AUDIT_SUBJECT_KINDS })
  readonly subjectKind!: AuditSubjectKind;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  readonly subjectId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  readonly patientId!: string | null;
}

export class AuditExportDto {
  @ApiProperty({ type: [AuditExportRowDto], description: 'Newest first' })
  readonly items!: readonly AuditExportRowDto[];

  @ApiProperty({ format: 'date' })
  readonly from!: string;

  @ApiProperty({ format: 'date' })
  readonly to!: string;

  @ApiProperty({ description: "The practice's IANA time zone" })
  readonly timeZone!: string;
}
