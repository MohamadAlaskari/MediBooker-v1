import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../context/request-context.js';
import type { PlatformPrismaService } from '../database/platform-prisma.service.js';
import { FixedClock } from '../time/fixed-clock.js';
import { PracticeAccessIndex } from './practice-access-index.js';
import { PracticeAudit } from './practice-audit.js';
import type { SupportStanding } from './practice-context.js';
import type { PracticeKeys } from './practice-keys.js';
import type { PracticeTransactionHost } from './practice-transactional.adapter.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const NOW = Temporal.Instant.from('2026-11-15T07:00:00Z');
const USER = '00000000-0000-4000-8000-000000000001';
const PRACTICE = '00000000-0000-4000-8000-00000000000a';
/** A support access ends without anybody clearing its row (M03 part 3b). */
const NOT_RUN_OUT = [{ expiresAt: null }, { expiresAt: { gt: new Date(NOW.epochMilliseconds) } }];

function setUp() {
  const findMany = vi.fn();
  const findUnique = vi.fn();
  const executeRaw = vi.fn().mockResolvedValue(1);
  const platform = {
    practiceAccess: { findMany },
    user: { findUnique },
    $executeRaw: executeRaw,
  } as unknown as PlatformPrismaService;
  return {
    index: new PracticeAccessIndex(platform, new FixedClock(NOW)),
    findMany,
    findUnique,
    executeRaw,
  };
}

describe('PracticeAccessIndex', () => {
  it('reads only active rows of this person in this practice that have not run out', async () => {
    const { index, findMany } = setUp();
    findMany.mockResolvedValue([{ capacity: 'PATIENT' }]);
    await expect(index.capacitiesOf(USER, PRACTICE)).resolves.toEqual(['PATIENT']);
    expect(findMany).toHaveBeenCalledWith({
      where: { userId: USER, practiceId: PRACTICE, active: true, OR: NOT_RUN_OUT },
      select: { capacity: true },
    });
  });

  it('lists the practices of a person with their current slug, or none', async () => {
    const { index, findMany } = setUp();
    findMany.mockResolvedValue([
      {
        capacity: 'PATIENT',
        practice: { id: PRACTICE, name: { en: 'A' }, slugs: [{ slug: 'al-noor' }] },
      },
      { capacity: 'STAFF', practice: { id: 'other', name: {}, slugs: [] } },
    ]);
    await expect(index.practicesOf(USER)).resolves.toEqual([
      { id: PRACTICE, slug: 'al-noor', name: { en: 'A' }, capacity: 'PATIENT' },
      { id: 'other', slug: null, name: {}, capacity: 'STAFF' },
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: USER, active: true, OR: NOT_RUN_OUT }) as object,
      }),
    );
  });

  it.each([
    [{ emailVerifiedAt: new Date() }, true],
    [{ emailVerifiedAt: null }, false],
    [null, false],
  ])('takes a confirmed address only from the row: %j', async (row, expected) => {
    const { index, findUnique } = setUp();
    findUnique.mockResolvedValue(row);
    await expect(index.isVerified(USER)).resolves.toBe(expected);
  });

  it('applies an event in one statement, which ignores an older version', async () => {
    const { index, executeRaw } = setUp();
    await index.apply(PRACTICE, 7n, { userId: USER, capacity: 'PATIENT', active: true });
    const [statement, ...values] = executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(statement.join('?')).toContain(
      'WHERE practice_access.source_version < EXCLUDED.source_version',
    );
    expect(statement.join('?')).toContain('FROM users WHERE id =');
    expect(values).toEqual(expect.arrayContaining([PRACTICE, 'PATIENT', true, null, 7n, USER]));
  });

  it('keeps when a support access ends by itself, and forgets it with the next change', async () => {
    const { index, executeRaw } = setUp();
    await index.apply(PRACTICE, 8n, {
      userId: USER,
      capacity: 'STAFF',
      active: true,
      expiresAt: '2026-11-16T07:00:00Z',
    });
    const [statement, ...values] = executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(statement.join('?')).toContain('expires_at = EXCLUDED.expires_at');
    expect(values).toContainEqual(new Date('2026-11-16T07:00:00Z'));
  });
});

/** What these tests read of an audit row. */
interface MarkedRow {
  readonly support: boolean;
}

describe('PracticeAudit', () => {
  function audit() {
    const create = vi.fn<(row: { data: MarkedRow }) => Promise<object>>().mockResolvedValue({});
    const createMany = vi
      .fn<(rows: { data: MarkedRow[] }) => Promise<object>>()
      .mockResolvedValue({});
    const keyedHash = vi.fn().mockResolvedValue('hash');
    const txHost = {
      tx: { auditEvent: { create, createMany } },
    } as unknown as PracticeTransactionHost;
    const keys = { keyedHash } as unknown as PracticeKeys;
    return {
      audit: new PracticeAudit(txHost, new FixedClock(NOW), keys, cls),
      create,
      createMany,
      keyedHash,
    };
  }

  /** As a request of a member of the team, or of support. */
  const asStaff = (support: SupportStanding | null, work: () => Promise<void>): Promise<void> =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: PRACTICE, market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: 'membership',
          role: 'STAFF',
          managesPractice: false,
          providerId: null,
          support,
        },
      });
      return work();
    });

  it('hashes an address with a key of the practice, and only when there is one', async () => {
    const context = audit();
    await expect(context.audit.ipHashOf(PRACTICE, '203.0.113.9')).resolves.toBe('hash');
    expect(context.keyedHash).toHaveBeenCalledWith(PRACTICE, 'ip-address', '203.0.113.9');
    await expect(context.audit.ipHashOf(PRACTICE, undefined)).resolves.toBeNull();
  });

  it('writes ids and a constant, at the time of the clock', async () => {
    const context = audit();
    await context.audit.record({
      userId: USER,
      action: 'patient.join',
      subjectId: 'patient-1',
      ipHash: 'hash',
    });
    expect(context.create).toHaveBeenCalledWith({
      data: {
        at: new Date(NOW.epochMilliseconds),
        actor: `user:${USER}`,
        action: 'patient.join',
        subjectId: 'patient-1',
        ipHash: 'hash',
        support: false,
      },
    });
  });

  it('marks what is done under a support access by itself, one row or many (ADR 0005 §9.4)', async () => {
    const { audit: log, create, createMany } = audit();
    const entry = { userId: USER, action: 'patient.list', ipHash: null };
    const both = async (): Promise<void> => {
      await log.record({ ...entry, subjectId: 'patient-1' });
      await log.recordEach({ ...entry, subjectIds: ['patient-1', 'patient-2'] });
    };
    await asStaff({ endsAt: Temporal.Instant.from('2026-11-16T07:00:00Z'), areas: ['DESK'] }, both);
    await asStaff(null, both);
    const marks = [
      ...create.mock.calls.map(([{ data }]) => data.support),
      ...createMany.mock.calls.flatMap(([{ data }]) => data.map(({ support }) => support)),
    ];
    expect(marks).toEqual([true, false, true, true, false, false]);
  });

  it('marks a step of a support access that nobody from support takes, also by command', async () => {
    const { audit: log, create } = audit();
    await asStaff(null, () =>
      log.record({
        userId: USER,
        action: 'staff.support.grant',
        subjectId: 'grant-1',
        ipHash: null,
        support: true,
      }),
    );
    await log.recordOperator({
      operator: 'local:somebody',
      action: 'staff.support.end',
      subjectId: 'grant-1',
      support: true,
    });
    await log.recordOperator({
      operator: 'local:somebody',
      action: 'staff.role.set',
      subjectId: 'membership',
    });
    expect(create.mock.calls.map(([{ data }]) => data.support)).toEqual([true, true, false]);
  });
});
