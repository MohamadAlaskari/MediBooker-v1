import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import { ClsServiceManager } from 'nestjs-cls';
import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import type { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { type AuthSecrets, sha256 } from '../../common/security/auth-secrets.js';
import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { PracticeUnavailableError } from '../../common/tenancy/practice-errors.js';
import type { PracticeKeys } from '../../common/tenancy/practice-keys.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import type { Env } from '../../config/env.schema.js';
import type { PracticeNotifications } from '../notifications/practice-notifications.js';
import type { PracticeOutbox } from '../notifications/practice-outbox.js';
import {
  MAX_DAILY_SENDS_TO_ADDRESS,
  MAX_OPEN_INVITATIONS,
  MAX_SENDS,
} from './domain/invitation.rules.js';
import { reasonContextOf, SUPPORT_AUDIT } from './domain/support-access.rules.js';
import { SupportAccess } from './support-access.service.js';
import type { Team } from './team.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const NOW = Temporal.Instant.from('2026-12-02T09:15:00Z');
const PRACTICE = 'practice-a';
const MANAGER = '00000000-0000-4000-8000-000000000001';
const MANAGER_USER = 'user-manager';
const SUPPORT_USER = 'user-support';
const GRANT = '00000000-0000-4000-8000-0000000000a1';
const UNKNOWN = '00000000-0000-4000-8000-0000000000ff';
const PLACE = '00000000-0000-4000-8000-0000000000b1';
const ACTOR = { userId: MANAGER_USER, sessionId: 's', amr: ['pwd', 'otp'] };
const ADDRESS = 'jonas@support.example';

interface GrantRow {
  id: string;
  kind: 'MEMBER' | 'SUPPORT';
  email: string;
  reasonEncrypted: string | null;
  supportAreas: ('SETTINGS' | 'DESK')[];
  tokenHash: string;
  tokenVersion: number;
  sendCount: number;
  invitedById: string;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedById: string | null;
  membershipId: string | null;
  revokedAt: Date | null;
  endedAt: Date | null;
  endedById: string | null;
}

interface PlaceRow {
  id: string;
  userId: string;
  kind: 'MEMBER' | 'SUPPORT';
  status: 'ACTIVE' | 'DISABLED';
  expiresAt: Date | null;
}

/** A seal a test can read: the plaintext with the context it is bound to. */
function sealOf(reason: string, context: string): string {
  return `sealed|${context}|${reason}`;
}

function grantOf(place: Partial<GrantRow> = {}): GrantRow {
  return {
    id: GRANT,
    kind: 'SUPPORT',
    email: ADDRESS,
    reasonEncrypted: sealOf('The times on Friday look wrong', reasonContextOf(place.id ?? GRANT)),
    supportAreas: ['SETTINGS'],
    tokenHash: 'hash-of-before',
    tokenVersion: 1,
    sendCount: 1,
    invitedById: MANAGER_USER,
    createdAt: new Date('2026-12-02T08:15:00Z'),
    expiresAt: new Date('2026-12-03T08:15:00Z'),
    acceptedAt: null,
    acceptedById: null,
    membershipId: null,
    revokedAt: null,
    endedAt: null,
    endedById: null,
    ...place,
  };
}

/** A grant that was accepted, and runs. */
const RUNS = {
  acceptedAt: new Date('2026-12-02T08:30:00Z'),
  acceptedById: SUPPORT_USER,
  membershipId: PLACE,
};

function placeOf(place: Partial<PlaceRow> = {}): PlaceRow {
  return {
    id: PLACE,
    userId: SUPPORT_USER,
    kind: 'SUPPORT',
    status: 'ACTIVE',
    expiresAt: new Date('2026-12-03T08:15:00Z'),
    ...place,
  };
}

function setUp({
  grants = [grantOf()],
  places = [],
  manages = true,
  enabled = true,
  maxHours = 72,
  sentToAddress = 0,
}: {
  readonly grants?: GrantRow[];
  readonly places?: PlaceRow[];
  readonly manages?: boolean;
  readonly enabled?: boolean;
  readonly maxHours?: number;
  readonly sentToAddress?: number;
} = {}) {
  const queries: string[] = [];
  const isOpen = (row: GrantRow): boolean => row.acceptedAt === null && row.revokedAt === null;
  const practiceDb = {
    $executeRaw: vi.fn((strings: TemplateStringsArray) => {
      queries.push(strings.join('?'));
      return Promise.resolve(1);
    }),
    $queryRaw: vi.fn((strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      queries.push(sql);
      if (sql.includes('FOR SHARE')) {
        return Promise.resolve([{ manages_practice: manages, active: true }]);
      }
      return Promise.resolve(
        sql.includes('notification_outbox')
          ? [{ address: BigInt(sentToAddress), practice: BigInt(sentToAddress) }]
          : [],
      );
    }),
    staffInvitation: {
      findMany: vi.fn(({ where }: { where: { kind: string } }) =>
        Promise.resolve(grants.filter(({ kind }) => kind === where.kind)),
      ),
      findFirst: vi.fn(({ where }: { where: { id?: string; kind?: string; email?: string } }) => {
        const row = grants.find((grant) =>
          where.id === undefined
            ? grant.email === where.email && isOpen(grant)
            : grant.id === where.id && grant.kind === where.kind,
        );
        return Promise.resolve(row === undefined ? null : { ...row });
      }),
      count: vi.fn(() => Promise.resolve(grants.filter(isOpen).length)),
      create: vi.fn(({ data }: { data: Partial<GrantRow> }) => {
        grants.push(grantOf(data));
        return Promise.resolve({});
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<GrantRow> }) => {
        const row = grants.find(({ id }) => id === where.id);
        if (row !== undefined) Object.assign(row, data);
        return Promise.resolve(row);
      }),
    },
    membership: {
      findUnique: vi.fn(({ where }: { where: { userId: string } }) =>
        Promise.resolve(places.find(({ userId }) => userId === where.userId) ?? null),
      ),
      findUniqueOrThrow: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(places.find(({ id }) => id === where.id)),
      ),
      updateMany: vi.fn(
        ({ where, data }: { where: Partial<PlaceRow>; data: Partial<PlaceRow> }) => {
          const found = places.filter(
            ({ id, kind, status }) =>
              id === where.id && kind === where.kind && status === where.status,
          );
          for (const place of found) Object.assign(place, data);
          return Promise.resolve({ count: found.length });
        },
      ),
    },
    practiceSettings: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        timeZone: 'Asia/Riyadh',
        numberingSystem: 'latn',
        hourCycle: 'h23',
        supportedLocales: ['ar', 'en'],
      }),
    },
  };
  const accounts = [
    {
      id: MANAGER_USER,
      email: 'rania@clinic.example',
      profile: { firstName: 'Rania', lastName: 'Saad' },
    },
    {
      id: SUPPORT_USER,
      email: ADDRESS,
      profile: null as { firstName: string; lastName: string } | null,
    },
  ];
  const platform = {
    user: {
      findUnique: vi.fn(({ where }: { where: { email: string } }) =>
        Promise.resolve(accounts.find(({ email }) => email === where.email) ?? null),
      ),
      findMany: vi.fn(({ where }: { where: { id: { in: string[] } } }) =>
        Promise.resolve(accounts.filter(({ id }) => where.id.in.includes(id))),
      ),
    },
  };
  const relay = {
    recordAccessChange: vi.fn().mockResolvedValue(7n),
    applyNow: vi.fn().mockResolvedValue(undefined),
    recordRevocation: vi.fn().mockResolvedValue(8n),
    journalNow: vi.fn().mockResolvedValue(undefined),
  };
  const audit = {
    record: vi.fn<(entry: object) => Promise<void>>().mockResolvedValue(undefined),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const keys = {
    encrypt: vi.fn((_practice: string, reason: string, context: string) =>
      Promise.resolve(sealOf(reason, context)),
    ),
    decrypt: vi.fn((_practice: string, sealed: string, context: string) => {
      const [, sealedFor, reason] = sealed.split('|');
      return sealedFor === context && reason !== undefined
        ? Promise.resolve(reason)
        : Promise.reject(new Error('sealed for another row'));
    }),
  };
  const secrets = {
    staffInvitationTokenOf: vi.fn((practice: string, id: string, version: number) =>
      Promise.resolve(`token-${practice}-${id}-${String(version)}`),
    ),
  };
  const notifications = { enqueueStaffInvitation: vi.fn().mockResolvedValue(undefined) };
  const outbox = { kick: vi.fn() };
  const team = { endSessions: vi.fn().mockResolvedValue(undefined) };
  const logger = { setContext: vi.fn(), error: vi.fn() };
  const practiceTx = {
    tx: practiceDb,
    withTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
  } as unknown as PracticeTransactionHost;
  const service = new SupportAccess(
    practiceTx,
    platform as unknown as PlatformPrismaService,
    relay as unknown as IntegrationRelay,
    audit as unknown as PracticeAudit,
    keys as unknown as PracticeKeys,
    secrets as unknown as AuthSecrets,
    notifications as unknown as PracticeNotifications,
    outbox as unknown as PracticeOutbox,
    team as unknown as Team,
    new FixedClock(NOW),
    cls,
    logger as unknown as PinoLogger,
    { SUPPORT_ACCESS_ENABLED: enabled, SUPPORT_ACCESS_MAX_HOURS: maxHours } as Env,
  );
  /** As a request of someone with practice management. */
  const ask = <T>(work: (access: SupportAccess) => Promise<T>): Promise<T> =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: PRACTICE, market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: MANAGER,
          role: 'STAFF',
          managesPractice: true,
          providerId: null,
          support: null,
        },
      });
      return work(service);
    });
  return {
    ask,
    grants,
    places,
    accounts,
    queries,
    practiceDb,
    relay,
    audit,
    keys,
    secrets,
    notifications,
    outbox,
    team,
    logger,
  };
}

const INPUT = {
  email: 'Jonas@Support.Example',
  reason: '  The times on Friday look wrong ',
  areas: ['SETTINGS'] as const,
  hours: 24,
  locale: 'en',
};

describe('SupportAccess.grant (ADR 0005 §9.4)', () => {
  it('lets an address in for the hours it names, with a sealed reason, E16 and a marked row', async () => {
    const { ask, grants, practiceDb, notifications, outbox, audit, queries } = setUp({
      grants: [],
    });
    const granted = await ask((access) => access.grant(ACTOR, INPUT, '203.0.113.9'));
    const id = grants[0]?.id ?? '';
    expect(practiceDb.staffInvitation.create).toHaveBeenCalledWith({
      data: {
        id,
        kind: 'SUPPORT',
        email: ADDRESS,
        role: 'STAFF',
        managesPractice: false,
        reasonEncrypted: sealOf('The times on Friday look wrong', `support-access:${id}:reason`),
        supportAreas: ['SETTINGS'],
        locale: 'en',
        tokenHash: sha256(`token-${PRACTICE}-${id}-1`),
        invitedById: MANAGER_USER,
        createdAt: new Date('2026-12-02T09:15:00Z'),
        expiresAt: new Date('2026-12-03T09:15:00Z'),
      },
    });
    expect(notifications.enqueueStaffInvitation).toHaveBeenCalledWith(id, 1);
    expect(outbox.kick).toHaveBeenCalledWith(PRACTICE);
    expect(audit.record.mock.calls).toEqual([
      [
        {
          userId: MANAGER_USER,
          action: SUPPORT_AUDIT.grant,
          subjectId: id,
          ipHash: 'ip-hash',
          support: true,
        },
      ],
    ]);
    expect(queries[0]).toContain('pg_advisory_xact_lock');
    expect(granted).toEqual({
      id,
      email: ADDRESS,
      name: null,
      reason: 'The times on Friday look wrong',
      areas: ['SETTINGS'],
      state: 'INVITED',
      grantedBy: 'Rania Saad',
      createdAt: '2026-12-02T09:15:00Z',
      acceptedAt: null,
      membershipId: null,
      endsAt: '2026-12-03T09:15:00Z',
      endedAt: null,
      endedBy: null,
      canResend: true,
    });
  });

  it('grants nothing where the installation allows none, or for longer than it allows', async () => {
    const off = setUp({ grants: [], enabled: false });
    await expect(off.ask((access) => access.grant(ACTOR, INPUT, undefined))).rejects.toMatchObject({
      code: 'SUPPORT_ACCESS_DISABLED',
    });
    const short = setUp({ grants: [], maxHours: 8 });
    await expect(
      short.ask((access) => access.grant(ACTOR, INPUT, undefined)),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [{ field: 'hours', code: 'TOO_LARGE', params: { max: 8 } }],
    });
    expect([...off.grants, ...short.grants]).toEqual([]);
  });

  it('is for someone from outside without an access that is open or runs', async () => {
    for (const [places, code] of [
      [[placeOf({ kind: 'MEMBER', expiresAt: null })], 'ALREADY_A_MEMBER'],
      [[placeOf({ kind: 'MEMBER', expiresAt: null, status: 'DISABLED' })], 'ALREADY_A_MEMBER'],
      [[placeOf()], 'ALREADY_INVITED'],
    ] as const) {
      const { ask } = setUp({ grants: [], places: [...places] });
      await expect(ask((access) => access.grant(ACTOR, INPUT, undefined))).rejects.toMatchObject({
        code,
      });
    }
    const open = setUp();
    await expect(open.ask((access) => access.grant(ACTOR, INPUT, undefined))).rejects.toMatchObject(
      {
        code: 'ALREADY_INVITED',
      },
    );
  });

  it('lets somebody in again once the access of before is over', async () => {
    for (const over of [
      { status: 'DISABLED' as const },
      { expiresAt: new Date('2026-12-02T09:15:00Z') },
    ]) {
      const { ask } = setUp({ grants: [], places: [placeOf(over)] });
      await expect(ask((access) => access.grant(ACTOR, INPUT, undefined))).resolves.toMatchObject({
        state: 'INVITED',
      });
    }
  });

  it('keeps to the limits of invitations, and to the management of the caller', async () => {
    const full = setUp({
      grants: Array.from({ length: MAX_OPEN_INVITATIONS }, (_, index) =>
        grantOf({ id: `grant-${String(index)}`, email: `p${String(index)}@support.example` }),
      ),
    });
    const busy = setUp({ grants: [], sentToAddress: MAX_DAILY_SENDS_TO_ADDRESS });
    for (const { ask } of [full, busy]) {
      await expect(ask((access) => access.grant(ACTOR, INPUT, undefined))).rejects.toMatchObject({
        code: 'INVITATION_LIMIT_REACHED',
      });
    }
    const demoted = setUp({ grants: [], manages: false });
    await expect(
      demoted.ask((access) => access.grant(ACTOR, INPUT, undefined)),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('answers ALREADY_INVITED when the index refuses a second open one', async () => {
    const { ask, practiceDb } = setUp({ grants: [] });
    practiceDb.staffInvitation.create
      .mockRejectedValueOnce(
        new PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: '7' }),
      )
      .mockRejectedValueOnce(new Error('connection lost'));
    await expect(ask((access) => access.grant(ACTOR, INPUT, undefined))).rejects.toMatchObject({
      code: 'ALREADY_INVITED',
    });
    await expect(ask((access) => access.grant(ACTOR, INPUT, undefined))).rejects.toThrow(
      'connection lost',
    );
  });
});

describe('SupportAccess.resend', () => {
  it('sends a new link, and does not move the end', async () => {
    const { ask, grants, notifications, audit, outbox } = setUp();
    const sent = await ask((access) => access.resend(ACTOR, GRANT, undefined));
    expect(grants[0]).toMatchObject({
      tokenVersion: 2,
      tokenHash: sha256(`token-${PRACTICE}-${GRANT}-2`),
      sendCount: 2,
      expiresAt: new Date('2026-12-03T08:15:00Z'),
    });
    expect(notifications.enqueueStaffInvitation).toHaveBeenCalledWith(GRANT, 2);
    expect(outbox.kick).toHaveBeenCalledWith(PRACTICE);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: SUPPORT_AUDIT.resend, subjectId: GRANT, support: true }),
    );
    expect(sent).toMatchObject({ state: 'INVITED', endsAt: '2026-12-03T08:15:00Z' });
  });

  it('refuses one that is accepted or over, an invitation to the team and an unknown one', async () => {
    for (const grant of [
      grantOf(RUNS),
      grantOf({ revokedAt: new Date() }),
      grantOf({ expiresAt: new Date('2026-12-02T09:15:00Z') }),
      grantOf({ kind: 'MEMBER' }),
    ]) {
      const { ask } = setUp({ grants: [grant] });
      await expect(ask((access) => access.resend(ACTOR, GRANT, undefined))).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
    const { ask } = setUp();
    for (const id of ['not-a-uuid', UNKNOWN]) {
      await expect(ask((access) => access.resend(ACTOR, id, undefined))).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
  });

  it('keeps to the sends, to people from outside and to what the installation allows', async () => {
    const cases = [
      [{ grants: [grantOf({ sendCount: MAX_SENDS })] }, 'INVITATION_LIMIT_REACHED'],
      [{ sentToAddress: MAX_DAILY_SENDS_TO_ADDRESS }, 'INVITATION_LIMIT_REACHED'],
      [{ places: [placeOf({ kind: 'MEMBER', expiresAt: null })] }, 'ALREADY_A_MEMBER'],
      [{ enabled: false }, 'SUPPORT_ACCESS_DISABLED'],
    ] as const;
    for (const [place, code] of cases) {
      const { ask } = setUp({ ...place } as Parameters<typeof setUp>[0]);
      await expect(ask((access) => access.resend(ACTOR, GRANT, undefined))).rejects.toMatchObject({
        code,
      });
    }
  });
});

describe('SupportAccess.end', () => {
  it('ends a running access on the next request, in the index, and with every session', async () => {
    const { ask, grants, places, relay, team, audit } = setUp({
      grants: [grantOf(RUNS)],
      places: [placeOf()],
    });
    const ended = await ask((access) => access.end(ACTOR, GRANT, undefined));
    expect(ended).toMatchObject({
      state: 'ENDED',
      endedAt: '2026-12-02T09:15:00Z',
      endedBy: 'Rania Saad',
    });
    expect(grants[0]).toMatchObject({ endedById: MANAGER_USER, revokedAt: null });
    expect(places[0]?.status).toBe('DISABLED');
    const change = { userId: SUPPORT_USER, capacity: 'STAFF', active: false };
    expect(relay.recordAccessChange).toHaveBeenCalledWith(change);
    expect(relay.applyNow).toHaveBeenCalledWith(PRACTICE, 7n, change);
    expect(relay.journalNow).toHaveBeenCalledWith(PRACTICE, 8n, {
      kind: 'MEMBERSHIP_REMOVED',
      subjectId: PLACE,
      occurredAt: '2026-12-02T09:15:00Z',
    });
    expect(team.endSessions).toHaveBeenCalledWith(
      ACTOR,
      expect.objectContaining({ id: PLACE, userId: SUPPORT_USER }),
    );
    expect(audit.record.mock.calls).toEqual([
      [expect.objectContaining({ action: SUPPORT_AUDIT.end, subjectId: GRANT, support: true })],
    ]);
  });

  it('withdraws one nobody accepted yet: there is no access and no session to end', async () => {
    const { ask, grants, relay, team, audit } = setUp();
    await expect(ask((access) => access.end(ACTOR, GRANT, undefined))).resolves.toMatchObject({
      state: 'ENDED',
      endedBy: 'Rania Saad',
    });
    expect(grants[0]).toMatchObject({
      revokedAt: new Date('2026-12-02T09:15:00Z'),
      endedAt: null,
      endedById: MANAGER_USER,
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: SUPPORT_AUDIT.withdraw }),
    );
    expect(relay.recordAccessChange).not.toHaveBeenCalled();
    expect(team.endSessions).not.toHaveBeenCalled();
  });

  it('changes nothing once it is over, and works where the installation allows none any more', async () => {
    const { ask, audit, team } = setUp({
      grants: [grantOf(RUNS)],
      places: [placeOf()],
      enabled: false,
    });
    await ask((access) => access.end(ACTOR, GRANT, undefined));
    await ask((access) => access.end(ACTOR, GRANT, undefined));
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(team.endSessions).toHaveBeenCalledTimes(1);
  });

  it('ends the grant also where its membership is ended already or became a member’s', async () => {
    for (const places of [
      [placeOf({ status: 'DISABLED' })],
      [placeOf({ kind: 'MEMBER', expiresAt: null })],
    ]) {
      const { ask, team } = setUp({ grants: [grantOf(RUNS)], places });
      const before = places[0]?.status;
      await expect(ask((access) => access.end(ACTOR, GRANT, undefined))).resolves.toMatchObject({
        state: 'ENDED',
      });
      expect(places[0]?.status).toBe(before);
      expect(team.endSessions).not.toHaveBeenCalled();
    }
    const without = setUp({ grants: [grantOf({ ...RUNS, membershipId: null })] });
    await without.ask((access) => access.end(ACTOR, GRANT, undefined));
    expect(without.relay.recordAccessChange).not.toHaveBeenCalled();
  });

  it('refuses an unknown one, an invitation to the team, and a caller without management now', async () => {
    const { ask } = setUp({ grants: [grantOf({ kind: 'MEMBER' })] });
    for (const id of ['not-a-uuid', UNKNOWN, GRANT]) {
      await expect(ask((access) => access.end(ACTOR, id, undefined))).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
    const demoted = setUp({ manages: false });
    await expect(
      demoted.ask((access) => access.end(ACTOR, GRANT, undefined)),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe('SupportAccess.list', () => {
  it('shows what is open, runs and was, with the reason and who did what', async () => {
    const { ask, accounts } = setUp({
      enabled: false,
      grants: [
        grantOf(),
        grantOf({ id: 'runs', ...RUNS, email: 'mira@support.example' }),
        grantOf({
          id: 'ran-out',
          ...RUNS,
          expiresAt: new Date('2026-12-02T09:00:00Z'),
          invitedById: 'deleted-account',
        }),
        grantOf({ id: 'team', kind: 'MEMBER' }),
      ],
    });
    const [, support] = accounts;
    if (support !== undefined) support.profile = { firstName: 'Jonas', lastName: 'Berg' };
    const list = await ask((access) => access.list());
    expect(list).toMatchObject({
      enabled: false,
      maxHours: 72,
      locales: ['ar', 'en'],
      timeZone: 'Asia/Riyadh',
      numberingSystem: 'latn',
      hourCycle: 'h23',
    });
    expect(list.grants).toMatchObject([
      { id: GRANT, state: 'INVITED', name: null, membershipId: null, canResend: true },
      {
        id: 'runs',
        state: 'ACTIVE',
        name: 'Jonas Berg',
        membershipId: RUNS.membershipId,
        canResend: false,
      },
      {
        id: 'ran-out',
        state: 'ENDED',
        membershipId: null,
        grantedBy: null,
        endedAt: '2026-12-02T09:00:00Z',
        endedBy: null,
      },
    ]);
    expect(new Set(list.grants.map(({ reason }) => reason))).toEqual(
      new Set(['The times on Friday look wrong']),
    );
  });

  it('shows an access whose reason cannot be opened any more, and lets it be ended', async () => {
    const { ask, logger, places } = setUp({
      grants: [
        grantOf({ id: 'readable' }),
        grantOf({ ...RUNS, reasonEncrypted: sealOf('of another row', 'another context') }),
      ],
      places: [placeOf()],
    });
    const list = await ask((access) => access.list());
    expect(list.grants.map(({ reason, state }) => [reason, state])).toEqual([
      ['The times on Friday look wrong', 'INVITED'],
      [null, 'ACTIVE'],
    ]);
    expect(logger.error).toHaveBeenCalledOnce();
    await expect(ask((access) => access.end(ACTOR, GRANT, undefined))).resolves.toMatchObject({
      state: 'ENDED',
      reason: null,
    });
    expect(places[0]?.status).toBe('DISABLED');
  });

  it('is unavailable while the practice’s keys cannot be read', async () => {
    const { ask, keys, logger } = setUp();
    const away = new PracticeUnavailableError(PRACTICE, 'PRACTICE_SECRET_UNAVAILABLE');
    keys.decrypt.mockRejectedValueOnce(away);
    await expect(ask((access) => access.list())).rejects.toBe(away);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('asks for no accounts without a grant', async () => {
    const { ask } = setUp({ grants: [] });
    await expect(ask((access) => access.list())).resolves.toMatchObject({ grants: [] });
  });
});
