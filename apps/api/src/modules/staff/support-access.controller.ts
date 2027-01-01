import { Body, Controller, Get, HttpCode, Ip, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Actor } from '../../common/security/actor.js';
import { CurrentUser } from '../../common/security/current-user.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { GrantSupportAccessDto, SupportAccessDto, SupportGrantDto } from './support-access.dto.js';
import { SupportAccess } from './support-access.service.js';

/** Per route and address, as for the invitations to the team: a grant is an e-mail too. */
const SUPPORT_LIMIT = { default: { ttl: 60_000, limit: 20 } };

/**
 * Temporary access for support (W15, W25, ADR 0005 §9.4): only practice management grants it, sees it
 * and ends it. The person accepts it as any invitation, at `staff-invitations/accept`.
 */
@ApiTags('team')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/support-access')
export class SupportAccessController {
  constructor(private readonly support: SupportAccess) {}

  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({ summary: 'The support accesses of the practice; practice management only' })
  @ApiOkResponse({ type: SupportAccessDto })
  @Get()
  async listSupportAccess(): Promise<SupportAccessDto> {
    return this.support.list();
  }

  @Throttle(SUPPORT_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Lets someone from support in for a time and sends E16; SUPPORT_ACCESS_DISABLED, ALREADY_A_MEMBER, ALREADY_INVITED (also for a running access) and INVITATION_LIMIT_REACHED refuse it',
  })
  @ApiCreatedResponse({ type: SupportGrantDto })
  @Post()
  async grantSupportAccess(
    @CurrentUser() actor: Actor,
    @Body() input: GrantSupportAccessDto,
    @Ip() ip: string,
  ): Promise<SupportGrantDto> {
    return this.support.grant(actor, input, ip);
  }

  @Throttle(SUPPORT_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Sends the e-mail of a grant nobody accepted yet again, with a new link; its end does not move',
  })
  @ApiParam({ name: 'grantId', format: 'uuid' })
  @ApiOkResponse({ type: SupportGrantDto })
  @HttpCode(200)
  @Post(':grantId/resend')
  async resendSupportAccess(
    @CurrentUser() actor: Actor,
    @Param('grantId') grantId: string,
    @Ip() ip: string,
  ): Promise<SupportGrantDto> {
    return this.support.resend(actor, grantId, ip);
  }

  @Throttle(SUPPORT_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Ends a support access at once, with every session of its account, or withdraws one nobody accepted yet; once more changes nothing',
  })
  @ApiParam({ name: 'grantId', format: 'uuid' })
  @ApiOkResponse({ type: SupportGrantDto })
  @HttpCode(200)
  @Post(':grantId/end')
  async endSupportAccess(
    @CurrentUser() actor: Actor,
    @Param('grantId') grantId: string,
    @Ip() ip: string,
  ): Promise<SupportGrantDto> {
    return this.support.end(actor, grantId, ip);
  }
}
