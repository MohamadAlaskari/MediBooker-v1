import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  movingPicture,
  pngClaiming,
  SAMPLE_CAMERA,
  sampleLogo,
  samplePhoto,
  sampleRoom,
} from '../../../test/support/sample-pictures.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import { type EncodedPicture, PictureEncoder } from './picture-encoder.js';

const encoder = new PictureEncoder();

async function refusalOf(work: Promise<unknown>): Promise<unknown> {
  const error: unknown = await work.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof DomainException)) throw new Error('not refused', { cause: error });
  return error.params === undefined ? error.code : [error.code, error.params];
}

function sizesOf({ files }: EncodedPicture): Promise<unknown[]> {
  return Promise.all(
    files.map(async ({ bytes }) => {
      const { format, width, height } = await sharp(bytes).metadata();
      return [format, width, height];
    }),
  );
}

/** The colour of one pixel, given as shares of the width and the height. */
async function colourAt(file: Uint8Array, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const at =
    (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * info.channels;
  return [...data.subarray(at, at + info.channels)];
}

function largestOf({ files }: EncodedPicture): Uint8Array {
  const largest = files.at(-1);
  if (largest === undefined) throw new Error('no file');
  return largest.bytes;
}

describe('PictureEncoder', () => {
  describe('a picture of the page', () => {
    it('becomes WebP files of three widths, as large as 1920 pixels', async () => {
      const upload = await samplePhoto({ width: 2400, height: 1600 });
      const picture = await encoder.encode('GALLERY', upload);
      expect(picture).toMatchObject({ width: 1920, height: 1280 });
      expect(await sizesOf(picture)).toEqual([
        ['webp', 480, 320],
        ['webp', 960, 640],
        ['webp', 1920, 1280],
      ]);
    });

    it('is never enlarged, and keeps its shape when it stands', async () => {
      const small = await encoder.encode('GALLERY', await samplePhoto({ width: 400, height: 300 }));
      expect(await sizesOf(small)).toEqual([['webp', 400, 300]]);
      const standing = await encoder.encode(
        'GALLERY',
        await samplePhoto({ width: 1500, height: 3000 }),
      );
      expect(standing).toMatchObject({ width: 960, height: 1920 });
    });

    it('loses its camera, its place and every other word about it', async () => {
      const upload = await samplePhoto();
      const before = await sharp(upload).metadata();
      expect(before.exif).toBeDefined();
      expect(upload.includes(SAMPLE_CAMERA)).toBe(true);

      for (const { bytes } of (await encoder.encode('GALLERY', upload)).files) {
        const { exif, icc, iptc, xmp, comments } = await sharp(bytes).metadata();
        expect({ exif, icc, iptc, xmp, comments }).toEqual({});
        expect(Buffer.from(bytes).includes(SAMPLE_CAMERA)).toBe(false);
        expect(Buffer.from(bytes).includes('EXIF')).toBe(false);
      }
    });

    it.each(['jpeg', 'png', 'webp'] as const)(
      'stands as the phone was held, as %s',
      async (format) => {
        const upload = await sampleRoom({ width: 800, height: 600 })
          .withMetadata({ orientation: 6 })
          .toFormat(format)
          .toBuffer();
        const picture = await encoder.encode('GALLERY', upload);
        expect(picture).toMatchObject({ width: 600, height: 800 });
        // Turned to the right: the floor of the room is on the left now.
        expect((await colourAt(largestOf(picture), 0.05, 0.5))[0]).toBeLessThan(150);
        expect((await colourAt(largestOf(picture), 0.95, 0.5))[0]).toBeGreaterThan(190);
      },
    );

    it('stands on white where it was clear', async () => {
      const picture = await encoder.encode('GALLERY', await sampleLogo());
      expect(await colourAt(largestOf(picture), 0.02, 0.02)).toEqual([255, 255, 255]);
    });

    it.each([
      ['a PNG with 16 bits a channel', () => sampleRoom().toColourspace('rgb16').png()],
      ['a palette PNG', () => sampleRoom().png({ palette: true })],
      ['an interlaced PNG', () => sampleRoom().png({ progressive: true })],
      ['a progressive JPEG', () => sampleRoom().jpeg({ progressive: true })],
      ['a CMYK JPEG', () => sampleRoom().toColourspace('cmyk').jpeg()],
      ['a WebP without loss', () => sampleRoom().webp({ lossless: true })],
    ])('may be %s', async (_what, draw) => {
      const picture = await encoder.encode('GALLERY', await draw().toBuffer());
      expect(picture).toMatchObject({ width: 1200, height: 900 });
      const [red = 0, green = 0, blue = 0] = await colourAt(largestOf(picture), 0.8, 0.2);
      // The wall of the room; CMYK moves a colour a little.
      expect(Math.abs(red - 214)).toBeLessThan(20);
      expect(Math.abs(green - 232)).toBeLessThan(20);
      expect(Math.abs(blue - 228)).toBeLessThan(20);
    });

    it.each(['jpeg', 'png', 'webp'] as const)(
      'keeps its colours from a wider space, as %s',
      async (format) => {
        const upload = await sampleRoom()
          .withIccProfile('p3')
          .toFormat(format, { quality: 95 })
          .toBuffer();
        const picture = await encoder.encode('GALLERY', upload);
        const [red = 0, green = 0, blue = 0] = await colourAt(largestOf(picture), 0.2, 0.55);
        // The chair. Read without its profile, it would have three times as much red.
        expect(Math.abs(red - 10)).toBeLessThan(12);
        expect(Math.abs(green - 99)).toBeLessThan(6);
        expect(Math.abs(blue - 89)).toBeLessThan(6);
      },
    );

    it('is the first frame of a moving one', async () => {
      const picture = await encoder.encode('GALLERY', await movingPicture());
      expect(picture).toMatchObject({ width: 60, height: 40 });
      expect((await colourAt(largestOf(picture), 0.5, 0.5))[0]).toBeGreaterThan(200);
    });

    it('may be grey', async () => {
      const upload = await sampleRoom().greyscale().toColourspace('b-w').jpeg().toBuffer();
      expect((await sharp(upload).metadata()).channels).toBe(1);
      const picture = await encoder.encode('GALLERY', upload);
      expect(picture).toMatchObject({ width: 1200, height: 900 });
    });

    it('may have a few stray bytes before its end, as some phones write', async () => {
      const upload = await samplePhoto();
      const stray = Buffer.concat([
        upload.subarray(0, -2),
        Buffer.from([1, 2, 3]),
        upload.subarray(-2),
      ]);
      expect(await encoder.encode('GALLERY', stray)).toMatchObject({ width: 1200 });
    });
  });

  describe('a photo of a doctor', () => {
    it('is a square of three sizes', async () => {
      const upload = await samplePhoto({ width: 900, height: 1200 });
      const photo = await encoder.encode('DOCTOR_PHOTO', upload);
      expect(photo).toMatchObject({ width: 512, height: 512 });
      expect(await sizesOf(photo)).toEqual([
        ['webp', 96, 96],
        ['webp', 256, 256],
        ['webp', 512, 512],
      ]);
    });

    it('stays small when it is small', async () => {
      const upload = await samplePhoto({ width: 300, height: 200 });
      expect(await sizesOf(await encoder.encode('DOCTOR_PHOTO', upload))).toEqual([
        ['webp', 96, 96],
        ['webp', 200, 200],
      ]);
    });
  });

  describe('a logo', () => {
    it('loses its clear margins and stays clear', async () => {
      const logo = await encoder.encode('LOGO', await sampleLogo());
      expect(logo).toMatchObject({ width: 400, height: 100 });
      expect(logo.files).toHaveLength(1);
      expect((await colourAt(largestOf(logo), 0.1, 0.5)).at(-1)).toBe(255);
      expect((await colourAt(largestOf(logo), 0.5, 0.5)).at(-1)).toBe(0);
    });

    it('fits into 512 by 256 pixels', async () => {
      const tall = await sampleLogo({ width: 600, height: 900 }, { width: 1000, height: 1000 });
      expect(await encoder.encode('LOGO', tall)).toMatchObject({ width: 171, height: 256 });
      const wide = await sampleLogo({ width: 1400, height: 140 }, { width: 1500, height: 500 });
      expect(await encoder.encode('LOGO', wide)).toMatchObject({ width: 512, height: 51 });
    });

    it('loses white margins too', async () => {
      const upload = await sharp(await sampleLogo())
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .jpeg()
        .toBuffer();
      const { width, height } = await encoder.encode('LOGO', upload);
      // The noise of a JPEG may leave a pixel or two at the edge.
      expect(Math.abs(width - 400)).toBeLessThan(10);
      expect(Math.abs(height - 100)).toBeLessThan(10);
    });

    it('may be grey and half clear', async () => {
      const upload = await sharp(await sampleLogo())
        .toColourspace('b-w')
        .png()
        .toBuffer();
      const logo = await encoder.encode('LOGO', upload);
      expect(logo).toMatchObject({ width: 400, height: 100 });
      expect((await colourAt(largestOf(logo), 0.1, 0.5)).at(-1)).toBe(255);
      expect((await colourAt(largestOf(logo), 0.5, 0.5)).at(-1)).toBe(0);
    });

    it('is refused when a light plate would show nothing of it', async () => {
      const white = await sampleLogo(undefined, undefined, { r: 255, g: 255, b: 255 });
      expect(await refusalOf(encoder.encode('LOGO', white))).toEqual([
        'PICTURE_NOT_SUPPORTED',
        { reason: 'NOT_VISIBLE' },
      ]);
    });
  });

  describe('what it refuses', () => {
    it.each([
      ['an empty body', Buffer.alloc(0)],
      ['a text', Buffer.from('not a picture')],
      ['an SVG, which can carry scripts', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
      ['the head of a JPEG with nothing behind it', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])],
      [
        'HTML behind the head of a PNG',
        Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          Buffer.from('<script>'),
        ]),
      ],
    ])('%s', async (_what, upload) => {
      expect(await refusalOf(encoder.encode('GALLERY', upload))).toBe('PICTURE_NOT_SUPPORTED');
    });

    it.each(['jpeg', 'png', 'webp'] as const)('a %s that ends early', async (format) => {
      const upload = await sampleRoom().toFormat(format).toBuffer();
      const half = upload.subarray(0, Math.floor(upload.length / 2));
      expect(await refusalOf(encoder.encode('GALLERY', half))).toBe('PICTURE_NOT_SUPPORTED');
    });

    it('a file of more parts than any picture has', async () => {
      const upload = await samplePhoto();
      const comments = Buffer.alloc(1000 * 5, Buffer.from([0xff, 0xfe, 0, 3, 65]));
      const file = Buffer.concat([upload.subarray(0, 2), comments, upload.subarray(2)]);
      expect(await refusalOf(encoder.encode('GALLERY', file))).toBe('PICTURE_NOT_SUPPORTED');
    });

    it('a small file that claims more pixels than the memory has room for', async () => {
      const bomb = pngClaiming({ width: 60_000, height: 60_000 });
      expect(bomb.length).toBeLessThan(100);
      expect(await refusalOf(encoder.encode('GALLERY', bomb))).toEqual([
        'PICTURE_TOO_LARGE',
        { reason: 'PIXELS' },
      ]);
    });
  });

  it('keeps nothing of a file hidden behind the picture', async () => {
    const hidden = '<script>steal()</script>';
    const upload = Buffer.concat([await samplePhoto(), Buffer.from(hidden)]);
    for (const { bytes } of (await encoder.encode('GALLERY', upload)).files) {
      expect(Buffer.from(bytes).includes(hidden)).toBe(false);
    }
  });

  it('goes on after a refused picture, one after the other', async () => {
    const good = await samplePhoto({ width: 300, height: 200 });
    const [refused, first, second] = await Promise.allSettled([
      encoder.encode('GALLERY', Buffer.from('nothing')),
      encoder.encode('GALLERY', good),
      encoder.encode('GALLERY', good),
    ]);
    expect([refused.status, first.status, second.status]).toEqual([
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
  });
});
