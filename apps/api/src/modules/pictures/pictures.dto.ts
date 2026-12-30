import { DOCTOR_PHOTO_CONSENT_VERSION } from '@medibooker/i18n';
import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsObject, IsUUID } from 'class-validator';
import { MAX_GALLERY_PICTURES, PICTURE_ALT_MAX } from './domain/picture.rules.js';
import { PictureDto } from './picture.dto.js';

const UPLOADS_DESCRIPTION =
  'Whether this installation can take files at all: false until it has a file storage';

/** A picture of the practice's page as the team keeps it (W20). */
export class PracticePictureDto extends PictureDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      "What it shows, per language. It stands on the page only once it is described in the practice's default one",
    example: { ar: 'غرفة الانتظار', en: 'The waiting room' },
  })
  readonly alt!: Readonly<Record<string, string>>;
}

export class PracticePicturesDto {
  @ApiProperty({ type: [PracticePictureDto], description: 'In the order of the page' })
  readonly pictures!: readonly PracticePictureDto[];

  @ApiProperty({ type: 'integer', description: 'How many the page can have', example: 12 })
  readonly max!: number;

  @ApiProperty({ description: UPLOADS_DESCRIPTION })
  readonly uploads!: boolean;

  @ApiProperty({ type: [String], description: 'The languages the practice writes texts in' })
  readonly locales!: readonly string[];

  @ApiProperty({
    description: 'The language people of another one read until a text is translated',
  })
  readonly defaultLocale!: string;
}

export class PictureDescriptionDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description: `What the picture shows, per language, each at most ${String(PICTURE_ALT_MAX)} characters in one line; a language left out has none`,
    example: { ar: 'غرفة الانتظار', en: 'The waiting room' },
  })
  @IsObject()
  readonly alt!: Readonly<Record<string, unknown>>;
}

export class PictureOrderDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    maxItems: MAX_GALLERY_PICTURES,
    description: 'Every picture of the page once, the first one at its top',
  })
  @IsArray()
  @ArrayMaxSize(MAX_GALLERY_PICTURES)
  @IsUUID(undefined, { each: true })
  readonly pictureIds!: readonly string[];
}

/** The practice's logo (W19, BR-23). */
export class PracticeLogoDto {
  @ApiProperty({
    type: PictureDto,
    nullable: true,
    description: 'Null: the letters of the theme stand beside the name',
  })
  readonly picture!: PictureDto | null;

  @ApiProperty({ description: UPLOADS_DESCRIPTION })
  readonly uploads!: boolean;
}

/** The person's own yes to a photo (BR-24): to exactly this one, and to the text they read. */
export class PhotoAgreementDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The photo the person saw; CONFLICT when it is another one by now',
  })
  @IsUUID()
  readonly pictureId!: string;

  @ApiProperty({
    enum: [DOCTOR_PHOTO_CONSENT_VERSION],
    description: 'The version of the text the person read, the current one',
  })
  @IsIn([DOCTOR_PHOTO_CONSENT_VERSION])
  readonly textVersion!: string;
}
