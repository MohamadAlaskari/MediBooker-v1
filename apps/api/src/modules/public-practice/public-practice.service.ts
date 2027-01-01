import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { cursorPageOf, type CursorQueryDto, decodeCursor } from '../../common/http/cursor-page.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import { PracticeContextMissingError } from '../../common/tenancy/practice-errors.js';
import { isPracticeSlug, type PracticeListing } from '../../common/tenancy/practice-route.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { PublishedPractices } from '../../common/tenancy/published-practices.js';
import { Clock } from '../../common/time/clock.js';
import { dbDateOf } from '../../common/time/convert.js';
import { PICTURE_FILES } from '../pictures/picture.dto.js';
import { GALLERY, GALLERY_ORDER, LOGO, PHOTO_OF_DOCTOR } from '../pictures/picture-columns.js';
import { PUBLIC_PROVIDER } from '../scheduling/domain/public-profile.js';
import { OPEN_NOW_HORIZON_DAYS } from './domain/open-now.js';
import { negotiateLocale, textFor } from './domain/locale.js';
import type {
  PublicDoctorDto,
  PublicInstallationDto,
  PublicPracticeDto,
  PublicPracticeListDto,
} from './public-practice.dto.js';
import {
  TEAM_CARD,
  toPublicDoctor,
  toPublicPractice,
  toPublicTheme,
} from './public-practice.mapper.js';

/**
 * Reads the public view of the practice of the current `@PracticeScoped('slug')` request: the name
 * and slug from the registry, everything else from the practice's own database. The list of
 * practices needs no practice database and no scope.
 */
@Injectable()
export class PublicPracticeService {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly clock: Clock,
    private readonly cls: ClsService<RequestContext>,
    private readonly published: PublishedPractices,
  ) {}

  async list({ limit, cursor }: CursorQueryDto): Promise<PublicPracticeListDto> {
    const after = cursor === undefined ? undefined : decodeCursor(cursor, isPracticeSlug);
    const slugs = await this.published.slugs(after, limit + 1);
    return cursorPageOf(
      slugs.map((slug) => ({ slug })),
      limit,
      ({ slug }) => slug,
    );
  }

  /** The practice of this installation, for the frame of its pages: published or not (M01). */
  async installation(acceptLanguage: string | undefined): Promise<PublicInstallationDto> {
    const { practice, listing } = requirePracticeContext(this.cls);
    if (listing === undefined) throw new PracticeContextMissingError();
    const db = this.txHost.tx;
    const { supportedLocales, defaultLocale } = await db.practiceSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: { supportedLocales: true, defaultLocale: true },
    });
    const theme = await db.practiceTheme.findUniqueOrThrow({ where: { id: 1 } });
    const logo = await db.picture.findFirst({ where: LOGO, select: PICTURE_FILES });
    const locale = negotiateLocale(acceptLanguage, supportedLocales, defaultLocale);
    const name = textFor(listing.name, locale, defaultLocale);
    return {
      id: practice.id,
      slug: listing.slug,
      published: listing.published,
      name,
      locale,
      defaultLocale,
      supportedLocales,
      theme: toPublicTheme(theme, name, logo),
    };
  }

  async read(acceptLanguage: string | undefined): Promise<PublicPracticeDto> {
    const { listing } = requirePracticeContext(this.cls);
    if (listing === undefined) throw new PracticeContextMissingError();
    return this.view(listing, acceptLanguage);
  }

  /**
   * The page about one doctor (M01 part 2, BR-24). 404 for anyone the practice's page does not list,
   * for all of them while it hides its team, and for a page the doctor has not agreed to as it is.
   */
  async doctor(doctorId: string, acceptLanguage: string | undefined): Promise<PublicDoctorDto> {
    if (!isUuid(doctorId)) throw new DomainException('NOT_FOUND');
    const db = this.txHost.tx;
    const [settings, page, member] = await Promise.all([
      db.practiceSettings.findUniqueOrThrow({
        where: { id: 1 },
        select: { defaultLocale: true, supportedLocales: true },
      }),
      db.practicePage.findUniqueOrThrow({ where: { id: 1 }, select: { showTeam: true } }),
      db.staffMember.findFirst({
        where: { id: doctorId, ...PUBLIC_PROVIDER },
        include: PHOTO_OF_DOCTOR,
      }),
    ]);
    const doctor =
      page.showTeam && member !== null ? toPublicDoctor(member, settings, acceptLanguage) : null;
    if (doctor === null) throw new DomainException('NOT_FOUND');
    return doctor;
  }

  /**
   * The public view of the practice in context under a name and a slug: a public request takes them
   * from its route, the team's preview from the registry (M01 part 2).
   */
  async view(
    listing: Pick<PracticeListing, 'slug' | 'name'>,
    acceptLanguage: string | undefined,
  ): Promise<PublicPracticeDto> {
    const { practice } = requirePracticeContext(this.cls);
    const now = this.clock.now();
    const db = this.txHost.tx;
    const settings = await db.practiceSettings.findUniqueOrThrow({ where: { id: 1 } });
    const today = now.toZonedDateTimeISO(settings.timeZone).toPlainDate();
    const [page, theme, openingHours, specialDays, services, team, reception, pictures, logo] =
      await Promise.all([
        db.practicePage.findUniqueOrThrow({ where: { id: 1 } }),
        db.practiceTheme.findUniqueOrThrow({ where: { id: 1 } }),
        db.openingHours.findMany(),
        db.specialDay.findMany({
          where: {
            date: {
              gte: dbDateOf(today),
              lte: dbDateOf(today.add({ days: OPEN_NOW_HORIZON_DAYS })),
            },
          },
          orderBy: { date: 'asc' },
        }),
        db.service.findMany({
          where: { active: true, isBookableOnline: true },
          orderBy: { sortOrder: 'asc' },
        }),
        // Doctors only while D14 stays A: the reception is a card without names (P03 review).
        db.staffMember.findMany({ where: PUBLIC_PROVIDER, select: TEAM_CARD }),
        db.membership.findFirst({
          where: { role: 'STAFF', status: 'ACTIVE', kind: 'MEMBER' },
          select: { id: true },
        }),
        db.picture.findMany({
          where: GALLERY,
          select: { ...PICTURE_FILES, alt: true },
          orderBy: GALLERY_ORDER,
        }),
        db.picture.findFirst({ where: LOGO, select: PICTURE_FILES }),
      ]);
    return toPublicPractice(
      {
        id: practice.id,
        slug: listing.slug,
        name: listing.name,
        settings,
        page,
        theme,
        openingHours,
        specialDays,
        services,
        team,
        receptionTeam: reception !== null,
        pictures,
        logo,
      },
      now,
      acceptLanguage,
    );
  }
}
