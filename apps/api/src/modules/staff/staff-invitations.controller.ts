import { Body, Controller, Get, HttpCode, Ip, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Actor } from '../../common/security/actor.js';
import { CurrentUser } from '../../common/security/current-user.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { MembershipDto } from './staff.dto.js';
import {
  AcceptStaffInvitationDto,
  CreateStaffInvitationDto,
  StaffInvitationDto,
  StaffInvitationsDto,
} from './staff-invitations.dto.js';
import { StaffInvitations } from './staff-invitations.service.js';

/** Per route and address: each invitation is an e-mail to an address practice management chose. */
const INVITATION_LIMIT = { default: { ttl: 60_000, limit: 20 } };

/** Per route and address: a token is not guessed, and a person accepts once. */
const ACCEPT_LIMIT = { default: { ttl: 60_000, limit: 10 } };

/**
 * Invitations to the practice's team (W16, E09, D17): practice management invites, sends again and
 * withdraws; the person accepts with the link's token, signed in with the invited address.
 */
@ApiTags('team')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/staff-invitations')
export class StaffInvitationsController {
  constructor(private readonly invitations: StaffInvitations) {}

  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({ summary: 'The open invitations to the team; practice management only' })
  @ApiOkResponse({ type: StaffInvitationsDto })
  @Get()
  async listStaffInvitations(): Promise<StaffInvitationsDto> {
    return this.invitations.list();
  }

  @Throttle(INVITATION_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Invites an address to the team and sends E09; ALREADY_A_MEMBER, ALREADY_INVITED and INVITATION_LIMIT_REACHED refuse it',
  })
  @ApiCreatedResponse({ type: StaffInvitationDto })
  @Post()
  async createStaffInvitation(
    @CurrentUser() actor: Actor,
    @Body() input: CreateStaffInvitationDto,
    @Ip() ip: string,
  ): Promise<StaffInvitationDto> {
    return this.invitations.create(actor, input, ip);
  }

  @Throttle(ACCEPT_LIMIT)
  @PracticeScoped('id', { invitation: 'staff' })
  @ApiOperation({
    summary:
      'Accepts an invitation, signed in with the invited address and with its password, and confirms that address; every failure of the link is the same 404, a wrong password INVALID_CREDENTIALS, a deactivated member ALREADY_A_MEMBER',
  })
  @ApiOkResponse({ type: MembershipDto })
  @HttpCode(200)
  @Post('accept')
  async acceptStaffInvitation(
    @CurrentUser() actor: Actor,
    @Body() input: AcceptStaffInvitationDto,
    @Ip() ip: string,
  ): Promise<MembershipDto> {
    return this.invitations.accept(actor, input.token, input.password, ip);
  }

  @Throttle(INVITATION_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Sends an open invitation again with a new link, for seven days; the older link stops working',
  })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiOkResponse({ type: StaffInvitationDto })
  @HttpCode(200)
  @Post(':invitationId/resend')
  async resendStaffInvitation(
    @CurrentUser() actor: Actor,
    @Param('invitationId') invitationId: string,
    @Ip() ip: string,
  ): Promise<StaffInvitationDto> {
    return this.invitations.resend(actor, invitationId, ip);
  }

  @Throttle(INVITATION_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({ summary: 'Withdraws an open invitation: its link stops working at once' })
  @ApiParam({ name: 'invitationId', format: 'uuid' })
  @ApiNoContentResponse()
  @HttpCode(204)
  @Post(':invitationId/revoke')
  async revokeStaffInvitation(
    @CurrentUser() actor: Actor,
    @Param('invitationId') invitationId: string,
    @Ip() ip: string,
  ): Promise<void> {
    await this.invitations.revoke(actor, invitationId, ip);
  }
}
