import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';
import type { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { PracticeRunner } from '../../common/tenancy/practice-runner.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { Env } from '../../config/env.schema.js';
import { canWrite, InstallationPractice, WRITING_FALLBACK } from './installation-practice.js';

const NAME = { ar: 'مركز النور الطبي', en: 'Al Noor Medical Centre' };
const PRACTICE_ID = '00000000-0000-4000-8000-000000000001';
const RIYADH = { timeZone: 'Asia/Riyadh', numberingSystem: 'arab', hourCycle: 'h12' };
const SETTINGS = { ...RIYADH, supportedLocales: ['ar', 'en'], defaultLocale: 'ar' };

function practiceWith(
  slug: string | undefined,
  name: unknown,
  settings: () => Promise<unknown> = () => Promise.resolve(SETTINGS),
): { practice: InstallationPractice; warn: ReturnType<typeof vi.fn> } {
  const findUnique = vi
    .fn()
    .mockResolvedValue(name === null ? null : { practiceId: PRACTICE_ID, practice: { name } });
  const platform = { practiceSlug: { findUnique } } as unknown as PlatformPrismaService;
  const runner = {
    runInPractice: vi.fn((practiceId: string, work: () => Promise<unknown>) =>
      practiceId === PRACTICE_ID ? work() : Promise.reject(new Error('wrong practice')),
    ),
  } as unknown as PracticeRunner;
  const practiceTx = {
    tx: { practiceSettings: { findUniqueOrThrow: vi.fn(settings) } },
  } as unknown as PracticeTransactionHost;
  const warn = vi.fn();
  const logger = { setContext: vi.fn(), warn } as unknown as PinoLogger;
  return {
    practice: new InstallationPractice(
      platform,
      { PRACTICE_SLUG: slug } as Env,
      runner,
      practiceTx,
      logger,
    ),
    warn,
  };
}

describe('InstallationPractice (ADR 0016)', () => {
  it('speaks the language of the account, under the name of the practice in it', async () => {
    const { practice } = practiceWith('al-noor', NAME);
    await expect(practice.voiceFor('en')).resolves.toEqual({
      locale: 'en',
      name: 'Al Noor Medical Centre',
      writing: RIYADH,
    });
    await expect(practice.voiceFor('ar')).resolves.toMatchObject({
      locale: 'ar',
      name: 'مركز النور الطبي',
    });
  });

  it('speaks its default language to an account whose own it does not offer (M01)', async () => {
    const german = { ...SETTINGS, supportedLocales: ['de'], defaultLocale: 'de' };
    const { practice } = practiceWith('an-der-weser', { de: 'Praxis an der Weser' }, () =>
      Promise.resolve(german),
    );
    for (const locale of ['ar', 'en', 'xx']) {
      await expect(practice.voiceFor(locale)).resolves.toMatchObject({
        locale: 'de',
        name: 'Praxis an der Weser',
      });
    }
  });

  it('is named in its default language where it has no name in the other', async () => {
    await expect(
      practiceWith('al-noor', { ar: NAME.ar }).practice.voiceFor('en'),
    ).resolves.toMatchObject({ locale: 'en', name: NAME.ar });
  });

  it('names none without a practice of the installation, an unknown slug or a name', async () => {
    for (const { practice } of [
      practiceWith(undefined, NAME),
      practiceWith('al-noor', null),
      practiceWith('al-noor', {}),
    ]) {
      const { locale, name } = await practice.voiceFor('en');
      expect(locale).toBe('en');
      expect(name).toBeUndefined();
    }
  });

  it('writes in UTC with Latin digits where it names no practice or cannot reach it', async () => {
    for (const { practice } of [practiceWith(undefined, NAME), practiceWith('al-noor', null)]) {
      const { writing } = await practice.voiceFor('en');
      expect(writing).toEqual(WRITING_FALLBACK);
    }
    const { practice, warn } = practiceWith('al-noor', NAME, () =>
      Promise.reject(new Error('down')),
    );
    // Its own languages are not known then either: the account's, and the name it has.
    await expect(practice.voiceFor('en')).resolves.toEqual({
      locale: 'en',
      name: NAME.en,
      writing: WRITING_FALLBACK,
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('writes in UTC where the settings name a zone or digits no formatter takes', async () => {
    for (const broken of [
      { ...SETTINGS, timeZone: 'Mars/Olympus_Mons' },
      { ...SETTINGS, numberingSystem: 'x!' },
    ]) {
      const { practice, warn } = practiceWith('al-noor', NAME, () => Promise.resolve(broken));
      await expect(practice.voiceFor('en')).resolves.toMatchObject({ writing: WRITING_FALLBACK });
      expect(warn).toHaveBeenCalledTimes(1);
    }
    expect(canWrite(RIYADH)).toBe(true);
    expect(canWrite(WRITING_FALLBACK)).toBe(true);
  });
});
