import { Module } from '@nestjs/common';
import { PlatformDatabaseModule } from '../../common/database/platform-database.module.js';
import { SecurityModule } from '../../common/security/security.module.js';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MembershipController } from './staff.controller.js';
import { StaffInvitationsController } from './staff-invitations.controller.js';
import { StaffInvitations } from './staff-invitations.service.js';
import { StaffRoles } from './staff-roles.js';
import { TeamController } from './team.controller.js';
import { Team } from './team.service.js';

/**
 * The staff of a practice (A04): the own membership, the operator's role command, the team page of
 * practice management (M03 part 1, D17) and its invitations (M03 part 2, E09).
 */
@Module({
  imports: [AuthModule, PlatformDatabaseModule, SecurityModule, TenancyModule, NotificationsModule],
  controllers: [MembershipController, TeamController, StaffInvitationsController],
  providers: [StaffRoles, Team, StaffInvitations],
  exports: [StaffRoles],
})
export class StaffModule {}
