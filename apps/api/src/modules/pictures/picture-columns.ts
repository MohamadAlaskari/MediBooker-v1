import { LIVE_PICTURE, photoStateOf } from './domain/picture.rules.js';
import {
  type DoctorPhotoDto,
  PICTURE_FILES,
  type PictureColumns,
  pictureOf,
} from './picture.dto.js';

/** The pictures of the practice's page, described or not. */
export const GALLERY = { kind: 'GALLERY', ...LIVE_PICTURE } as const;

/** Their order on the page. Two never share a place, but a tie would let them jump. */
export const GALLERY_ORDER = [{ sortOrder: 'asc' as const }, { id: 'asc' as const }];

/** The practice's logo, of which there is at most one. */
export const LOGO = { kind: 'LOGO', ...LIVE_PICTURE } as const;

/** The photo of a doctor, of whom there is at most one. */
export const DOCTOR_PHOTO = { kind: 'DOCTOR_PHOTO', ...LIVE_PICTURE } as const;

/** A doctor's yes to a photo, of which at most one is in force. */
export const PHOTO_CONSENT = { type: 'PHOTO', withdrawnAt: null } as const;

/** What a query of doctors selects to know the photo of each and whether the doctor agreed to it. */
export const PHOTO_OF_DOCTOR = {
  pictures: { where: DOCTOR_PHOTO, select: PICTURE_FILES },
  consents: { where: PHOTO_CONSENT, select: { pictureId: true } },
} as const;

/** What such a query found; a consent of another type names no picture and counts for none. */
export interface PhotoRows {
  readonly pictures: readonly PictureColumns[];
  readonly consents: readonly { readonly pictureId: string | null }[];
}

/** For the doctor and practice management: also a photo that waits. */
export function doctorPhotoOf({ pictures, consents }: PhotoRows): DoctorPhotoDto {
  const photo = pictures[0] ?? null;
  const consent = consents.find(({ pictureId }) => pictureId !== null) ?? null;
  return {
    state: photoStateOf(photo, consent),
    picture: photo === null ? null : pictureOf(photo),
  };
}

/** For everyone else: only one the doctor agreed to (BR-24). */
export function agreedPhotoOf(rows: PhotoRows): PictureColumns | null {
  const { state, picture } = doctorPhotoOf(rows);
  return state === 'AGREED' ? picture : null;
}
