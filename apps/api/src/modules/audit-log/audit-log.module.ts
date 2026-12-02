import { Module } from '@nestjs/common';
import { PlatformDatabaseModule } from '../../common/database/platform-database.module.js';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuditLogController } from './audit-log.controller.js';
import { AuditLog } from './audit-log.service.js';

/** The practice's audit log for practice management (M03 part 3, W18, D18). */
@Module({
  imports: [AuthModule, PlatformDatabaseModule, TenancyModule],
  controllers: [AuditLogController],
  providers: [AuditLog],
})
export class AuditLogModule {}
