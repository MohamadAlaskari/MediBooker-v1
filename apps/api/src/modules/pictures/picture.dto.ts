import { ApiProperty } from '@nestjs/swagger';
import type { PhotoState } from './domain/picture.rules.js';

/** The columns that say which files a picture has. */
export const PICTURE_FILES = { id: true, width: true, height: true, widths: true } as const;

export interface PictureColumns {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly widths: readonly number[];
}

/**
 * A picture as every answer names it: a client makes the address of a file from the id and one of
 * the widths, on the route of where it stands (the public page, the installation's logo, the
 * dashboard). The address never changes its content; another picture has another id.
 */
export class PictureDto implements PictureColumns {
  @ApiProperty({ format: 'uuid' })
  readonly id!: string;

  @ApiProperty({ type: 'integer', description: 'Pixels of the largest file', example: 1920 })
  readonly width!: number;

  @ApiProperty({ type: 'integer', description: 'Pixels of the largest file', example: 1280 })
  readonly height!: number;

  @ApiProperty({
    type: 'array',
    items: { type: 'integer' },
    description: 'The width of each file, the smallest first; all have the same shape',
    example: [480, 960, 1920],
  })
  readonly widths!: readonly number[];
}

/** Field by field: a column added later never leaves the API by itself. */
export function pictureOf({ id, width, height, widths }: PictureColumns): PictureColumns {
  return { id, width, height, widths };
}

export const PHOTO_STATES = ['NONE', 'WAITING', 'AGREED'] as const satisfies readonly PhotoState[];

/** The photo of a doctor and whether the practice's page may show it (BR-24). */
export class DoctorPhotoDto {
  @ApiProperty({
    enum: PHOTO_STATES,
    enumName: 'PhotoState',
    description:
      'None, one the doctor has yet to agree to, or one the doctor agreed to. A photo nobody agrees to is deleted after 30 days',
  })
  readonly state!: PhotoState;

  @ApiProperty({ type: PictureDto, nullable: true, description: 'Null exactly without a photo' })
  readonly picture!: PictureDto | null;
}
