import { ApiProperty, ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsString, IsUUID, Matches, Max, Min } from 'class-validator';
import { CursorQueryDto } from '../../common/http/cursor-page.js';
import { IfGiven } from '../../common/http/if-given.decorator.js';
import type { StaffRole } from '../../generated/practice/enums.js';
import { STAFF_ROLES } from '../staff/staff-roles.js';
import {
  AUDIT_CATEGORIES,
  AUDIT_HIGHLIGHTS,
  AUDIT_SUBJECT_KINDS,
  type AuditCategory,
  type AuditHighlight,
  type AuditSubjectKind,
  MAX_AUDIT_DAYS,
} from './domain/audit-log.rules.js';
import {
  HOURS_MARGIN_MINUTES,
  SUMMARY_UNITS,
  type SummaryUnit,
} from './domain/audit-summary.rules.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Who wrote a row: a member of the team, someone from support during an access (M03 part 3b), a
 * patient with their own account, or an operator.
 */
export const AUDIT_PERSON_KINDS = ['MEMBER', 'SUPPORT', 'PATIENT', 'OPERATOR', 'UNKNOWN'] as const;
export type AuditPersonKind = (typeof AUDIT_PERSON_KINDS)[number];

const LAST_HOUR = 23;

/**
 * What the figures and diagrams above the log are narrowed to (M03 part 3c). Not to a person of the
 * team: the log protects the patients' data and does not measure anyone's work (RT-106).
 */
export class AuditSummaryFilterDto {
  @ApiPropertyOptional({
    format: 'date',
    pattern: ISO_DATE.source,
    description: "The first day, on the practice's calendar; left out, six days before the last",
  })
  @IfGiven()
  @IsString()
  @Matches(ISO_DATE)
  readonly from?: string;

  @ApiPropertyOptional({
    format: 'date',
    pattern: ISO_DATE.source,
    description: `The last day, included; left out, today. At most ${String(MAX_AUDIT_DAYS)} days`,
  })
  @IfGiven()
  @IsString()
  @Matches(ISO_DATE)
  readonly to?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'A patient: what happened to them and to their appointments',
  })
  @IfGiven()
  @IsUUID('all')
  readonly patientId?: string;

  @ApiPropertyOptional({
    description: 'True: only what people from support did, whoever they were (M03 part 3b)',
  })
  @IfGiven()
  @IsBoolean()
  readonly support?: boolean;

  @ApiPropertyOptional({ enum: AUDIT_CATEGORIES, description: 'A group of actions' })
  @IfGiven()
  @IsIn(AUDIT_CATEGORIES)
  readonly category?: AuditCategory;

  @ApiPropertyOptional({
    enum: AUDIT_HIGHLIGHTS,
    description:
      `The entries of one figure of the summary: patients' data opened, exports, or what the team ` +
      `did more than ${String(HOURS_MARGIN_MINUTES)} minutes before or after the opening hours`,
  })
  @IfGiven()
  @IsIn(AUDIT_HIGHLIGHTS)
  readonly highlight?: AuditHighlight;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: LAST_HOUR,
    description: "One hour of every day, on the practice's clock: 22 is 22:00 to 23:00",
  })
  @IfGiven()
  @IsInt()
  @Min(0)
  @Max(LAST_HOUR)
  readonly hour?: number;
}

/**
 * What W18 narrows the log to (D18): days, a person of the team, a patient, a group of actions, and
 * what the summary counts. The body of a POST that only reads, as W5's: which patient someone looks
 * up stays out of every URL.
 */
export class AuditLogFilterDto extends AuditSummaryFilterDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'A membership of the team (W15): what this person did; never with a highlight or an hour',
  })
  @IfGiven()
  @IsUUID('all')
  readonly personId?: string;

  @ApiPropertyOptional({
    description:
      'True: without what a list showed (appointment.list, patient.list), by far the most entries',
  })
  @IfGiven()
  @IsBoolean()
  readonly withoutLists?: boolean;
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

/** A column over time: how many entries its days hold. */
export class AuditSpanDto {
  @ApiProperty({ format: 'date' })
  readonly from!: string;

  @ApiProperty({ format: 'date', description: 'Included' })
  readonly to!: string;

  @ApiProperty({ type: 'integer' })
  readonly count!: number;
}

export class AuditGroupCountDto {
  @ApiProperty({
    enum: AUDIT_CATEGORIES,
    nullable: true,
    description: 'Null for actions of no group, only if there are any',
  })
  readonly category!: AuditCategory | null;

  @ApiProperty({ type: 'integer' })
  readonly count!: number;
}

export class AuditRecordsOpenedDto {
  @ApiProperty({
    type: 'integer',
    description: 'How many different patients: their record, or one of their appointments',
  })
  readonly patients!: number;

  @ApiProperty({ type: 'integer', description: 'How often one of both was opened' })
  readonly times!: number;

  @ApiProperty({ type: 'integer', description: 'How many patients the practice has' })
  readonly ofPatients!: number;
}

export class AuditOpenHoursDto {
  @ApiProperty({ description: 'HH:MM' })
  readonly opensAt!: string;

  @ApiProperty({ description: 'HH:MM; 24:00 is the end of the day' })
  readonly closesAt!: string;
}

/**
 * The audit log in figures (M03 part 3c, W18), and nothing about one person of the team. What lists
 * showed counts only for support and outside the opening hours. Every part leaves its own filter out
 * and says what choosing it would show: the figures the highlight, the groups the group, the hours
 * the hour.
 */
export class AuditSummaryDto {
  @ApiProperty({ format: 'date' })
  readonly from!: string;

  @ApiProperty({ format: 'date' })
  readonly to!: string;

  @ApiProperty({ format: 'date', description: "Today on the practice's calendar" })
  readonly today!: string;

  @ApiProperty({
    type: 'integer',
    description:
      'The entries of every filter together, as the diagrams count them: with what lists showed ' +
      'only for support and for the highlight OUTSIDE_HOURS',
  })
  readonly total!: number;

  @ApiProperty({
    enum: SUMMARY_UNITS,
    description: 'What a column over time stands for: up to 31 days a day, up to 92 a week',
  })
  readonly unit!: SummaryUnit;

  @ApiProperty({
    type: [AuditSpanDto],
    description:
      'The oldest first, together all the days; the first may be shorter than the others',
  })
  readonly overTime!: readonly AuditSpanDto[];

  @ApiProperty({
    type: 'array',
    items: { type: 'integer' },
    minItems: 24,
    maxItems: 24,
    description: "Per hour of the day on the practice's clock, from 00:00 on, over all the days",
  })
  readonly byHour!: readonly number[];

  @ApiProperty({ type: [AuditGroupCountDto] })
  readonly groups!: readonly AuditGroupCountDto[];

  @ApiProperty({ type: AuditRecordsOpenedDto })
  readonly recordsOpened!: AuditRecordsOpenedDto;

  @ApiProperty({
    type: 'integer',
    description: "Files that left the practice: a patient's copy (Art. 15), and this log",
  })
  readonly exports!: number;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description:
      `What the team did more than ${String(HOURS_MARGIN_MINUTES)} minutes before or after the ` +
      `opening hours as they are now, without what lists showed; null while the practice has ` +
      `entered none`,
  })
  readonly outsideHours!: number | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'The names that lists showed the team outside the same hours',
  })
  readonly outsideHoursInLists!: number | null;

  @ApiProperty({
    type: 'integer',
    description: 'What people from support did (M03 part 3b), also what lists showed them',
  })
  readonly support!: number;

  @ApiProperty({
    type: [AuditOpenHoursDto],
    description:
      'The times of the day at which it is open on any of these days: two for hours past ' +
      'midnight, none when it was closed on all of them',
  })
  readonly openHours!: readonly AuditOpenHoursDto[];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the opening hours or a special day last changed since the first of these days, all ' +
      'of which are measured by the hours as they are now; null when they did not',
  })
  readonly hoursChangedAt!: string | null;

  @ApiProperty({ description: "The practice's IANA time zone" })
  readonly timeZone!: string;

  @ApiProperty({ description: "The practice's digits, for showing the times" })
  readonly numberingSystem!: string;

  @ApiProperty({ description: "The practice's hour cycle, for showing the times" })
  readonly hourCycle!: string;
}
