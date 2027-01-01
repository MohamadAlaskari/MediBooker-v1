import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { Memberships } from './memberships.service.js';
import { MembershipDto } from './staff.dto.js';

/** The caller's own membership in a practice: who that is comes from the verified token only. */
@ApiTags('staff')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/me/membership')
export class MembershipController {
  constructor(private readonly memberships: Memberships) {}

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({
    summary:
      'The own role in this practice and what it may do, for the dashboard; for support also until when; MFA_REQUIRED without a second factor',
  })
  @ApiOkResponse({ type: MembershipDto })
  @Get()
  async getMyMembership(): Promise<MembershipDto> {
    return this.memberships.mine();
  }
}
