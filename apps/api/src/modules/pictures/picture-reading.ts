import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { isUuid } from '../../common/context/request-id.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { PUBLIC_PROVIDER } from '../scheduling/domain/public-profile.js';
import { isDescribed, LIVE_PICTURE, type PictureKind } from './domain/picture.rules.js';
import { PHOTO_CONSENT } from './picture-columns.js';

/** A width as an address names it. */
const WIDTH = /^[1-9]\d{0,4}$/;

/** One file of a picture that the caller may see. */
export interface ReadableFile {
  readonly practiceId: string;
  readonly pictureId: string;
  readonly width: number;
  /** A photo of a person: no search engine keeps it. */
  readonly ofPerson: boolean;
}

interface LivePicture {
  readonly id: string;
  readonly kind: PictureKind;
  readonly alt: unknown;
  readonly staffMemberId: string | null;
}

/**
 * Who may read which picture. Asked in the database on every request, also for a browser that has the
 * file already: a picture taken away and a consent withdrawn are 404 at once (BR-22, BR-24).
 */
@Injectable()
export class PictureReading {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly cls: ClsService<RequestContext>,
  ) {}

  /** For anyone: what the page of a published practice shows. */
  async ofPage(pictureId: string, width: string): Promise<ReadableFile> {
    const { picture, file } = await this.live(pictureId, width);
    if (!(await this.isOnPage(picture))) throw new DomainException('NOT_FOUND');
    return file;
  }

  /** For anyone, also before the page is public: the logo beside the name, and nothing else. */
  async ofInstallation(pictureId: string, width: string): Promise<ReadableFile> {
    const { picture, file } = await this.live(pictureId, width);
    if (picture.kind !== 'LOGO') throw new DomainException('NOT_FOUND');
    return file;
  }

  /**
   * For the team: its page before it is public, with every picture on it. A photo the page does not
   * show is only for the doctor in it and for practice management.
   */
  async ofTeam(pictureId: string, width: string): Promise<ReadableFile> {
    const { staff } = requirePracticeContext(this.cls);
    const { picture, file } = await this.live(pictureId, width);
    const isTheirs =
      picture.staffMemberId === null ||
      picture.staffMemberId === staff?.providerId ||
      staff?.managesPractice === true;
    if (!isTheirs && !(await this.isOnPage(picture))) throw new DomainException('NOT_FOUND');
    return file;
  }

  private async live(
    pictureId: string,
    width: string,
  ): Promise<{ readonly picture: LivePicture; readonly file: ReadableFile }> {
    const { practice } = requirePracticeContext(this.cls);
    if (!isUuid(pictureId) || !WIDTH.test(width)) throw new DomainException('NOT_FOUND');
    const picture = await this.txHost.tx.picture.findFirst({
      where: { id: pictureId, widths: { has: Number(width) }, ...LIVE_PICTURE },
      select: { id: true, kind: true, alt: true, staffMemberId: true },
    });
    if (picture === null) throw new DomainException('NOT_FOUND');
    return {
      picture,
      file: {
        practiceId: practice.id,
        pictureId: picture.id,
        width: Number(width),
        ofPerson: picture.kind === 'DOCTOR_PHOTO',
      },
    };
  }

  /** The rules of `PublicPracticeDto`, for one picture. */
  private async isOnPage({ id, kind, alt, staffMemberId }: LivePicture): Promise<boolean> {
    const db = this.txHost.tx;
    if (kind === 'LOGO') return true;
    if (kind === 'GALLERY') {
      const { defaultLocale } = await db.practiceSettings.findUniqueOrThrow({
        where: { id: 1 },
        select: { defaultLocale: true },
      });
      return isDescribed(alt, defaultLocale);
    }
    if (staffMemberId === null) return false;
    const agreed = await db.staffConsent.findFirst({
      where: {
        ...PHOTO_CONSENT,
        pictureId: id,
        staffMember: { id: staffMemberId, ...PUBLIC_PROVIDER },
      },
      select: { id: true },
    });
    if (agreed === null) return false;
    const { showTeam } = await db.practicePage.findUniqueOrThrow({
      where: { id: 1 },
      select: { showTeam: true },
    });
    return showTeam;
  }
}
