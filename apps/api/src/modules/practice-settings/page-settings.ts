import { LOCALES } from '@medibooker/i18n';
import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { Actor } from '../../common/security/actor.js';
import { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import {
  type PageItem,
  pageItemsOf,
  storedPageItems,
} from '../practice-setup/domain/page-items.js';
import {
  type FieldProblem,
  LINE_TEXT,
  LINES_TEXT,
  storedTexts,
  textsOf,
} from '../practice-setup/domain/practice-setup.rules.js';
import { validationFailed } from '../practice-setup/practice-setup.errors.js';
import type { PublicPracticeDto } from '../public-practice/public-practice.dto.js';
import { PublicPracticeService } from '../public-practice/public-practice.service.js';
import {
  ABOUT_MAX,
  DIRECTIONS_MAX,
  linkOf,
  missingLinksOf,
  requiredLinksOf,
  TAGLINE_MAX,
} from './domain/practice-settings.rules.js';
import { PracticeListingSettings } from './practice-listing.js';
import type { PracticePagePatchDto, PracticePageSettingsDto } from './practice-settings.dto.js';

/** The audit actions of the page, with the practice as their subject. */
export const PAGE_AUDIT = {
  update: 'practice_page.update',
  publish: 'practice_page.publish',
  unpublish: 'practice_page.unpublish',
} as const;

const PAGE_FIELDS = {
  tagline: true,
  about: true,
  highlights: true,
  directions: true,
  visitNotes: true,
  showServices: true,
  showOpeningHours: true,
  showTeam: true,
  showDirections: true,
  privacyPolicyUrl: true,
  legalNoticeUrl: true,
} as const;

/** The items as the column keeps them: plain objects, which is what Prisma writes as JSON. */
function itemsForColumn(items: readonly PageItem[]) {
  return items.map(({ icon, title, text }) => ({ icon, title, text }));
}

/**
 * The public page of the practice (W20, BR-22): its texts, its sections, its legal pages, and
 * whether it is public. A page is public only with the legal pages its market asks for, and keeps
 * them while it is: both changes take the page's row first, so that neither passes the other.
 */
@Injectable()
export class PageSettings {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
    private readonly listing: PracticeListingSettings,
    private readonly audit: PracticeAudit,
    private readonly publicPractice: PublicPracticeService,
  ) {}

  /**
   * The page as visitors will see it, from what is saved, also before it is public: the team looks
   * at it in every language first (W20). The same view the public route answers, field by field.
   */
  async preview(acceptLanguage: string | undefined): Promise<PublicPracticeDto> {
    const { practice } = requirePracticeContext(this.cls);
    const listing = await this.listing.read(practice.id);
    return this.publicPractice.view(listing, acceptLanguage);
  }

  async read(): Promise<PracticePageSettingsDto> {
    const { practice } = requirePracticeContext(this.cls);
    const { published } = await this.listing.read(practice.id);
    const db = this.txHost.tx;
    const settings = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { supportedLocales: true, defaultLocale: true },
    });
    const page = await db.practicePage.findUniqueOrThrow({
      where: { id: 1 },
      select: PAGE_FIELDS,
    });
    return {
      published,
      requiredLinks: requiredLinksOf(practice.market),
      tagline: storedTexts(page.tagline),
      about: storedTexts(page.about),
      highlights: storedPageItems(page.highlights),
      directions: storedTexts(page.directions),
      visitNotes: storedPageItems(page.visitNotes),
      showServices: page.showServices,
      showOpeningHours: page.showOpeningHours,
      showTeam: page.showTeam,
      showDirections: page.showDirections,
      privacyPolicyUrl: page.privacyPolicyUrl,
      legalNoticeUrl: page.legalNoticeUrl,
      locales: LOCALES.filter((locale) => settings.supportedLocales.includes(locale)),
      defaultLocale: settings.defaultLocale,
    };
  }

  async change(
    { userId }: Actor,
    input: PracticePagePatchDto,
    ip: string | undefined,
  ): Promise<PracticePageSettingsDto> {
    const { practice } = requirePracticeContext(this.cls);
    const { defaultLocale } = await this.txHost.tx.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { defaultLocale: true },
    });
    const tagline = textsOf('tagline', input.tagline ?? {}, LOCALES, {
      required: false,
      max: TAGLINE_MAX,
      pattern: LINE_TEXT,
    });
    const about = textsOf('about', input.about ?? {}, LOCALES, {
      required: false,
      max: ABOUT_MAX,
      pattern: LINES_TEXT,
    });
    const highlights = pageItemsOf('highlights', input.highlights ?? [], defaultLocale);
    const directions = textsOf('directions', input.directions ?? {}, LOCALES, {
      required: false,
      max: DIRECTIONS_MAX,
      pattern: LINES_TEXT,
    });
    const visitNotes = pageItemsOf('visitNotes', input.visitNotes ?? [], defaultLocale);
    const privacy = linkOf('privacyPolicyUrl', input.privacyPolicyUrl ?? null);
    const notice = linkOf('legalNoticeUrl', input.legalNoticeUrl ?? null);
    const problems = [tagline, about, highlights, directions, visitNotes, privacy, notice].flatMap(
      (checked) => checked.problems,
    );
    if (problems.length > 0) throw validationFailed(problems);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.txHost.withTransaction(async () => {
      const page = await this.lockedPage();
      const links = {
        privacyPolicyUrl:
          input.privacyPolicyUrl === undefined ? page.privacyPolicyUrl : privacy.value,
        legalNoticeUrl: input.legalNoticeUrl === undefined ? page.legalNoticeUrl : notice.value,
      };
      await this.requireLinksOfPublicPage(practice, page, links);
      await this.txHost.tx.practicePage.update({
        where: { id: 1 },
        data: {
          ...links,
          ...(input.tagline === undefined ? {} : { tagline: tagline.value }),
          ...(input.about === undefined ? {} : { about: about.value }),
          ...(input.highlights === undefined
            ? {}
            : { highlights: itemsForColumn(highlights.value) }),
          ...(input.directions === undefined ? {} : { directions: directions.value }),
          ...(input.visitNotes === undefined
            ? {}
            : { visitNotes: itemsForColumn(visitNotes.value) }),
          ...(input.showServices === undefined ? {} : { showServices: input.showServices }),
          ...(input.showOpeningHours === undefined
            ? {}
            : { showOpeningHours: input.showOpeningHours }),
          ...(input.showTeam === undefined ? {} : { showTeam: input.showTeam }),
          ...(input.showDirections === undefined ? {} : { showDirections: input.showDirections }),
        },
        select: { id: true },
      });
      await this.audit.record({
        userId,
        action: PAGE_AUDIT.update,
        subjectId: practice.id,
        ipHash,
      });
    });
    return this.read();
  }

  /**
   * Publishes the page or takes it offline: patients cannot book meanwhile, and their appointments
   * stay. The practice's lock holds a change of the links back until the page is public. The
   * registry takes the change as the last statement, where it commits at once (02 §5): should it
   * fail, the audit row goes back with it, and no page is public without one.
   */
  async setPublished(
    { userId }: Actor,
    published: boolean,
    ip: string | undefined,
  ): Promise<PracticePageSettingsDto> {
    const { practice } = requirePracticeContext(this.cls);
    const ipHash = await this.audit.ipHashOf(practice.id, ip);
    await this.txHost.withTransaction(async () => {
      const page = await this.lockedPage();
      const missingLinks = published ? missingLinksOf(practice.market, page) : [];
      if (missingLinks.length > 0) {
        throw new DomainException('PRACTICE_PAGE_INCOMPLETE', { params: { missingLinks } });
      }
      const before = await this.listing.read(practice.id);
      if (before.published === published) return;
      await this.audit.record({
        userId,
        action: published ? PAGE_AUDIT.publish : PAGE_AUDIT.unpublish,
        subjectId: practice.id,
        ipHash,
      });
      await this.listing.setPublished(userId, practice.id, published);
    });
    return this.read();
  }

  private async lockedPage(): Promise<{
    readonly privacyPolicyUrl: string | null;
    readonly legalNoticeUrl: string | null;
  }> {
    const tx = this.txHost.tx;
    await tx.$queryRaw`SELECT 1 FROM practice_pages WHERE id = 1 FOR NO KEY UPDATE`;
    return tx.practicePage.findUniqueOrThrow({
      where: { id: 1 },
      select: { privacyPolicyUrl: true, legalNoticeUrl: true },
    });
  }

  /**
   * A public page never loses a legal page it needs. One that was public without it before (the
   * operator's or the demo's) can still change everything else.
   */
  private async requireLinksOfPublicPage(
    practice: { readonly id: string; readonly market: string },
    before: Parameters<typeof missingLinksOf>[1],
    after: Parameters<typeof missingLinksOf>[1],
  ): Promise<void> {
    const missedBefore = missingLinksOf(practice.market, before);
    const problems = missingLinksOf(practice.market, after)
      .filter((link) => !missedBefore.includes(link))
      .map((field): FieldProblem => ({ field, code: 'REQUIRED' }));
    if (problems.length === 0) return;
    const { published } = await this.listing.read(practice.id);
    if (published) throw validationFailed(problems);
  }
}
