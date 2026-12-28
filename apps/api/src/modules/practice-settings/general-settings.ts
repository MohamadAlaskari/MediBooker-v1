import { LOCALES } from '@medibooker/i18n';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import {
  type FieldProblem,
  LINE_TEXT,
  storedTexts,
  textsOf,
} from '../practice-setup/domain/practice-setup.rules.js';
import { validationFailed } from '../practice-setup/practice-setup.errors.js';
import {
  ADDRESS_MAX,
  languagesOf,
  PRACTICE_NAME,
  PRACTICE_NAME_MAX,
  weekendOf,
} from './domain/practice-settings.rules.js';
import { PracticeListingSettings } from './practice-listing.js';
import type { PracticeSettingsDto, PracticeSettingsPatchDto } from './practice-settings.dto.js';

/** The audit action of these settings, with the practice as its subject. */
export const SETTINGS_AUDIT = { update: 'settings.update' } as const;

/**
 * Who the practice is, which languages it offers and how patients book (W17): every member of the
 * team reads it, only practice management changes it (D17). Everything lives in the practice's own
 * database but the name, which the registry keeps.
 */
@Injectable()
export class GeneralSettings {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly listing: PracticeListingSettings,
    private readonly audit: PracticeAudit,
  ) {}

  async read(): Promise<PracticeSettingsDto> {
    const { practice } = requirePracticeContext(this.cls);
    const { name } = await this.listing.read(practice.id);
    const settings = await this.txHost.tx.practiceSettings.findUniqueOrThrow({ where: { id: 1 } });
    return {
      name,
      address: storedTexts(settings.address),
      phone: settings.phone,
      email: settings.email,
      supportedLocales: LOCALES.filter((locale) => settings.supportedLocales.includes(locale)),
      defaultLocale: settings.defaultLocale,
      timeZone: settings.timeZone,
      weekStart: settings.weekStart,
      weekendDays: settings.weekendDays,
      hourCycle: settings.hourCycle,
      numberingSystem: settings.numberingSystem,
      maxHorizonDays: settings.maxHorizonDays,
      minLeadTimeMinutes: settings.minLeadTimeMinutes,
      cancellationDeadlineHours: settings.cancellationDeadlineHours,
      maxFutureAppointmentsPerPatient: settings.maxFutureAppointmentsPerPatient,
    };
  }

  /**
   * One change at a time, under the lock of the one row: the languages, the default among them and
   * the name each of them needs are judged together. The registry takes the name as the last
   * statement, where it commits at once (02 §5): should it fail, nothing of the change stays.
   */
  async change(
    { userId }: Actor,
    input: PracticeSettingsPatchDto,
    ip: string | undefined,
  ): Promise<PracticeSettingsDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.txHost.withTransaction(async () => {
      const tx = this.txHost.tx;
      await tx.$queryRaw`SELECT 1 FROM practice_settings WHERE id = 1 FOR NO KEY UPDATE`;
      const current = await tx.practiceSettings.findUniqueOrThrow({
        where: { id: 1 },
        select: { supportedLocales: true, defaultLocale: true },
      });
      const stored = await this.listing.read(practice.id);
      const languages = languagesOf(input, current);
      const names = this.nameOf(input, stored.name, languages.value.supportedLocales);
      const address = textsOf('address', input.address ?? {}, LOCALES, {
        required: false,
        max: ADDRESS_MAX,
        pattern: LINE_TEXT,
      });
      const problems = [...names.problems, ...address.problems, ...languages.problems];
      if (problems.length > 0) throw validationFailed(problems);
      const { weekendDays } = input;
      await tx.practiceSettings.update({
        where: { id: 1 },
        data: {
          ...(input.address === undefined ? {} : { address: address.value }),
          ...(input.phone === undefined ? {} : { phone: input.phone }),
          ...(input.email === undefined ? {} : { email: input.email }),
          supportedLocales: [...languages.value.supportedLocales],
          defaultLocale: languages.value.defaultLocale,
          ...(input.weekStart === undefined ? {} : { weekStart: input.weekStart }),
          ...(weekendDays === undefined ? {} : { weekendDays: [...weekendOf(weekendDays)] }),
          ...(input.hourCycle === undefined ? {} : { hourCycle: input.hourCycle }),
          ...(input.numberingSystem === undefined
            ? {}
            : { numberingSystem: input.numberingSystem }),
          ...(input.maxHorizonDays === undefined ? {} : { maxHorizonDays: input.maxHorizonDays }),
          ...(input.minLeadTimeMinutes === undefined
            ? {}
            : { minLeadTimeMinutes: input.minLeadTimeMinutes }),
          ...(input.cancellationDeadlineHours === undefined
            ? {}
            : { cancellationDeadlineHours: input.cancellationDeadlineHours }),
          ...(input.maxFutureAppointmentsPerPatient === undefined
            ? {}
            : { maxFutureAppointmentsPerPatient: input.maxFutureAppointmentsPerPatient }),
        },
        select: { id: true },
      });
      await this.audit.record({
        userId,
        action: SETTINGS_AUDIT.update,
        subjectId: practice.id,
        ipHash,
      });
      if (names.value !== undefined) await this.listing.rename(userId, practice.id, names.value);
    });
    return this.read();
  }

  /**
   * The new name, in each language the practice offers after the change. A change without a name
   * but with a new language needs one there too: `value` is then undefined, for nothing to write.
   */
  private nameOf(
    { name, supportedLocales }: PracticeSettingsPatchDto,
    stored: Readonly<Record<string, string>>,
    offered: readonly string[],
  ): {
    readonly problems: readonly FieldProblem[];
    readonly value?: Readonly<Record<string, string>>;
  } {
    if (name !== undefined) {
      return textsOf('name', name, LOCALES, {
        required: offered,
        max: PRACTICE_NAME_MAX,
        pattern: PRACTICE_NAME,
      });
    }
    const unnamed = supportedLocales === undefined ? [] : offered.filter((code) => !stored[code]);
    return {
      problems: unnamed.map((code) => ({ field: `name.${code}`, code: 'REQUIRED' })),
    };
  }
}
