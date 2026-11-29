import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { ClsServiceManager } from 'nestjs-cls';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import type { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { PlatformTransactionHost } from '../../common/database/platform-transactional.js';
import { type AuthSecrets, sha256 } from '../../common/security/auth-secrets.js';
import type { PlatformAudit } from '../../common/security/platform-audit.js';
import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import { hashPassword } from '../auth/domain/password.js';
import type { SignInAttempts } from '../auth/sign-in-attempts.js';
import type { PracticeNotifications } from '../notifications/practice-notifications.js';
import type { PracticeOutbox } from '../notifications/practice-outbox.js';
import {
  MAX_DAILY_SENDS_OF_PRACTICE,
  MAX_DAILY_SENDS_TO_ADDRESS,
  MAX_OPEN_INVITATIONS,
  MAX_SENDS,
} from './domain/invitation.rules.js';
import { INVITATION_AUDIT, StaffInvitations } from './staff-invitations.service.js';
import { TEAM_AUDIT } from './team.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const NOW = Temporal.Instant.from('2026-11-29T10:00:00Z');
const PRACTICE = 'practice-a';
const MANAGER = '00000000-0000-4000-8000-000000000001';
const MANAGER_USER = 'user-manager';
const INVITATION = '00000000-0000-4000-8000-0000000000a1';
const LINA = '70000000-0000-4000-8000-000000000001';
const SARA_ID = 'user-sara';
const PASSWORD = 'synthetic correct horse battery';
const ACTOR = { userId: MANAGER_USER, sessionId: 's', amr: ['pwd', 'otp'] };
const SARA = { userId: SARA_ID, sessionId: 'session-sara', amr: ['pwd'] };

let passwordHash = '';

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

function tokenOf(id: string, version: number): string {
  return `token-${PRACTICE}-${id}-${String(version)}`;
}

interface InvitationRow {
  id: string;
  email: string;
  role: 'STAFF' | 'DOCTOR';
  managesPractice: boolean;
  staffMemberId: string | null;
  locale: string;
  tokenHash: string;
  tokenVersion: number;
  sendCount: number;
  invitedById: string;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedById?: string | null;
  membershipId?: string | null;
  revokedAt: Date | null;
}

interface MembershipRow {
  id: string;
  userId: string;
  status: 'ACTIVE' | 'DISABLED';
  managesPractice: boolean;
}

function invitationOf(place: Partial<InvitationRow> = {}): InvitationRow {
  return {
    id: INVITATION,
    email: 'sara@clinic.example',
    role: 'DOCTOR',
    managesPractice: false,
    staffMemberId: LINA,
    locale: 'ar',
    tokenHash: sha256(tokenOf(INVITATION, 1)),
    tokenVersion: 1,
    sendCount: 1,
    invitedById: MANAGER_USER,
    createdAt: new Date('2026-11-28T10:00:00Z'),
    expiresAt: new Date('2026-12-05T10:00:00Z'),
    acceptedAt: null,
    revokedAt: null,
    ...place,
  };
}

const THE_MANAGER: MembershipRow = {
  id: MANAGER,
  userId: MANAGER_USER,
  status: 'ACTIVE',
  managesPractice: true,
};

function setUp({
  invitations = [invitationOf()],
  accountEmail = 'Sara@Clinic.Example',
  confirmed = false,
  memberships = [THE_MANAGER],
  manages = true,
  doctorTaken = false,
  sent = { address: 0, practice: 0 },
  attempt = 'right',
  operatorJoinsAtInsert = false,
}: {
  readonly invitations?: InvitationRow[];
  readonly accountEmail?: string | null;
  readonly confirmed?: boolean;
  readonly memberships?: MembershipRow[];
  readonly manages?: boolean;
  readonly doctorTaken?: boolean;
  readonly sent?: { readonly address: number; readonly practice: number };
  readonly attempt?: 'right' | 'wrong' | 'waiting' | 'none';
  /** The operator's command makes the account's membership at the moment of the insert. */
  readonly operatorJoinsAtInsert?: boolean;
} = {}) {
  const rows = invitations;
  const byId = (id: string): InvitationRow | undefined => rows.find((row) => row.id === id);
  const queries: string[] = [];
  const inserts: (string | null)[] = [];
  const practiceDb = {
    $executeRaw: vi.fn((strings: TemplateStringsArray) => {
      queries.push(strings.join('?'));
      return Promise.resolve(1);
    }),
    $queryRaw: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      queries.push(sql);
      if (sql.includes('FOR SHARE')) {
        return Promise.resolve([{ manages_practice: manages, active: true }]);
      }
      if (sql.includes('notification_outbox')) {
        return Promise.resolve([
          { address: BigInt(sent.address), practice: BigInt(sent.practice) },
        ]);
      }
      if (sql.includes('INSERT INTO memberships')) {
        const doctor = values[1] as string | null;
        inserts.push(doctor);
        if (operatorJoinsAtInsert) {
          memberships.push({
            id: 'm-operator',
            userId: SARA_ID,
            status: 'ACTIVE',
            managesPractice: false,
          });
          return Promise.resolve([]);
        }
        if (memberships.some((member) => member.userId === SARA_ID)) return Promise.resolve([]);
        if (doctor !== null && doctorTaken) return Promise.resolve([]);
        return Promise.resolve([
          { id: doctor === null ? 'membership-plain' : 'membership-linked' },
        ]);
      }
      return Promise.resolve([]);
    }),
    staffInvitation: {
      findMany: vi.fn(() => Promise.resolve(rows.map((row) => ({ ...row })))),
      findFirst: vi.fn(({ where }: { where: { email: string } }) => {
        const open = rows.find(
          (row) => row.email === where.email && row.acceptedAt === null && row.revokedAt === null,
        );
        return Promise.resolve(open === undefined ? null : { id: open.id });
      }),
      findUnique: vi.fn(({ where }: { where: { id?: string; tokenHash?: string } }) => {
        const row =
          where.id === undefined
            ? rows.find(({ tokenHash }) => tokenHash === where.tokenHash)
            : byId(where.id);
        return Promise.resolve(row === undefined ? null : { ...row });
      }),
      count: vi.fn(() =>
        Promise.resolve(
          rows.filter((row) => row.acceptedAt === null && row.revokedAt === null).length,
        ),
      ),
      create: vi.fn(({ data }: { data: InvitationRow }) => {
        rows.push({ ...data, tokenVersion: 1, sendCount: 1, acceptedAt: null, revokedAt: null });
        return Promise.resolve({});
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<InvitationRow> }) => {
        const row = byId(where.id);
        if (row !== undefined) Object.assign(row, data);
        return Promise.resolve(row);
      }),
    },
    membership: {
      findUnique: vi.fn(({ where }: { where: { userId?: string; id?: string } }) => {
        const found = memberships.find(
          (member) => member.userId === where.userId || member.id === where.id,
        );
        return Promise.resolve(found === undefined ? null : { ...found });
      }),
      findUniqueOrThrow: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve({
          role: 'DOCTOR',
          managesPractice: false,
          staffMemberId: where.id === 'membership-linked' ? LINA : null,
        }),
      ),
    },
    practiceSettings: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        timeZone: 'Asia/Riyadh',
        numberingSystem: 'arab',
        hourCycle: 'h12',
        supportedLocales: ['ar', 'en'],
      }),
    },
    staffMember: {
      findFirst: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          where.id === LINA
            ? { membership: doctorTaken ? { id: 'membership-other' } : null }
            : null,
        ),
      ),
      findMany: vi.fn(() =>
        Promise.resolve([
          { id: LINA, title: 'Dr.', firstName: 'Lina', lastName: 'Example', membership: null },
        ]),
      ),
    },
  };
  const platformDb = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    user: {
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: confirmed ? 0 : 1 }),
    },
    session: {
      findUnique: vi.fn().mockResolvedValue({ familyId: 'family-of-this-sign-in' }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const platform = {
    user: {
      findUnique: vi.fn(({ where }: { where: { id?: string; email?: string } }) => {
        if (where.id !== undefined) {
          return Promise.resolve(
            accountEmail === null
              ? null
              : {
                  email: accountEmail,
                  emailVerifiedAt: confirmed ? new Date('2026-11-01T00:00:00Z') : null,
                },
          );
        }
        // By address: the account of a member, when the test has one.
        return Promise.resolve(
          memberships.some((member) => member.userId === SARA_ID) &&
            where.email === 'sara@clinic.example'
            ? { id: SARA_ID }
            : null,
        );
      }),
    },
  };
  const attempts = {
    count: vi.fn(() =>
      Promise.resolve(
        attempt === 'none'
          ? undefined
          : {
              userId: SARA_ID,
              passwordHash: attempt === 'wrong' ? '$argon2id$v=19$broken' : passwordHash,
              waiting: attempt === 'waiting',
              knownDeviceId: undefined,
            },
      ),
    ),
  };
  const relay = {
    recordAccessChange: vi.fn().mockResolvedValue(9n),
    applyNow: vi.fn().mockResolvedValue(undefined),
  };
  const audit = {
    record: vi
      .fn<(entry: { readonly action: string }) => Promise<void>>()
      .mockResolvedValue(undefined),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const platformAudit = { record: vi.fn().mockResolvedValue(undefined) };
  const secrets = {
    staffInvitationTokenOf: vi.fn((_practice: string, id: string, version: number) =>
      Promise.resolve(tokenOf(id, version)),
    ),
  };
  const notifications = { enqueueStaffInvitation: vi.fn().mockResolvedValue(undefined) };
  const outbox = { kick: vi.fn() };
  const practiceTx = {
    tx: practiceDb,
    withTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
  } as unknown as PracticeTransactionHost;
  const platformTx = {
    tx: platformDb,
    withTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
  } as unknown as PlatformTransactionHost;
  const service = new StaffInvitations(
    practiceTx,
    platformTx,
    platform as unknown as PlatformPrismaService,
    relay as unknown as IntegrationRelay,
    audit as unknown as PracticeAudit,
    platformAudit as unknown as PlatformAudit,
    secrets as unknown as AuthSecrets,
    attempts as unknown as SignInAttempts,
    notifications as unknown as PracticeNotifications,
    outbox as unknown as PracticeOutbox,
    new FixedClock(NOW),
    cls,
  );
  const asManagement = <T>(work: () => Promise<T>) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: PRACTICE, market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: { membershipId: MANAGER, role: 'STAFF', managesPractice: true, providerId: null },
      });
      return work();
    });
  const asInvited = <T>(work: () => Promise<T>) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: PRACTICE, market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
      });
      return work();
    });
  const actions = (): string[] => audit.record.mock.calls.map(([entry]) => entry.action);
  const accept = (token = tokenOf(INVITATION, 1), password = PASSWORD) =>
    asInvited(() => service.accept(SARA, token, password, '203.0.113.9'));
  return {
    service,
    rows,
    queries,
    inserts,
    practiceDb,
    platformDb,
    attempts,
    relay,
    audit,
    platformAudit,
    notifications,
    outbox,
    asManagement,
    asInvited,
    accept,
    actions,
  };
}

const INVITE = {
  email: 'Sara@Clinic.Example',
  role: 'DOCTOR' as const,
  managesPractice: false,
  providerId: LINA,
  locale: 'ar',
};

describe('StaffInvitations.list', () => {
  it('names the doctor, whether the link ran out, whether it may go once more, and how the practice writes', async () => {
    const { service } = setUp({
      invitations: [
        invitationOf(),
        invitationOf({
          id: 'second',
          staffMemberId: null,
          role: 'STAFF',
          sendCount: MAX_SENDS,
          expiresAt: new Date('2026-11-29T09:00:00Z'),
        }),
      ],
    });
    const { invitations, ...writing } = await service.list();
    expect(writing).toEqual({
      timeZone: 'Asia/Riyadh',
      numberingSystem: 'arab',
      hourCycle: 'h12',
      locales: ['ar', 'en'],
    });
    expect(invitations[0]).toMatchObject({
      email: 'sara@clinic.example',
      doctor: { id: LINA, name: 'Dr. Lina Example', membershipId: null },
      expiresAt: '2026-12-05T10:00:00Z',
      expired: false,
      canResend: true,
    });
    expect(invitations[1]).toMatchObject({ doctor: null, expired: true, canResend: false });
  });

  it('reads no doctors when no invitation names one', async () => {
    const { service, practiceDb } = setUp({
      invitations: [invitationOf({ role: 'STAFF', staffMemberId: null })],
    });
    await service.list();
    expect(practiceDb.staffMember.findMany).not.toHaveBeenCalled();
  });
});

describe('StaffInvitations.create', () => {
  it('invites an address in lower case for seven days, queues E09 and tells the outbox', async () => {
    const { service, asManagement, rows, notifications, outbox, actions, queries } = setUp({
      invitations: [],
    });
    const created = await asManagement(() => service.create(ACTOR, INVITE, '203.0.113.9'));
    const row = rows[0];
    expect(row).toMatchObject({
      email: 'sara@clinic.example',
      role: 'DOCTOR',
      staffMemberId: LINA,
      locale: 'ar',
      invitedById: ACTOR.userId,
      expiresAt: new Date('2026-12-06T10:00:00Z'),
    });
    // Only the hash of the derived token is kept.
    expect(row?.tokenHash).toBe(sha256(tokenOf(row?.id ?? '', 1)));
    expect(notifications.enqueueStaffInvitation).toHaveBeenCalledWith(row?.id, 1);
    expect(actions()).toEqual([INVITATION_AUDIT.create]);
    expect(outbox.kick).toHaveBeenCalledWith(PRACTICE);
    expect(queries[0]).toContain('pg_advisory_xact_lock');
    expect(created).toMatchObject({ email: 'sara@clinic.example', expired: false });
  });

  it('refuses a doctor for the practice team, a doctor it does not have and one with an account', async () => {
    const { service, asManagement } = setUp({ invitations: [] });
    await expect(
      asManagement(() => service.create(ACTOR, { ...INVITE, role: 'STAFF' }, undefined)),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      asManagement(() =>
        service.create(
          ACTOR,
          { ...INVITE, providerId: '70000000-0000-4000-8000-0000000000ff' },
          undefined,
        ),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const taken = setUp({ invitations: [], doctorTaken: true });
    await expect(
      taken.asManagement(() => taken.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toMatchObject({ code: 'DOCTOR_ALREADY_LINKED' });
  });

  it('refuses a member, an open invitation of the address and more than the cap', async () => {
    const member = setUp({
      invitations: [],
      memberships: [
        THE_MANAGER,
        { id: 'm1', userId: SARA_ID, status: 'DISABLED', managesPractice: false },
      ],
    });
    await expect(
      member.asManagement(() => member.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toMatchObject({ code: 'ALREADY_A_MEMBER' });
    const open = setUp();
    await expect(
      open.asManagement(() => open.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toMatchObject({ code: 'ALREADY_INVITED' });
    const full = setUp({
      invitations: Array.from({ length: MAX_OPEN_INVITATIONS }, (_, index) =>
        invitationOf({ id: `open-${String(index)}`, email: `p${String(index)}@clinic.example` }),
      ),
    });
    await expect(
      full.asManagement(() => full.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toMatchObject({ code: 'INVITATION_LIMIT_REACHED' });
  });

  it('keeps to the sends of a day, to the address and of the practice, also over a withdrawn one', async () => {
    for (const sent of [
      { address: MAX_DAILY_SENDS_TO_ADDRESS, practice: 0 },
      { address: 0, practice: MAX_DAILY_SENDS_OF_PRACTICE },
    ]) {
      const busy = setUp({ invitations: [], sent });
      await expect(
        busy.asManagement(() => busy.service.create(ACTOR, INVITE, undefined)),
      ).rejects.toMatchObject({ code: 'INVITATION_LIMIT_REACHED' });
      expect(busy.rows).toEqual([]);
    }
  });

  it('answers ALREADY_INVITED when the index refuses a second open one, and 403 without management', async () => {
    const raced = setUp({ invitations: [] });
    raced.practiceDb.staffInvitation.create.mockRejectedValueOnce(
      new PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: '7' }),
    );
    await expect(
      raced.asManagement(() => raced.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toMatchObject({ code: 'ALREADY_INVITED' });
    raced.practiceDb.staffInvitation.create.mockRejectedValueOnce(new Error('connection lost'));
    await expect(
      raced.asManagement(() => raced.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toThrow('connection lost');
    const demoted = setUp({ invitations: [], manages: false });
    await expect(
      demoted.asManagement(() => demoted.service.create(ACTOR, INVITE, undefined)),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe('StaffInvitations.resend', () => {
  it('sends an invitation that ran out again with a new token, for seven days from now', async () => {
    const { service, asManagement, rows, notifications, outbox, actions, queries } = setUp({
      invitations: [invitationOf({ expiresAt: new Date('2026-11-29T09:00:00Z') })],
    });
    const sent = await asManagement(() => service.resend(ACTOR, INVITATION, undefined));
    expect(rows[0]).toMatchObject({
      tokenVersion: 2,
      tokenHash: sha256(tokenOf(INVITATION, 2)),
      sendCount: 2,
      expiresAt: new Date('2026-12-06T10:00:00Z'),
    });
    expect(notifications.enqueueStaffInvitation).toHaveBeenCalledWith(INVITATION, 2);
    expect(actions()).toEqual([INVITATION_AUDIT.resend]);
    expect(outbox.kick).toHaveBeenCalledWith(PRACTICE);
    // The same lock as a creation: both count the sends of the day under it.
    expect(queries[0]).toContain('pg_advisory_xact_lock');
    expect(sent.expired).toBe(false);
  });

  it('refuses an unknown, accepted or withdrawn one, too many sends, a busy day and an address that is a member now', async () => {
    const { service, asManagement } = setUp();
    await expect(
      asManagement(() => service.resend(ACTOR, 'not-a-uuid', undefined)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      asManagement(() => service.resend(ACTOR, '00000000-0000-4000-8000-0000000000ff', undefined)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    for (const place of [{ acceptedAt: new Date() }, { revokedAt: new Date() }]) {
      const done = setUp({ invitations: [invitationOf(place)] });
      await expect(
        done.asManagement(() => done.service.resend(ACTOR, INVITATION, undefined)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    const often = setUp({ invitations: [invitationOf({ sendCount: MAX_SENDS })] });
    await expect(
      often.asManagement(() => often.service.resend(ACTOR, INVITATION, undefined)),
    ).rejects.toMatchObject({ code: 'INVITATION_LIMIT_REACHED' });
    const busy = setUp({ sent: { address: MAX_DAILY_SENDS_TO_ADDRESS, practice: 0 } });
    await expect(
      busy.asManagement(() => busy.service.resend(ACTOR, INVITATION, undefined)),
    ).rejects.toMatchObject({ code: 'INVITATION_LIMIT_REACHED' });
    const member = setUp({
      memberships: [
        THE_MANAGER,
        { id: 'm1', userId: SARA_ID, status: 'ACTIVE', managesPractice: false },
      ],
    });
    await expect(
      member.asManagement(() => member.service.resend(ACTOR, INVITATION, undefined)),
    ).rejects.toMatchObject({ code: 'ALREADY_A_MEMBER' });
  });
});

describe('StaffInvitations.revoke', () => {
  it('withdraws an open invitation once, audited, and refuses an accepted one', async () => {
    const { service, asManagement, rows, actions } = setUp();
    await asManagement(() => service.revoke(ACTOR, INVITATION, undefined));
    await asManagement(() => service.revoke(ACTOR, INVITATION, undefined));
    expect(rows[0]?.revokedAt).toEqual(new Date('2026-11-29T10:00:00Z'));
    expect(actions()).toEqual([INVITATION_AUDIT.revoke]);
    await expect(
      asManagement(() => service.revoke(ACTOR, 'nope', undefined)),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const accepted = setUp({ invitations: [invitationOf({ acceptedAt: new Date() })] });
    await expect(
      accepted.asManagement(() => accepted.service.revoke(ACTOR, INVITATION, undefined)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('StaffInvitations.accept', () => {
  it('makes the account a member with the role and the doctor, confirms its address, ends its other sign-ins and updates the index', async () => {
    const { accept, rows, relay, platformDb, platformAudit, actions, attempts } = setUp();
    const membership = await accept();
    expect(attempts.count).toHaveBeenCalledWith('Sara@Clinic.Example');
    expect(platformDb.user.updateMany).toHaveBeenCalledWith({
      where: { id: SARA_ID, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date('2026-11-29T10:00:00Z') },
    });
    // Whoever else holds a sign-in of the account never showed the mailbox.
    expect(platformDb.session.updateMany).toHaveBeenCalledWith({
      where: { userId: SARA_ID, revokedAt: null, familyId: { not: 'family-of-this-sign-in' } },
      data: { revokedAt: new Date('2026-11-29T10:00:00Z') },
    });
    expect(platformAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.email.verify-by-invitation' }),
    );
    expect(actions()).toEqual([INVITATION_AUDIT.join, TEAM_AUDIT.link, INVITATION_AUDIT.accept]);
    expect(rows[0]).toMatchObject({
      acceptedAt: new Date('2026-11-29T10:00:00Z'),
      acceptedById: SARA_ID,
      membershipId: 'membership-linked',
    });
    expect(relay.recordAccessChange).toHaveBeenCalledWith({
      userId: SARA_ID,
      capacity: 'STAFF',
      active: true,
    });
    expect(relay.applyNow).toHaveBeenCalledWith(
      PRACTICE,
      9n,
      expect.objectContaining({ active: true }),
    );
    expect(membership).toEqual({ role: 'DOCTOR', managesPractice: false, providerId: LINA });
  });

  it('leaves a confirmed address and its sign-ins as they are, and clears the failed sign-ins', async () => {
    const { accept, platformDb } = setUp({ confirmed: true });
    await accept();
    const [[cleared]] = platformDb.user.update.mock.calls as [[{ where: unknown; data: object }]];
    expect(cleared).toMatchObject({
      where: { id: SARA_ID },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    expect(platformDb.user.updateMany).not.toHaveBeenCalled();
    expect(platformDb.session.updateMany).not.toHaveBeenCalled();
  });

  it('joins without the doctor when another account is that doctor by now, or none was named', async () => {
    const taken = setUp({ doctorTaken: true, confirmed: true });
    await taken.accept();
    expect(taken.inserts).toEqual([LINA, null]);
    expect(taken.actions()).toEqual([INVITATION_AUDIT.join, INVITATION_AUDIT.accept]);
    const staff = setUp({ invitations: [invitationOf({ role: 'STAFF', staffMemberId: null })] });
    await staff.accept();
    expect(staff.inserts).toEqual([null]);
    expect(staff.actions()).toEqual([INVITATION_AUDIT.join, INVITATION_AUDIT.accept]);
  });

  it('keeps an active member as it is, also one the operator made at the same moment', async () => {
    const active = setUp({
      memberships: [
        THE_MANAGER,
        { id: 'm1', userId: SARA_ID, status: 'ACTIVE', managesPractice: false },
      ],
    });
    await active.accept();
    expect(active.relay.recordAccessChange).not.toHaveBeenCalled();
    expect(active.rows[0]?.membershipId).toBe('m1');
    expect(active.actions()).toEqual([INVITATION_AUDIT.accept]);
    // Not there at the first look, there when the insert runs: the insert finds it and keeps it.
    const raced = setUp({ memberships: [{ ...THE_MANAGER }], operatorJoinsAtInsert: true });
    await raced.accept();
    expect(raced.inserts).toEqual([LINA]);
    expect(raced.relay.recordAccessChange).not.toHaveBeenCalled();
    expect(raced.rows[0]?.membershipId).toBe('m-operator');
    expect(raced.actions()).toEqual([INVITATION_AUDIT.accept]);
  });

  it('refuses a deactivated member before anything changes (409)', async () => {
    const disabled = setUp({
      memberships: [
        THE_MANAGER,
        { id: 'm1', userId: SARA_ID, status: 'DISABLED', managesPractice: false },
      ],
    });
    await expect(disabled.accept()).rejects.toMatchObject({ code: 'ALREADY_A_MEMBER' });
    expect(disabled.platformDb.user.updateMany).not.toHaveBeenCalled();
  });

  it('asks for the password: a wrong one, none to count and a waiting account are INVALID_CREDENTIALS', async () => {
    for (const attempt of ['wrong', 'waiting', 'none'] as const) {
      const refused = setUp({ attempt });
      await expect(refused.accept()).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect({
        attempt,
        confirmations: refused.platformDb.user.updateMany.mock.calls.length,
        actions: refused.actions(),
      }).toEqual({ attempt, confirmations: 0, actions: [] });
      expect(refused.platformAudit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'auth.invitation.refused', outcome: 'FAILED' }),
      );
    }
  });

  it('answers the same NOT_FOUND for every failure of the link, before the password', async () => {
    const inviterGone = setUp({ memberships: [] });
    const inviterDemoted = setUp({ memberships: [{ ...THE_MANAGER, managesPractice: false }] });
    const cases = [
      { name: 'unknown token', setup: setUp(), token: 'guessed' },
      { name: 'no account', setup: setUp({ accountEmail: null }), token: tokenOf(INVITATION, 1) },
      {
        name: 'another address',
        setup: setUp({ accountEmail: 'someone@else.example' }),
        token: tokenOf(INVITATION, 1),
      },
      {
        name: 'run out',
        setup: setUp({
          invitations: [invitationOf({ expiresAt: new Date('2026-11-29T10:00:00Z') })],
        }),
        token: tokenOf(INVITATION, 1),
      },
      {
        name: 'withdrawn',
        setup: setUp({
          invitations: [invitationOf({ revokedAt: new Date('2026-11-29T08:00:00Z') })],
        }),
        token: tokenOf(INVITATION, 1),
      },
      {
        name: 'accepted',
        setup: setUp({
          invitations: [invitationOf({ acceptedAt: new Date('2026-11-29T08:00:00Z') })],
        }),
        token: tokenOf(INVITATION, 1),
      },
      { name: 'its inviter left the team', setup: inviterGone, token: tokenOf(INVITATION, 1) },
      {
        name: 'its inviter lost management',
        setup: inviterDemoted,
        token: tokenOf(INVITATION, 1),
      },
    ];
    for (const { name, setup, token } of cases) {
      const failure: unknown = await setup.accept(token).catch((error: unknown) => error);
      // Named in the value, so that a failing case says which one it is.
      expect({
        name,
        failure,
        passwords: setup.attempts.count.mock.calls.length,
        confirmations: setup.platformDb.user.updateMany.mock.calls.length,
        actions: setup.actions(),
      }).toMatchObject({
        name,
        failure: { code: 'NOT_FOUND' },
        passwords: 0,
        confirmations: 0,
        actions: [],
      });
    }
  });

  it('answers NOT_FOUND when the invitation was sent again while the request waited', async () => {
    const { accept, practiceDb, actions } = setUp();
    // The first read sees the old token; under the lock the row has the new one.
    const first = invitationOf();
    practiceDb.staffInvitation.findUnique
      .mockResolvedValueOnce({ ...first })
      .mockResolvedValueOnce({
        ...first,
        tokenVersion: 2,
        tokenHash: sha256(tokenOf(INVITATION, 2)),
      });
    await expect(accept()).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(actions()).toEqual([]);
  });
});
