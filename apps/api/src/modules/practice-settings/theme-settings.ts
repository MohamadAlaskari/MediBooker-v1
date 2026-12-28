import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { validationFailed } from '../practice-setup/practice-setup.errors.js';
import { initialsOf, themeColorsOf } from './domain/practice-settings.rules.js';
import type { PracticeThemeDto, PracticeThemePatchDto } from './practice-settings.dto.js';

/** The audit action of the colours, with the practice as its subject. */
export const THEME_AUDIT = { update: 'theme.update' } as const;

/**
 * The practice's colours and the letters beside its name (W19, BR-23): every page, e-mail and app
 * of the practice shows them. The server makes the scale of an own colour, so that text on it can
 * be read whatever a client sends.
 */
@Injectable()
export class ThemeSettings {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly audit: PracticeAudit,
  ) {}

  async read(): Promise<PracticeThemeDto> {
    return this.txHost.tx.practiceTheme.findUniqueOrThrow({
      where: { id: 1 },
      select: { preset: true, customColor: true, scale: true, adjusted: true, initials: true },
    });
  }

  async change(
    { userId }: Actor,
    input: PracticeThemePatchDto,
    ip: string | undefined,
  ): Promise<PracticeThemeDto> {
    const { practice } = requirePracticeContext(this.cls);
    const initials = initialsOf(input.initials ?? null);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.txHost.withTransaction(async () => {
      const tx = this.txHost.tx;
      await tx.$queryRaw`SELECT 1 FROM practice_themes WHERE id = 1 FOR NO KEY UPDATE`;
      const current = await tx.practiceTheme.findUniqueOrThrow({
        where: { id: 1 },
        select: { preset: true, customColor: true },
      });
      const colors = themeColorsOf(input, current);
      const problems = [...colors.problems, ...initials.problems];
      if (problems.length > 0) throw validationFailed(problems);
      const { preset, customColor, scale, adjusted } = colors.value;
      await tx.practiceTheme.update({
        where: { id: 1 },
        data: {
          preset,
          customColor,
          scale: [...scale],
          adjusted,
          ...(input.initials === undefined ? {} : { initials: initials.value }),
        },
        select: { id: true },
      });
      await this.audit.record({
        userId,
        action: THEME_AUDIT.update,
        subjectId: practice.id,
        ipHash,
      });
    });
    return this.read();
  }
}
