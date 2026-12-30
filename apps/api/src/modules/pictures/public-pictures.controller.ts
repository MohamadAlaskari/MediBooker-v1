import type { ServerResponse } from 'node:http';
import { Controller, Get, Headers, Param, Res, type StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PublicRevalidated } from '../../common/http/public-cache.decorator.js';
import { Public } from '../../common/security/public.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { answerWithFile } from './picture-answer.js';
import { PictureReading } from './picture-reading.js';
import { PictureStore } from './picture-store.js';
import { SendsPicture } from './pictures.controller.js';

/**
 * Per route, address and minute. A page asks for up to 12 pictures and the photos of its team, and
 * again at every view, mostly for a 304; visitors behind one carrier share an address.
 */
export const PICTURE_REQUESTS_PER_MINUTE = 1200;
const FILE_LIMIT = { default: { ttl: 60_000, limit: PICTURE_REQUESTS_PER_MINUTE } };

/**
 * The files behind the pictures of a public page and the logo of an installation, without sign-in.
 * A browser keeps them and asks before every use, so that a photo whose doctor took back the yes is
 * gone at the next look (BR-24); no shared cache keeps one.
 */
@ApiTags('public-practice')
@Controller('public')
export class PublicPicturesController {
  constructor(
    private readonly reading: PictureReading,
    private readonly store: PictureStore,
  ) {}

  @Public() // BR-22, BR-24: only the pictures the page of a published practice shows
  @PublicRevalidated()
  @PracticeScoped('slug')
  @Throttle(FILE_LIMIT)
  @SendsPicture()
  @ApiOperation({ summary: 'One file of a picture on the public page of a practice' })
  @ApiParam({ name: 'slug', type: String, example: 'al-noor' })
  @Get('practices/:slug/pictures/:pictureId/:width')
  async getPublicPictureFile(
    @Param('pictureId') pictureId: string,
    @Param('width') width: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<StreamableFile | undefined> {
    const file = await this.reading.ofPage(pictureId, width);
    return answerWithFile(this.store, file, ifNoneMatch, response);
  }

  @Public() // BR-23: the logo beside the name, also on the sign-in page of an unpublished practice
  @PublicRevalidated()
  @PracticeScoped('installation')
  @Throttle(FILE_LIMIT)
  @SendsPicture()
  @ApiOperation({ summary: 'One file of the logo of the practice served here' })
  @Get('installation/logo/:pictureId/:width')
  async getInstallationLogoFile(
    @Param('pictureId') pictureId: string,
    @Param('width') width: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<StreamableFile | undefined> {
    const file = await this.reading.ofInstallation(pictureId, width);
    return answerWithFile(this.store, file, ifNoneMatch, response);
  }
}
