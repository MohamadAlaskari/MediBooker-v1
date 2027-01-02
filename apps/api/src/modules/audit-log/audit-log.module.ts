import { Module } from '@nestjs/common';
import { PlatformDatabaseModule } from '../../common/database/platform-database.module.js';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuditLogController } from './audit-log.controller.js';
import { AuditLogFilters } from './audit-log.filters.js';
import { AuditLogLimit } from './audit-log.limit.js';
import { AuditLog } from './audit-log.service.js';
import { AuditSummary } from './audit-summary.service.js';

/** The practice's audit log for practice management (M03 parts 3 to 3c, W18, D18). */
@Module({
  imports: [AuthModule, PlatformDatabaseModule, TenancyModule],
  controllers: [AuditLogController],
  providers: [AuditLog, AuditLogFilters, AuditLogLimit, AuditSummary],
})
export class AuditLogModule {}
