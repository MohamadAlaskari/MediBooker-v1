import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';
import { negotiateLocale, textFor } from '../public-practice/domain/locale.js';

/** How the practice writes a time (its settings): what an e-mail with a time needs. */
export interface PracticeWriting {
  readonly timeZone: string;
  readonly numberingSystem: string;
  readonly hourCycle: string;
}

interface PracticeLanguages {
  readonly supportedLocales: readonly string[];
  readonly defaultLocale: string;
}

/** How the practice speaks to an account, in its e-mails and beside its codes. */
export interface PracticeVoice {
  /** The account's language, or the practice's default one where it does not offer that (M01). */
  readonly locale: string;
  /** Its name in that language; undefined where the installation names no practice. */
  readonly name: string | undefined;
  readonly writing: PracticeWriting;
}

/** Where the installation names no practice, or its database cannot be reached. */
export const WRITING_FALLBACK: PracticeWriting = {
  timeZone: 'UTC',
  numberingSystem: 'latn',
  hourCycle: 'h23',
};

/**
 * Whether a time can be written this way: a zone or a locale this runtime does not take would fail
 * every e-mail with a time on each try, so such settings get the fallback (the security review of A04
 * part 2b).
 */
export function canWrite({ timeZone, numberingSystem, hourCycle }: PracticeWriting): boolean {
  try {
    const format = new Intl.DateTimeFormat(`en-u-nu-${numberingSystem}-hc-${hourCycle}`, {
      timeZone,
      timeStyle: 'short',
    });
    return format.format(0) !== '';
  } catch {
    return false;
  }
}

/**
 * The practice this installation serves (ADR 0016), as its account e-mails speak for it. Read each
 * time: e-mails are few, and a change of the settings holds at once.
 */
@Injectable()
export class InstallationPractice {
  constructor(
    private readonly platform: PlatformPrismaService,
    @Inject(ENV) private readonly env: Env,
    private readonly runner: PracticeRunner,
    @InjectTransactionHost('practice') private readonly practiceTx: PracticeTransactionHost,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(InstallationPractice.name);
  }

  /**
   * Its name comes from the registry, the rest from its own database. A practice that cannot be
   * reached, or settings no formatter takes, get UTC and Latin digits: the e-mail still goes.
   */
  async voiceFor(accountLocale: string): Promise<PracticeVoice> {
    const row = await this.registryRow();
    if (row === undefined) {
      return { locale: accountLocale, name: undefined, writing: WRITING_FALLBACK };
    }
    const settings = await this.settingsOf(row.practiceId);
    const locale =
      settings === undefined
        ? accountLocale
        : negotiateLocale(accountLocale, settings.supportedLocales, settings.defaultLocale);
    const other = settings?.defaultLocale ?? (locale === 'ar' ? 'en' : 'ar');
    const name = textFor(row.practice.name, locale, other) ?? undefined;
    if (settings === undefined) return { locale, name, writing: WRITING_FALLBACK };
    const { timeZone, numberingSystem, hourCycle } = settings;
    const writing = { timeZone, numberingSystem, hourCycle };
    if (canWrite(writing)) return { locale, name, writing };
    this.logger.warn('practice settings for an account e-mail cannot write a time');
    return { locale, name, writing: WRITING_FALLBACK };
  }

  private async settingsOf(
    practiceId: string,
  ): Promise<(PracticeWriting & PracticeLanguages) | undefined> {
    try {
      return await this.runner.runInPractice(
        practiceId,
        () =>
          this.practiceTx.tx.practiceSettings.findUniqueOrThrow({
            where: { id: 1 },
            select: {
              supportedLocales: true,
              defaultLocale: true,
              timeZone: true,
              numberingSystem: true,
              hourCycle: true,
            },
          }),
        { purpose: 'job' },
      );
    } catch (error) {
      this.logger.warn({ err: error }, 'practice settings for an account e-mail not read');
      return undefined;
    }
  }

  private async registryRow(): Promise<
    { readonly practiceId: string; readonly practice: { readonly name: unknown } } | undefined
  > {
    const slug = this.env.PRACTICE_SLUG;
    if (slug === undefined) return undefined;
    const row = await this.platform.practiceSlug.findUnique({
      where: { slug },
      select: { practiceId: true, practice: { select: { name: true } } },
    });
    return row ?? undefined;
  }
}
