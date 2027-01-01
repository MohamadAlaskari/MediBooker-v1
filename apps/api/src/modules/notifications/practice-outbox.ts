import { InjectTransactionHost } from '@nestjs-cls/transactional';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { AuthSecrets } from '../../common/security/auth-secrets.js';
import { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf, instantOf } from '../../common/time/convert.js';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';
import { negotiateLocale, textFor } from '../public-practice/domain/locale.js';
import type { OutboxResult } from './account-outbox.js';
import { LEASE_MINUTES, nextAttemptAfter } from './domain/outbox.rules.js';
import { EmailSender } from './email-sender.js';
import { canWrite, WRITING_FALLBACK } from './practice-writing.js';
import { renderStaffInvitationEmail } from './staff-invitation-email.js';
import { renderSupportInvitationEmail } from './support-invitation-email.js';

const BATCH_SIZE = 20;
const CONCURRENCY = 4;

/**
 * Sends the queued e-mails of each practice (ADR 0005 §1.2): E09, and E16 for a grant of support
 * access, now; the appointment e-mails with N01. A run takes one practice's due rows with `FOR UPDATE SKIP LOCKED` and a lease in one short
 * statement, then sends outside any transaction, as the account outbox does: several instances share
 * the work, and a run that dies leaves rows that come back when the lease ends. A change kicks its
 * practice after its commit; a sweep of every practice each RELAY_POLL_SECONDS takes what a failure,
 * a retry or a restart left, so a visit does not open every practice's client every few seconds.
 */
@Injectable()
export class PracticeOutbox implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private sweeping = false;
  private readonly running = new Set<string>();
  private readonly again = new Set<string>();

  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly runner: PracticeRunner,
    private readonly platform: PlatformPrismaService,
    private readonly clock: Clock,
    private readonly secrets: AuthSecrets,
    private readonly sender: EmailSender,
    private readonly logger: PinoLogger,
    @Inject(ENV) private readonly env: Env,
  ) {
    logger.setContext(PracticeOutbox.name);
  }

  onApplicationBootstrap(): void {
    if (this.env.OUTBOX_POLL_SECONDS === 0 || this.env.RELAY_POLL_SECONDS === 0) return;
    this.timer = setInterval(() => {
      void this.sweep();
    }, this.env.RELAY_POLL_SECONDS * 1000);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  /**
   * After a commit that queued an e-mail of this practice: sent soon, and the request never waits
   * for it or fails with it. A kick during a run of the same practice makes the run go once more.
   * Off where the outbox does not poll (tests drive processDue themselves).
   */
  kick(practiceId: string): void {
    if (this.env.OUTBOX_POLL_SECONDS === 0) return;
    void this.runFor(practiceId);
  }

  /** The due e-mails of one practice now: what a kick runs, and what the tests drive. */
  processDue(practiceId: string): Promise<OutboxResult> {
    return this.runner.runInPractice(practiceId, ({ id }) => this.sendDue(id), {
      purpose: 'job',
    });
  }

  private async runFor(practiceId: string): Promise<void> {
    if (this.running.has(practiceId)) {
      this.again.add(practiceId);
      return;
    }
    this.running.add(practiceId);
    try {
      let more = true;
      while (more) {
        this.again.delete(practiceId);
        await this.processDue(practiceId);
        more = this.again.has(practiceId);
      }
    } catch (error) {
      this.logger.warn({ err: error, practiceId }, 'practice e-mails not processed');
    } finally {
      this.running.delete(practiceId);
    }
  }

  /** One run over every active practice. Never rejects, and never overlaps with itself. */
  private async sweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      await this.runner.forEachPractice(
        async ({ id }) => {
          await this.sendDue(id);
        },
        { concurrency: CONCURRENCY },
      );
    } catch (error) {
      this.logger.error({ err: error }, 'practice e-mails not processed');
    } finally {
      this.sweeping = false;
    }
  }

  private async sendDue(practiceId: string): Promise<OutboxResult> {
    const now = this.clock.now();
    const lease = dbInstantOf(now.add({ minutes: LEASE_MINUTES }));
    const taken = await this.txHost.tx.$queryRaw<{ id: string; attempts: number }[]>`
      UPDATE notification_outbox
      SET attempts = attempts + 1, next_attempt_at = ${lease}
      WHERE id IN (
        SELECT id FROM notification_outbox
        WHERE status = 'PENDING' AND next_attempt_at <= ${dbInstantOf(now)}
        ORDER BY next_attempt_at
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, attempts`;
    let succeeded = 0;
    let failed = 0;
    for (const { id, attempts } of taken) {
      if (await this.send(practiceId, id, attempts)) succeeded += 1;
      else failed += 1;
    }
    return { succeeded, failed };
  }

  private async send(practiceId: string, id: string, attempts: number): Promise<boolean> {
    const db = this.txHost.tx;
    const row = await db.notificationOutbox.findUnique({
      where: { id },
      select: {
        tokenVersion: true,
        staffInvitation: {
          select: {
            id: true,
            kind: true,
            email: true,
            locale: true,
            tokenVersion: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
          },
        },
      },
    });
    if (row === null) return false;
    const now = this.clock.now();
    const invitation = row.staffInvitation;
    // A link that cannot work helps nobody: the invitation was accepted, withdrawn, has run out, or
    // was sent again with a newer token, whose own e-mail is queued; or it is for support, which the
    // installation allows no more.
    const gone =
      invitation?.acceptedAt !== null ||
      (invitation.kind === 'SUPPORT' && !this.env.SUPPORT_ACCESS_ENABLED) ||
      invitation.revokedAt !== null ||
      Temporal.Instant.compare(instantOf(invitation.expiresAt), now) <= 0 ||
      invitation.tokenVersion !== row.tokenVersion;
    if (gone) {
      await db.notificationOutbox.updateMany({ where: { id }, data: { status: 'FAILED' } });
      return false;
    }
    try {
      const { supportedLocales, defaultLocale, ...writing } =
        await db.practiceSettings.findUniqueOrThrow({
          where: { id: 1 },
          select: {
            supportedLocales: true,
            defaultLocale: true,
            timeZone: true,
            numberingSystem: true,
            hourCycle: true,
          },
        });
      // The practice may have given up the language since it invited (M01).
      const locale = negotiateLocale(invitation.locale, supportedLocales, defaultLocale);
      const parts = {
        locale,
        webUrl: this.env.PUBLIC_WEB_URL,
        practiceId,
        token: await this.secrets.staffInvitationTokenOf(
          practiceId,
          invitation.id,
          invitation.tokenVersion,
        ),
        practiceName: await this.practiceNameIn(practiceId, locale, defaultLocale),
      };
      const email =
        invitation.kind === 'SUPPORT'
          ? renderSupportInvitationEmail({
              ...parts,
              endsAt: instantOf(invitation.expiresAt),
              writing: canWrite(writing) ? writing : WRITING_FALLBACK,
            })
          : renderStaffInvitationEmail(parts);
      await this.sender.send({ to: invitation.email, ...email });
      await db.notificationOutbox.updateMany({
        where: { id },
        data: { status: 'SENT', sentAt: dbInstantOf(now) },
      });
      return true;
    } catch (error) {
      this.logger.warn({ err: error }, 'practice e-mail not sent');
      const next = nextAttemptAfter(attempts, now);
      await db.notificationOutbox.updateMany({
        where: { id },
        data: next === undefined ? { status: 'FAILED' } : { nextAttemptAt: dbInstantOf(next) },
      });
      return false;
    }
  }

  /** The practice's name from the registry, in the e-mail's language or its default one. */
  private async practiceNameIn(
    practiceId: string,
    locale: string,
    defaultLocale: string,
  ): Promise<string> {
    const row = await this.platform.practice.findUnique({
      where: { id: practiceId },
      select: { name: true },
    });
    return (row === null ? undefined : textFor(row.name, locale, defaultLocale)) ?? 'MediBooker';
  }
}
