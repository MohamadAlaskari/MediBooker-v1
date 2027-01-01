import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  type StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UPLOAD_TYPES } from '../../common/http/picture-upload.js';
import type { Actor } from '../../common/security/actor.js';
import { CurrentUser } from '../../common/security/current-user.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { DoctorPhotos } from './doctor-photos.js';
import { STORED_TYPE } from './domain/picture.rules.js';
import { answerWithFile } from './picture-answer.js';
import { DoctorPhotoDto } from './picture.dto.js';
import { PictureReading } from './picture-reading.js';
import { PictureStore } from './picture-store.js';
import {
  PhotoAgreementDto,
  PictureDescriptionDto,
  PictureOrderDto,
  PracticeLogoDto,
  PracticePictureDto,
  PracticePicturesDto,
} from './pictures.dto.js';
import { PracticeLogo } from './practice-logo.js';
import { PracticePictures } from './practice-pictures.js';

/** Per route, address and minute: what a person changes by hand, as for the other settings. */
const CHANGE_LIMIT = { default: { limit: 30, ttl: 60_000 } };

const BYTES = { type: 'string', format: 'binary' } as const;

/**
 * The body is one picture as its bytes: JPEG, PNG or WebP, at most 10 MB. A route with it is also
 * named in `common/http/picture-upload.ts`, or its body never arrives.
 */
function TakesPicture(): MethodDecorator {
  return applyDecorators(
    Throttle(CHANGE_LIMIT),
    ApiConsumes(...UPLOAD_TYPES),
    ApiBody({ required: true, schema: BYTES, description: 'The picture itself, at most 10 MB' }),
  );
}

/** The answer is one file of a picture. */
export function SendsPicture(): MethodDecorator {
  return applyDecorators(
    ApiParam({ name: 'pictureId', type: String, format: 'uuid' }),
    ApiParam({ name: 'width', type: 'integer', description: 'One of the widths of the picture' }),
    ApiOkResponse({ content: { [STORED_TYPE]: { schema: BYTES } } }),
  );
}

/**
 * The pictures of the practice's page (W20, BR-22) and its logo (W19, BR-23). The team reads them,
 * only practice management changes them (D17), and support it let into the settings (ADR 0005 §9.4);
 * every change is public at once and audited.
 */
@ApiTags('practice-pictures')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/settings')
export class PracticePicturesController {
  constructor(
    private readonly pictures: PracticePictures,
    private readonly logo: PracticeLogo,
  ) {}

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({ summary: 'The pictures of the public page, in its order' })
  @ApiOkResponse({ type: PracticePicturesDto })
  @Get('pictures')
  async listPracticePictures(): Promise<PracticePicturesDto> {
    return this.pictures.list();
  }

  @PracticeScoped('id', { staff: 'settings' })
  @TakesPicture()
  @ApiOperation({
    summary:
      'Adds a picture at the end; it is on the page once it is described; PICTURE_LIMIT_REACHED at 12, PICTURE_TOO_LARGE, PICTURE_NOT_SUPPORTED; 503 without a file storage',
  })
  @ApiCreatedResponse({ type: PracticePictureDto })
  @Post('pictures')
  async addPracticePicture(
    @CurrentUser() actor: Actor,
    @Req() request: IncomingMessage,
    @Ip() ip: string,
  ): Promise<PracticePictureDto> {
    return this.pictures.add(actor, request, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({
    summary:
      'Puts the pictures in an order, the first at the top of the page; CONFLICT when one came or went since it was read',
  })
  @ApiOkResponse({ type: PracticePicturesDto })
  @Put('pictures/order')
  async orderPracticePictures(
    @CurrentUser() actor: Actor,
    @Body() input: PictureOrderDto,
    @Ip() ip: string,
  ): Promise<PracticePicturesDto> {
    return this.pictures.order(actor, input, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({ summary: 'Says what a picture shows, for people who cannot see it' })
  @ApiParam({ name: 'pictureId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: PracticePictureDto })
  @Patch('pictures/:pictureId')
  async describePracticePicture(
    @CurrentUser() actor: Actor,
    @Param('pictureId') pictureId: string,
    @Body() input: PictureDescriptionDto,
    @Ip() ip: string,
  ): Promise<PracticePictureDto> {
    return this.pictures.describe(actor, pictureId, input, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({ summary: 'Takes a picture off the page at once and deletes its files' })
  @ApiParam({ name: 'pictureId', type: String, format: 'uuid' })
  @ApiNoContentResponse()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('pictures/:pictureId')
  async removePracticePicture(
    @CurrentUser() actor: Actor,
    @Param('pictureId') pictureId: string,
    @Ip() ip: string,
  ): Promise<void> {
    await this.pictures.remove(actor, pictureId, ip);
  }

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({ summary: "The practice's logo, or that it has none" })
  @ApiOkResponse({ type: PracticeLogoDto })
  @Get('logo')
  async getPracticeLogo(): Promise<PracticeLogoDto> {
    return this.logo.read();
  }

  @PracticeScoped('id', { staff: 'settings' })
  @TakesPicture()
  @ApiOperation({
    summary:
      'Uploads the logo in place of the one before; PICTURE_TOO_LARGE, or PICTURE_NOT_SUPPORTED, also for one that cannot be seen on a light ground; 503 without a file storage',
  })
  @ApiOkResponse({ type: PracticeLogoDto })
  @Put('logo')
  async replacePracticeLogo(
    @CurrentUser() actor: Actor,
    @Req() request: IncomingMessage,
    @Ip() ip: string,
  ): Promise<PracticeLogoDto> {
    return this.logo.replace(actor, request, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({ summary: 'Removes the logo; the letters of the theme stand there again' })
  @ApiOkResponse({ type: PracticeLogoDto })
  @Delete('logo')
  async removePracticeLogo(
    @CurrentUser() actor: Actor,
    @Ip() ip: string,
  ): Promise<PracticeLogoDto> {
    return this.logo.remove(actor, ip);
  }
}

/** The photo of a doctor as practice management keeps it (W15): it never agrees for anyone (BR-24). */
@ApiTags('team')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@ApiParam({ name: 'doctorId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/staff/doctors/:doctorId/photo')
export class DoctorPhotosController {
  constructor(private readonly photos: DoctorPhotos) {}

  @PracticeScoped('id', { staff: 'management' })
  @TakesPicture()
  @ApiOperation({
    summary:
      'Uploads a photo that waits for the doctor, in place of the one before; DOCTOR_WITHOUT_ACCOUNT when nobody could agree to it; PICTURE_TOO_LARGE, PICTURE_NOT_SUPPORTED; 503 without a file storage',
  })
  @ApiOkResponse({ type: DoctorPhotoDto })
  @Put()
  async replaceDoctorPhoto(
    @CurrentUser() actor: Actor,
    @Param('doctorId') doctorId: string,
    @Req() request: IncomingMessage,
    @Ip() ip: string,
  ): Promise<DoctorPhotoDto> {
    return this.photos.replaceOf(actor, doctorId, request, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({ summary: "Removes a doctor's photo at once and deletes its files" })
  @ApiOkResponse({ type: DoctorPhotoDto })
  @Delete()
  async removeDoctorPhoto(
    @CurrentUser() actor: Actor,
    @Param('doctorId') doctorId: string,
    @Ip() ip: string,
  ): Promise<DoctorPhotoDto> {
    return this.photos.removeOf(actor, doctorId, ip);
  }
}

/** One's own photo (W23, BR-24): only the person in it agrees to it; anyone else gets 404. */
@ApiTags('team')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/me/public-profile/photo')
export class MyPhotoController {
  constructor(private readonly photos: DoctorPhotos) {}

  @PracticeScoped('id', { staff: 'team' })
  @TakesPicture()
  @ApiOperation({
    summary:
      "Uploads one's own photo in place of the one before; it waits for one's agreement like any other; PICTURE_TOO_LARGE, PICTURE_NOT_SUPPORTED; 503 without a file storage",
  })
  @ApiOkResponse({ type: DoctorPhotoDto })
  @Put()
  async replaceMyPhoto(
    @CurrentUser() actor: Actor,
    @Req() request: IncomingMessage,
    @Ip() ip: string,
  ): Promise<DoctorPhotoDto> {
    return this.photos.replaceMine(actor, request, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'team' })
  @ApiOperation({
    summary:
      "Agrees to exactly the photo one saw: the practice's page shows it from now on; CONFLICT when it is another one by now",
  })
  @ApiOkResponse({ type: DoctorPhotoDto })
  @Patch()
  async agreeToMyPhoto(
    @CurrentUser() actor: Actor,
    @Body() input: PhotoAgreementDto,
    @Ip() ip: string,
  ): Promise<DoctorPhotoDto> {
    return this.photos.agree(actor, input, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'team' })
  @ApiOperation({
    summary: "Withdraws one's agreement, if any: the photo leaves the page at once and is deleted",
  })
  @ApiOkResponse({ type: DoctorPhotoDto })
  @Delete()
  async removeMyPhoto(@CurrentUser() actor: Actor, @Ip() ip: string): Promise<DoctorPhotoDto> {
    return this.photos.removeMine(actor, ip);
  }
}

/** The files behind the pictures the team sees, also on a page that is not public yet. */
@ApiTags('practice-pictures')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/pictures')
export class PracticePictureFilesController {
  constructor(
    private readonly reading: PictureReading,
    private readonly store: PictureStore,
  ) {}

  @PracticeScoped('id', { staff: 'member' })
  @SendsPicture()
  @ApiOperation({
    summary:
      'One file of a picture; a photo that waits only for its doctor and practice management',
  })
  @Get(':pictureId/:width')
  async getPracticePictureFile(
    @Param('pictureId') pictureId: string,
    @Param('width') width: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<StreamableFile | undefined> {
    const file = await this.reading.ofTeam(pictureId, width);
    return answerWithFile(this.store, file, ifNoneMatch, response);
  }
}
