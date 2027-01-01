import { ApiProperty } from '@nestjs/swagger';
import type { StaffCapability } from '../../common/tenancy/staff-capability.js';
import { type StaffRole, SupportArea } from '../../generated/practice/enums.js';
import { SetupDisplayDto } from '../practice-setup/practice-setup.dto.js';
import { STAFF_ROLES } from './staff-roles.js';

/** The capabilities of `staff-capability.ts` as the API names them. */
export const CAPABILITY_CODES = {
  member: 'MEMBER',
  team: 'TEAM',
  planning: 'PLANNING',
  hours: 'HOURS',
  settings: 'SETTINGS',
  management: 'MANAGEMENT',
} as const satisfies Readonly<Record<StaffCapability, string>>;

export type CapabilityCode = (typeof CAPABILITY_CODES)[StaffCapability];

/** What practice management can open for support (M03 part 3b). */
export const SUPPORT_AREAS: readonly SupportArea[] = Object.values(SupportArea);

/** A temporary support access, as the person who holds it sees it, and how to write its end. */
export class SupportStandingDto extends SetupDisplayDto {
  @ApiProperty({ format: 'date-time', description: 'From then on every request is a 404' })
  readonly endsAt!: string;

  @ApiProperty({ enum: SUPPORT_AREAS, enumName: 'SupportArea', isArray: true })
  readonly areas!: readonly SupportArea[];
}

export class MembershipDto {
  @ApiProperty({
    enum: STAFF_ROLES,
    description:
      'The base role (D17): STAFF is the practice team, DOCTOR a doctor; what each may do is in the domain skill',
  })
  readonly role!: StaffRole;

  @ApiProperty({
    description: 'Practice management (D17): services, the team, settings, exports, the audit log',
  })
  readonly managesPractice!: boolean;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The doctor this account is: a doctor changes only its own working hours (M04)',
  })
  readonly providerId!: string | null;

  @ApiProperty({
    enum: Object.values(CAPABILITY_CODES),
    enumName: 'StaffCapability',
    isArray: true,
    description:
      'What this membership may do, so that a client shows only what works. MEMBER: read the setup; TEAM: appointments and patients; PLANNING: every doctor’s schedule; HOURS: opening hours; SETTINGS: services, page, look and settings; MANAGEMENT: the team, exports, the audit log',
  })
  readonly capabilities!: readonly CapabilityCode[];

  @ApiProperty({
    type: SupportStandingDto,
    nullable: true,
    description: 'Only for someone from support whom practice management let in for a time',
  })
  readonly support!: SupportStandingDto | null;
}
