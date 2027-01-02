import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Actor } from '../../common/security/actor.js';
import { CurrentUser } from '../../common/security/current-user.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import {
  AuditExportDto,
  AuditLogFilterDto,
  AuditLogSearchDto,
  AuditPageDto,
  AuditSummaryDto,
  AuditSummaryFilterDto,
} from './audit-log.dto.js';
import { AuditLog } from './audit-log.service.js';
import { AuditSummary } from './audit-summary.service.js';

/** Per route, address and minute: the log as a person narrows and scrolls it, and its summary. */
const AUDIT_SEARCH_LIMIT = { default: { limit: 60, ttl: 60_000 } };

/** An export is a long read, done rarely by practice management (D18). */
const AUDIT_EXPORT_LIMIT = { default: { limit: 5, ttl: 60_000 } };

/**
 * The practice's audit log (W18, D18), for practice management only and read only. Every route reads
 * with a POST, so that the patient a person looks up stays out of every URL and its logs.
 */
@ApiTags('audit')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/audit-events')
export class AuditLogController {
  constructor(
    private readonly log: AuditLog,
    private readonly summary: AuditSummary,
  ) {}

  @Throttle(AUDIT_SEARCH_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      "A page of the practice's audit log, newest first; practice management only; reading it is audited",
  })
  @ApiOkResponse({ type: AuditPageDto })
  @HttpCode(200)
  @Post('search')
  async searchAuditEvents(
    @CurrentUser() actor: Actor,
    @Body() search: AuditLogSearchDto,
    @Ip() ip: string,
  ): Promise<AuditPageDto> {
    return this.log.search(actor, search, ip);
  }

  @Throttle(AUDIT_SEARCH_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'The audit log in figures: over time, by hour, by group, and what stands out; never about one ' +
      'person of the team; practice management only; audited as a read',
  })
  @ApiOkResponse({ type: AuditSummaryDto })
  @HttpCode(200)
  @Post('summary')
  async summarizeAuditEvents(
    @CurrentUser() actor: Actor,
    @Body() filter: AuditSummaryFilterDto,
    @Ip() ip: string,
  ): Promise<AuditSummaryDto> {
    return this.summary.summarize(actor, filter, ip);
  }

  @Throttle(AUDIT_EXPORT_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary: `Everything the filter finds, for the data protection officer; at most 10,000 rows (AUDIT_EXPORT_TOO_LARGE); audited`,
  })
  @ApiOkResponse({ type: AuditExportDto })
  @HttpCode(200)
  @Post('export')
  async exportAuditEvents(
    @CurrentUser() actor: Actor,
    @Body() filter: AuditLogFilterDto,
    @Ip() ip: string,
  ): Promise<AuditExportDto> {
    return this.log.export(actor, filter, ip);
  }
}
