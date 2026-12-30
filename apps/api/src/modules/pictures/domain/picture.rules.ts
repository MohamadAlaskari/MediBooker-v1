import type { UploadType } from '../../../common/http/picture-upload.js';
import { textFor } from '../../public-practice/domain/locale.js';

/**
 * The rules of the practice's pictures, its logo and the doctors' photos (M01 part 3, BR-22 to BR-24,
 * ADR 0018): what may be uploaded, which files are made of it, and which photo of a doctor may be
 * shown. Pure, so that the public page and the team read them without the module that keeps the files.
 */

/** As the database names them. */
export type PictureKind = 'GALLERY' | 'DOCTOR_PHOTO' | 'LOGO';

/** Every file the API keeps and answers: encoded anew, so nothing of the upload itself is left. */
export const STORED_TYPE = 'image/webp';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** The pictures of the practice's page. */
export const MAX_GALLERY_PICTURES = 12;

/** Per language: what a picture shows, for people who cannot see it, and its caption. */
export const PICTURE_ALT_MAX = 160;

/** A photo nobody agreed to is deleted after this, and an upload that never finished after that. */
export const WAITING_PHOTO_DAYS = 30;
export const UNFINISHED_UPLOAD_HOURS = 1;

/** More than a phone writes into 10 MB. A small file can claim far more and fill the memory. */
export const MAX_PIXELS = 50_000_000;

/** As long as the longest panorama of a phone: a long, narrow picture is held whole to crop it. */
const MAX_SIDE = 16_384;

/** What the pixels of a picture may take in memory: many files can only be read as a whole. */
const MAX_HELD_BYTES = 150_000_000;

/** A row that is a picture: all its files are stored, and nobody took it away. */
export const LIVE_PICTURE = { storedAt: { not: null }, removedAt: null } as const;

const SIGNATURES: readonly {
  readonly type: UploadType;
  readonly parts: readonly { readonly at: number; readonly bytes: readonly number[] }[];
}[] = [
  { type: 'image/jpeg', parts: [{ at: 0, bytes: [0xff, 0xd8, 0xff] }] },
  {
    type: 'image/png',
    parts: [{ at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
  },
  {
    // "RIFF", four bytes of length, "WEBP".
    type: 'image/webp',
    parts: [
      { at: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
      { at: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
    ],
  },
];

/**
 * What the bytes are, or undefined: nothing the API takes. Never decided by a file's name or by what
 * the browser says.
 */
export function uploadTypeOf(file: Uint8Array): UploadType | undefined {
  return SIGNATURES.find(({ parts }) =>
    parts.every(({ at, bytes }) => bytes.every((byte, index) => file[at + index] === byte)),
  )?.type;
}

/** What a file says about itself before a pixel of it is read. */
export interface PictureHeader {
  readonly type: UploadType;
  readonly width: number;
  readonly height: number;
  readonly channels: number;
  /** 2 with 16 bits a channel. */
  readonly bytesPerSample: number;
  /** A progressive JPEG or an interlaced PNG. */
  readonly interlaced: boolean;
}

/** What the decoder of a format holds for one pixel when it reads the whole picture at once. */
function heldPerPixel({ type, channels, bytesPerSample, interlaced }: PictureHeader): number {
  switch (type) {
    case 'image/jpeg':
      // Two bytes for each sample until its last scan.
      return interlaced ? channels * 2 : channels;
    case 'image/png':
      return channels * bytesPerSample;
    case 'image/webp':
      // With a clear part or without one.
      return 4;
  }
}

/**
 * Whether a picture can be decoded without taking the memory the rest of the API needs. Asked of
 * every file as if it were read as a whole: that depends on more than its header says, such as how
 * the camera was held, and a photo far below these limits passes either way.
 */
export function isDecodable(header: PictureHeader): boolean {
  const { width, height } = header;
  const pixels = width * height;
  return (
    pixels <= MAX_PIXELS &&
    Math.max(width, height) <= MAX_SIDE &&
    pixels * heldPerPixel(header) <= MAX_HELD_BYTES
  );
}

/** The box the largest file of a kind fits into. A photo of a doctor is always a square. */
export const LARGEST_FILE: Readonly<
  Record<PictureKind, { readonly width: number; readonly height: number }>
> = {
  GALLERY: { width: 1920, height: 1920 },
  DOCTOR_PHOTO: { width: 512, height: 512 },
  LOGO: { width: 512, height: 256 },
};

/** The smaller files a browser can choose from. A logo is small as it is. */
const SMALLER_WIDTHS: Readonly<Record<PictureKind, readonly number[]>> = {
  GALLERY: [480, 960],
  DOCTOR_PHOTO: [96, 256],
  LOGO: [],
};

/** A file that is hardly smaller than the next one only takes storage. */
const WORTH_A_FILE = 1.25;

/** The widths of a picture's files, the smallest first and its own last: nothing is enlarged. */
export function fileWidthsOf(kind: PictureKind, width: number): number[] {
  return [...SMALLER_WIDTHS[kind].filter((smaller) => smaller * WORTH_A_FILE <= width), width];
}

/** Where a picture's file lies among the practice's objects (ObjectKey). */
export function filePathOf(pictureId: string, width: number): string {
  return `pictures/${pictureId}/${String(width)}`;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** From here on a shade of grey is white to the eye, with the noise a JPEG leaves around a logo. */
const WHITE = 246;

/**
 * The part of a logo that can be seen on the light plate it stands on, from its shades of grey over
 * white: the margins of a file, clear or white, would make it small beside the practice's name.
 * Undefined: nothing can be seen, as with a white logo made for a dark ground.
 */
export function visibleBoxOf(greys: Uint8Array, width: number): Box | undefined {
  const isVisible = (grey: number): boolean => grey < WHITE;
  const first = greys.findIndex(isVisible);
  if (first === -1) return undefined;
  const top = Math.floor(first / width);
  const bottom = Math.floor(greys.findLastIndex(isVisible) / width);
  let left = width;
  let right = 0;
  for (let row = top; row <= bottom; row += 1) {
    const line = greys.subarray(row * width, (row + 1) * width);
    const start = line.findIndex(isVisible);
    if (start === -1) continue;
    left = Math.min(left, start);
    right = Math.max(right, line.findLastIndex(isVisible));
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Whether a picture of the page says what it shows in the language everyone falls back to. Without
 * that, a person who cannot see it would only learn that there is one, so it stays off the page.
 */
export function isDescribed(alt: unknown, defaultLocale: string): boolean {
  return textFor(alt, defaultLocale, defaultLocale) !== null;
}

/** A doctor's photo: none, one the doctor has not agreed to, or one the page may show. */
export type PhotoState = 'NONE' | 'WAITING' | 'AGREED';

/**
 * BR-24: a photo may be shown only while its doctor agrees to exactly this one. Another photo of the
 * same doctor needs a new yes, whoever uploaded it.
 */
export function photoStateOf(
  photo: { readonly id: string } | null,
  consent: { readonly pictureId: string | null } | null,
): PhotoState {
  if (photo === null) return 'NONE';
  return consent?.pictureId === photo.id ? 'AGREED' : 'WAITING';
}

/** Whether a new order names every picture once, and no other. */
export function isOrderOf(given: readonly string[], stored: readonly string[]): boolean {
  const known = new Set(stored);
  return (
    given.length === known.size &&
    new Set(given).size === known.size &&
    given.every((id) => known.has(id))
  );
}
