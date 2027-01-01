import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import {
  requirePracticeContext,
  type StaffMembership,
} from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { capabilitiesOf } from '../../common/tenancy/staff-capability.js';
import { CAPABILITY_CODES, type MembershipDto } from './staff.dto.js';

/** The own membership as the dashboard reads it, with how the practice writes an access's end. */
export async function membershipViewOf(
  txHost: PracticeTransactionHost,
  standing: Omit<StaffMembership, 'membershipId'>,
): Promise<MembershipDto> {
  const { role, managesPractice, providerId, support } = standing;
  return {
    role,
    managesPractice,
    providerId,
    capabilities: capabilitiesOf(standing).map((capability) => CAPABILITY_CODES[capability]),
    support:
      support === null
        ? null
        : {
            endsAt: support.endsAt.toString(),
            areas: support.areas,
            ...(await txHost.tx.practiceSettings.findUniqueOrThrow({
              where: { id: 1 },
              select: { timeZone: true, numberingSystem: true, hourCycle: true },
            })),
          },
  };
}

/** The caller's own membership in a practice: who that is comes from the verified token only. */
@Injectable()
export class Memberships {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
  ) {}

  /** As the interceptor read it for this request. */
  async mine(): Promise<MembershipDto> {
    const { staff } = requirePracticeContext(this.cls);
    if (staff === undefined) throw new Error('membership route without a staff membership');
    return membershipViewOf(this.txHost, staff);
  }
}
