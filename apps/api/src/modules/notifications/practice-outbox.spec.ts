import type { PinoLogger } from 'nestjs-pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { AuthSecrets } from '../../common/security/auth-secrets.js';
import type { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import type { Env } from '../../config/env.schema.js';
import { MAX_ATTEMPTS } from './domain/outbox.rules.js';
import { PracticeOutbox } from './practice-outbox.js';

const NOW = Temporal.Instant.from('2026-11-29T10:00:00Z');
const PRACTICE = '00000000-0000-4000-8000-0000000000aa';

interface Invitation {
  id: string;
  kind: 'MEMBER' | 'SUPPORT';
  email: string;
  locale: string;
  tokenVersion: number;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
}

function invitationOf(place: Partial<Invitation> = {}): Invitation {
  return {
    id: 'invitation-1',
    kind: 'MEMBER',
    email: 'sara@clinic.example',
    locale: 'en',
    tokenVersion: 1,
    expiresAt: new Date('2026-12-06T10:00:00Z'),
    acceptedAt: null,
    revokedAt: null,
    ...place,
  };
}

function setUp({
  rows = [{ id: 'row-1', attempts: 1, tokenVersion: 1, invitation: invitationOf() }],
  practiceName = { en: 'Al Noor Medical Center' },
  languages = { supportedLocales: ['ar', 'en'], defaultLocale: 'ar' },
  timeZone = 'Asia/Riyadh',
  supportEnabled = true,
  poll = 5,
}: {
  readonly rows?: {
    id: string;
    attempts: number;
    tokenVersion: number;
    invitation: Invitation | null;
  }[];
  readonly practiceName?: unknown;
  readonly languages?: { readonly supportedLocales: string[]; readonly defaultLocale: string };
  readonly timeZone?: string;
  readonly supportEnabled?: boolean;
  readonly poll?: number;
} = {}) {
  const updates: { id: string; data: Record<string, unknown> }[] = [];
  const db = {
    practiceSettings: {
      findUniqueOrThrow: vi.fn(() =>
        Promise.resolve({ ...languages, timeZone, numberingSystem: 'latn', hourCycle: 'h23' }),
      ),
    },
    $queryRaw: vi.fn(() => Promise.resolve(rows.map(({ id, attempts }) => ({ id, attempts })))),
    notificationOutbox: {
      findUnique: vi.fn(({ where }: { where: { id: string } }) => {
        const row = rows.find(({ id }) => id === where.id);
        return Promise.resolve(
          row === undefined
            ? null
            : { tokenVersion: row.tokenVersion, staffInvitation: row.invitation },
        );
      }),
      updateMany: vi.fn(
        ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          updates.push({ id: where.id, data });
          return Promise.resolve({ count: 1 });
        },
      ),
    },
  };
  const runner = {
    runInPractice: vi.fn((id: string, fn: (practice: { id: string }) => Promise<unknown>) =>
      fn({ id }),
    ),
    forEachPractice: vi.fn(async (fn: (practice: { id: string }) => Promise<void>) => {
      await fn({ id: PRACTICE });
      return { succeeded: 1, failed: 0 };
    }),
  };
  const platform = {
    practice: {
      findUnique: vi.fn(() =>
        Promise.resolve(practiceName === null ? null : { name: practiceName }),
      ),
    },
  };
  const secrets = {
    staffInvitationTokenOf: vi.fn((_p: string, id: string, version: number) =>
      Promise.resolve(`token-${id}-${String(version)}`),
    ),
  };
  const sent: { to: string; subject: string; text: string }[] = [];
  const sender = {
    send: vi.fn((email: { to: string; subject: string; text: string }) => {
      sent.push(email);
      return Promise.resolve();
    }),
  };
  const logger = { setContext: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const env = {
    OUTBOX_POLL_SECONDS: poll,
    RELAY_POLL_SECONDS: 900,
    PUBLIC_WEB_URL: 'https://practice.example',
    SUPPORT_ACCESS_ENABLED: supportEnabled,
  } as unknown as Env;
  const outbox = new PracticeOutbox(
    { tx: db } as unknown as PracticeTransactionHost,
    runner as unknown as PracticeRunner,
    platform as unknown as PlatformPrismaService,
    new FixedClock(NOW),
    secrets as unknown as AuthSecrets,
    sender,
    logger as unknown as PinoLogger,
    env,
  );
  return { outbox, db, runner, platform, sender, sent, updates, logger };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('PracticeOutbox', () => {
  it('sends E09 to the invited address with the token of its version, and marks it sent', async () => {
    const { outbox, sent, updates, runner } = setUp();
    await expect(outbox.processDue(PRACTICE)).resolves.toEqual({ succeeded: 1, failed: 0 });
    expect(runner.runInPractice).toHaveBeenCalledWith(PRACTICE, expect.any(Function), {
      purpose: 'job',
    });
    expect(sent[0]?.to).toBe('sara@clinic.example');
    expect(sent[0]?.text).toContain(`#practice=${PRACTICE}&token=token-invitation-1-1`);
    expect(sent[0]?.subject).toContain('Al Noor Medical Center');
    expect(updates).toEqual([
      { id: 'row-1', data: { status: 'SENT', sentAt: new Date('2026-11-29T10:00:00Z') } },
    ]);
  });

  it('sends nothing for an invitation that is gone, accepted, withdrawn, run out or sent again', async () => {
    const { outbox, sent, updates } = setUp({
      rows: [
        { id: 'gone', attempts: 1, tokenVersion: 1, invitation: null },
        {
          id: 'accepted',
          attempts: 1,
          tokenVersion: 1,
          invitation: invitationOf({ acceptedAt: new Date() }),
        },
        {
          id: 'withdrawn',
          attempts: 1,
          tokenVersion: 1,
          invitation: invitationOf({ revokedAt: new Date() }),
        },
        {
          id: 'run-out',
          attempts: 1,
          tokenVersion: 1,
          invitation: invitationOf({ expiresAt: new Date('2026-11-29T10:00:00Z') }),
        },
        {
          id: 'older',
          attempts: 1,
          tokenVersion: 1,
          invitation: invitationOf({ tokenVersion: 2 }),
        },
      ],
    });
    await expect(outbox.processDue(PRACTICE)).resolves.toEqual({ succeeded: 0, failed: 5 });
    expect(sent).toEqual([]);
    expect(updates.map(({ data }) => data.status)).toEqual([
      'FAILED',
      'FAILED',
      'FAILED',
      'FAILED',
      'FAILED',
    ]);
  });

  describe('with a grant of support access (E16)', () => {
    const grant = {
      id: 'row-1',
      attempts: 1,
      tokenVersion: 1,
      invitation: invitationOf({ kind: 'SUPPORT', expiresAt: new Date('2026-12-01T10:00:00Z') }),
    };

    it('says when it ends in the zone of the practice, or in UTC where that cannot be written', async () => {
      const { outbox, sent } = setUp({ rows: [grant] });
      await outbox.processDue(PRACTICE);
      expect(sent[0]?.subject).toContain('Support access to');
      expect(sent[0]?.text).toContain('Tuesday, December 1, 2026 at 13:00 at the latest');
      expect(sent[0]?.text).toContain('&token=token-invitation-1-1&kind=support');
      const broken = setUp({ rows: [grant], timeZone: 'Mars/Olympus_Mons' });
      await broken.outbox.processDue(PRACTICE);
      expect(broken.sent[0]?.text).toContain('Tuesday, December 1, 2026 at 10:00 at the latest');
    });

    it('sends nothing where the installation allows no support access any more', async () => {
      const { outbox, sent, updates } = setUp({ rows: [grant], supportEnabled: false });
      await expect(outbox.processDue(PRACTICE)).resolves.toEqual({ succeeded: 0, failed: 1 });
      expect(sent).toEqual([]);
      expect(updates).toEqual([{ id: 'row-1', data: { status: 'FAILED' } }]);
    });
  });

  it('tries a failed send again later, and gives up after the last attempt', async () => {
    const first = setUp();
    first.sender.send.mockRejectedValueOnce(new Error('smtp down'));
    await first.outbox.processDue(PRACTICE);
    expect(first.updates).toEqual([
      { id: 'row-1', data: { nextAttemptAt: new Date('2026-11-29T10:01:00Z') } },
    ]);
    expect(first.logger.warn).toHaveBeenCalled();
    const last = setUp({
      rows: [{ id: 'row-1', attempts: MAX_ATTEMPTS, tokenVersion: 1, invitation: invitationOf() }],
    });
    last.sender.send.mockRejectedValueOnce(new Error('smtp down'));
    await last.outbox.processDue(PRACTICE);
    expect(last.updates).toEqual([{ id: 'row-1', data: { status: 'FAILED' } }]);
  });

  it('invites in the default language when the practice gave up the one it invited in (M01)', async () => {
    const { outbox, sent } = setUp({
      practiceName: { de: 'Praxis an der Weser', en: 'Practice on the Weser' },
      languages: { supportedLocales: ['de'], defaultLocale: 'de' },
    });
    await outbox.processDue(PRACTICE);
    expect(sent[0]?.subject).toContain('Praxis an der Weser');
    expect(sent[0]?.text).toContain('https://practice.example/de/');
  });

  it('names the practice in its default language, or the product when the registry has no name', async () => {
    const other = setUp({ practiceName: { ar: 'مركز النور الطبي' } });
    await other.outbox.processDue(PRACTICE);
    expect(other.sent[0]?.subject).toContain('مركز النور الطبي');
    const none = setUp({ practiceName: null });
    await none.outbox.processDue(PRACTICE);
    expect(none.sent[0]?.subject).toContain('MediBooker');
  });

  it('runs a practice once more when a kick comes during its run, and never in tests that drive it', async () => {
    const { outbox, runner } = setUp();
    outbox.kick(PRACTICE);
    outbox.kick(PRACTICE);
    await vi.waitFor(() => {
      expect(runner.runInPractice).toHaveBeenCalledTimes(2);
    });
    const quiet = setUp({ poll: 0 });
    quiet.outbox.kick(PRACTICE);
    quiet.outbox.onApplicationBootstrap();
    expect(quiet.runner.runInPractice).not.toHaveBeenCalled();
  });

  it('logs a kick whose run fails, and goes on', async () => {
    const { outbox, runner, logger } = setUp();
    runner.runInPractice.mockRejectedValueOnce(new Error('practice down'));
    outbox.kick(PRACTICE);
    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ practiceId: PRACTICE }),
        'practice e-mails not processed',
      );
    });
  });

  it('sweeps every practice on its timer, and stops with the application', async () => {
    vi.useFakeTimers();
    const { outbox, runner, logger } = setUp();
    outbox.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(900_000);
    expect(runner.forEachPractice).toHaveBeenCalledTimes(1);
    runner.forEachPractice.mockRejectedValueOnce(new Error('registry down'));
    await vi.advanceTimersByTimeAsync(900_000);
    expect(logger.error).toHaveBeenCalledWith(expect.anything(), 'practice e-mails not processed');
    outbox.onApplicationShutdown();
    await vi.advanceTimersByTimeAsync(900_000);
    expect(runner.forEachPractice).toHaveBeenCalledTimes(2);
  });
});
