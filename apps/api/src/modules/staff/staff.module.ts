import { Module } from '@nestjs/common';
import { PlatformDatabaseModule } from '../../common/database/platform-database.module.js';
import { SecurityModule } from '../../common/security/security.module.js';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ObjectStorageModule } from '../storage/object-storage.module.js';
import { DoctorProfilesController, PublicProfileController } from './doctor-profiles.controller.js';
import { DoctorPages } from './doctor-pages.service.js';
import { DoctorProfiles } from './doctor-profiles.service.js';
import { PublicProfiles } from './public-profiles.service.js';
import { Memberships } from './memberships.service.js';
import { MembershipController } from './staff.controller.js';
import { StaffInvitationsController } from './staff-invitations.controller.js';
import { StaffInvitations } from './staff-invitations.service.js';
import { StaffRoles } from './staff-roles.js';
import { SupportAccessController } from './support-access.controller.js';
import { SupportAccessSweepJob } from './support-access-sweep.job.js';
import { SupportAccess } from './support-access.service.js';
import { TeamController } from './team.controller.js';
import { Team } from './team.service.js';

/**
 * The staff of a practice (A04): the own membership, the operator's role command, the team page of
 * practice management (M03 part 1, D17), its invitations (M03 part 2a, E09), and the doctors'
 * profiles with each person's own consent to the listing on the practice's page (part 2b, BR-24)
 * and to the page about them (M01 part 2), and temporary access for support (part 3b).
 */
@Module({
  imports: [
    AuthModule,
    PlatformDatabaseModule,
    SecurityModule,
    TenancyModule,
    NotificationsModule,
    ObjectStorageModule,
  ],
  controllers: [
    MembershipController,
    PublicProfileController,
    DoctorProfilesController,
    TeamController,
    StaffInvitationsController,
    SupportAccessController,
  ],
  providers: [
    StaffRoles,
    Memberships,
    Team,
    StaffInvitations,
    SupportAccess,
    SupportAccessSweepJob,
    DoctorProfiles,
    DoctorPages,
    PublicProfiles,
  ],
  exports: [StaffRoles],
})
export class StaffModule {}
