import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import type { StaffMembership } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Memberships } from './memberships.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const WRITING = { timeZone: 'Asia/Riyadh', numberingSystem: 'arab', hourCycle: 'h12' };

function setUp() {
  const settings = vi.fn().mockResolvedValue(WRITING);
  const txHost = { tx: { practiceSettings: { findUniqueOrThrow: settings } } };
  const memberships = new Memberships(txHost as unknown as PracticeTransactionHost, cls);
  const mineAs = (staff: StaffMembership | undefined) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        ...(staff === undefined ? {} : { staff }),
      });
      return memberships.mine();
    });
  return { mineAs, settings };
}

const PLACE = {
  membershipId: 'm',
  role: 'STAFF',
  managesPractice: false,
  providerId: null,
} as const;

describe('Memberships.mine', () => {
  it('says what a member of the team may do, and reads no settings for it', async () => {
    const { mineAs, settings } = setUp();
    await expect(mineAs({ ...PLACE, managesPractice: true, support: null })).resolves.toEqual({
      role: 'STAFF',
      managesPractice: true,
      providerId: null,
      capabilities: ['MEMBER', 'TEAM', 'PLANNING', 'HOURS', 'SETTINGS', 'MANAGEMENT'],
      support: null,
    });
    expect(settings).not.toHaveBeenCalled();
  });

  it('tells support what was opened and until when, and how the practice writes that', async () => {
    const { mineAs } = setUp();
    const endsAt = Temporal.Instant.from('2026-12-03T15:00:00Z');
    await expect(
      mineAs({ ...PLACE, support: { endsAt, areas: ['SETTINGS'] } }),
    ).resolves.toMatchObject({
      capabilities: ['MEMBER', 'HOURS', 'SETTINGS'],
      support: { endsAt: '2026-12-03T15:00:00Z', areas: ['SETTINGS'], ...WRITING },
    });
  });

  it('works only on a route of the team', async () => {
    const { mineAs } = setUp();
    await expect(mineAs(undefined)).rejects.toThrow('without a staff membership');
  });
});
