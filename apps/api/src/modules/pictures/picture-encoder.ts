import { Injectable } from '@nestjs/common';
import sharp, { type OutputInfo, type Sharp, type SharpOptions } from 'sharp';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { UploadType } from '../../common/http/picture-upload.js';
import { barePictureOf } from './domain/picture-container.js';
import {
  fileWidthsOf,
  isDecodable,
  LARGEST_FILE,
  MAX_PIXELS,
  type PictureHeader,
  type PictureKind,
  uploadTypeOf,
  visibleBoxOf,
} from './domain/picture.rules.js';

// For the whole process, because sharp has no other place for it: only the three decoders an upload
// needs, so that no other format of libvips ever sees bytes from outside, no cache of what was read,
// and one thread a picture, so that an upload leaves the rest of the API its processor.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpegBuffer', 'VipsForeignLoadPngBuffer', 'VipsForeignLoadWebpBuffer'],
});
sharp.cache(false);
sharp.concurrency(1);

/**
 * A file that is broken or ends early is refused. One with a mere warning is not: phones write
 * photos with a few stray bytes, and only the pixels of a file are ever used.
 */
const FROM_OUTSIDE = { failOn: 'error', pages: 1 } as const satisfies SharpOptions;

/** Far more than the largest picture takes; then the decoder is stopped. */
const DECODE_SECONDS = 20;

/** The paper of the page and the plate of a logo. */
const PAPER = { r: 255, g: 255, b: 255 };

/** A logo is looked at in this size, for its margins, before it gets its own. */
const LOGO_DRAFT = 1536;

const PHOTO_QUALITY = 80;

interface Pixels {
  readonly data: Buffer;
  readonly info: OutputInfo;
}

export interface EncodedPicture {
  /** Of the largest file. */
  readonly width: number;
  readonly height: number;
  /** The smallest first. */
  readonly files: readonly { readonly width: number; readonly bytes: Uint8Array }[];
}

/**
 * Makes the files of a picture from an upload (ADR 0018). Only the parts of it that are needed to
 * draw the picture reach a decoder. They are decoded exactly once, to plain pixels, and every file is
 * encoded from those: what a photo says about its place, its time and its camera, a hidden thumbnail
 * or a file inside the file never gets any further.
 */
@Injectable()
export class PictureEncoder {
  private last: Promise<unknown> = Promise.resolve();

  /** One picture at a time: nothing else in the API takes as much memory at once. */
  encode(kind: PictureKind, upload: Uint8Array): Promise<EncodedPicture> {
    const turn = this.last.then(() => encodePicture(kind, upload));
    this.last = turn.catch(() => undefined);
    return turn;
  }
}

async function encodePicture(kind: PictureKind, upload: Uint8Array): Promise<EncodedPicture> {
  const type = uploadTypeOf(upload);
  const file = type === undefined ? undefined : barePictureOf(upload, type);
  if (type === undefined || file === undefined) throw new DomainException('PICTURE_NOT_SUPPORTED');
  const header = await headerOf(file, type);
  const decoded = await readable(pixelsOf(decoderOf(kind, file, header)));
  const pixels = kind === 'LOGO' ? await withoutMargins(decoded) : decoded;
  const { width, height } = pixels.info;
  const files: { width: number; bytes: Uint8Array }[] = [];
  for (const fileWidth of fileWidthsOf(kind, width)) {
    const image = again(pixels).resize({ width: fileWidth });
    const encoded =
      kind === 'LOGO' ? image.webp({ nearLossless: true }) : image.webp({ quality: PHOTO_QUALITY });
    files.push({ width: fileWidth, bytes: await encoded.toBuffer() });
  }
  return { width, height, files };
}

/** What the file says about itself, without a pixel of it: enough to refuse one that claims too much. */
async function headerOf(file: Buffer, type: UploadType): Promise<PictureHeader> {
  const { autoOrient, channels, depth, isProgressive } = await readable(
    sharp(file, { ...FROM_OUTSIDE, limitInputPixels: false }).metadata(),
  );
  const header: PictureHeader = {
    type,
    ...autoOrient,
    channels,
    bytesPerSample: depth === 'uchar' ? 1 : 2,
    interlaced: isProgressive,
  };
  if (!isDecodable(header)) {
    throw new DomainException('PICTURE_TOO_LARGE', { params: { reason: 'PIXELS' } });
  }
  return header;
}

function decoderOf(kind: PictureKind, file: Buffer, { width, height }: PictureHeader): Sharp {
  const image = sharp(file, {
    ...FROM_OUTSIDE,
    autoOrient: true,
    limitInputPixels: MAX_PIXELS,
  }).timeout({ seconds: DECODE_SECONDS });
  switch (kind) {
    case 'GALLERY':
      return image
        .resize({ ...LARGEST_FILE.GALLERY, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: PAPER });
    case 'DOCTOR_PHOTO': {
      const side = Math.min(LARGEST_FILE.DOCTOR_PHOTO.width, width, height);
      return image
        .resize({ width: side, height: side, fit: 'cover', position: sharp.strategy.attention })
        .flatten({ background: PAPER });
    }
    case 'LOGO':
      return image
        .resize({ width: LOGO_DRAFT, height: LOGO_DRAFT, fit: 'inside', withoutEnlargement: true })
        .ensureAlpha();
  }
}

/** A logo as large as the header lets it be, without the margins of its file. */
async function withoutMargins(logo: Pixels): Promise<Pixels> {
  const greys = await again(logo)
    .flatten({ background: PAPER })
    .toColourspace('b-w')
    .raw()
    .toBuffer();
  const box = visibleBoxOf(greys, logo.info.width);
  if (box === undefined) {
    throw new DomainException('PICTURE_NOT_SUPPORTED', { params: { reason: 'NOT_VISIBLE' } });
  }
  return pixelsOf(
    again(logo)
      .extract(box)
      .resize({ ...LARGEST_FILE.LOGO, fit: 'inside', withoutEnlargement: true }),
  );
}

function pixelsOf(image: Sharp): Promise<Pixels> {
  return image.raw().toBuffer({ resolveWithObject: true });
}

/** From pixels the API decoded itself: no decoder of a file format takes part any more. */
function again({ data, info: { width, height, channels } }: Pixels): Sharp {
  return sharp(data, { raw: { width, height, channels } });
}

/** A file the decoder gives up on is no picture. Its message may repeat parts of the file: dropped. */
async function readable<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch {
    throw new DomainException('PICTURE_NOT_SUPPORTED');
  }
}
