import { describe, expect, it } from 'vitest';
import {
  fileWidthsOf,
  filePathOf,
  isDecodable,
  isDescribed,
  isOrderOf,
  photoStateOf,
  type PictureHeader,
  uploadTypeOf,
  visibleBoxOf,
} from './picture.rules.js';

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const ascii = (text: string): number[] => [...Buffer.from(text, 'latin1')];

describe('uploadTypeOf', () => {
  it.each([
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16)],
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)],
    ['image/webp', bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBPVP8 '))],
  ])('knows %s by its first bytes', (type, file) => {
    expect(uploadTypeOf(file)).toBe(type);
  });

  it.each([
    ['nothing', bytes()],
    ['the start of a JPEG only', bytes(0xff, 0xd8)],
    ['a GIF', bytes(...ascii('GIF89a'), 0, 0)],
    ['an SVG', bytes(...ascii('<svg xmlns="http://www.w3.org/2000/svg">'))],
    ['a PDF', bytes(...ascii('%PDF-1.7'))],
    ['a TIFF', bytes(0x49, 0x49, 0x2a, 0x00)],
    ['a WAVE file, which is RIFF too', bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVEfmt '))],
    ['an HEIC photo of a phone', bytes(0, 0, 0, 24, ...ascii('ftypheic'))],
    ['HTML', bytes(...ascii('<!doctype html><script>'))],
  ])('takes no %s', (_what, file) => {
    expect(uploadTypeOf(file)).toBeUndefined();
  });
});

describe('isDecodable', () => {
  const header = (change: Partial<PictureHeader> = {}): PictureHeader => ({
    type: 'image/jpeg',
    width: 6000,
    height: 4000,
    channels: 3,
    bytesPerSample: 1,
    interlaced: false,
    ...change,
  });

  it('takes the photo of a phone, and stops above 50 megapixels', () => {
    expect(isDecodable(header())).toBe(true);
    expect(isDecodable(header({ width: 10_000, height: 5_000 }))).toBe(true);
    expect(isDecodable(header({ width: 10_000, height: 5_001 }))).toBe(false);
    expect(isDecodable(header({ width: 65_000, height: 65_000 }))).toBe(false);
  });

  it('counts what a progressive JPEG holds in memory: two bytes a sample', () => {
    expect(isDecodable(header({ interlaced: true }))).toBe(true);
    expect(isDecodable(header({ interlaced: true, width: 5000, height: 5000 }))).toBe(true);
    expect(isDecodable(header({ interlaced: true, width: 5001, height: 5000 }))).toBe(false);
  });

  it.each([true, false])(
    'counts the channels and the depth of a PNG, interlaced: %s',
    (interlaced) => {
      const png = { type: 'image/png', interlaced, channels: 4 } as const;
      expect(isDecodable(header(png))).toBe(true);
      expect(isDecodable(header({ ...png, bytesPerSample: 2 }))).toBe(false);
      // 4000 pixels on the longer side, what the dashboard advises, always work.
      expect(isDecodable(header({ ...png, bytesPerSample: 2, width: 4000 }))).toBe(true);
    },
  );

  it('counts four bytes for each pixel of a WebP, also of one without a clear part', () => {
    const webp = { type: 'image/webp', height: 5000 } as const;
    expect(isDecodable(header({ ...webp, width: 7500 }))).toBe(true);
    expect(isDecodable(header({ ...webp, width: 7501 }))).toBe(false);
  });

  it('takes a panorama, and nothing longer: to crop it, it is held whole', () => {
    expect(isDecodable(header({ width: 16_384, height: 3000 }))).toBe(true);
    expect(isDecodable(header({ width: 16_385, height: 100 }))).toBe(false);
    expect(isDecodable(header({ width: 100, height: 16_385 }))).toBe(false);
  });
});

describe('fileWidthsOf', () => {
  it('has the smaller files only as far as the picture is wider, and never a larger one', () => {
    expect(fileWidthsOf('GALLERY', 1920)).toEqual([480, 960, 1920]);
    expect(fileWidthsOf('GALLERY', 1440)).toEqual([480, 960, 1440]);
    expect(fileWidthsOf('GALLERY', 1000)).toEqual([480, 1000]);
    expect(fileWidthsOf('GALLERY', 500)).toEqual([500]);
    expect(fileWidthsOf('DOCTOR_PHOTO', 512)).toEqual([96, 256, 512]);
    expect(fileWidthsOf('DOCTOR_PHOTO', 200)).toEqual([96, 200]);
    expect(fileWidthsOf('LOGO', 512)).toEqual([512]);
  });
});

it('names a file by its picture and its width', () => {
  expect(filePathOf('0f8f2c9e-0000-4000-8000-000000000001', 960)).toBe(
    'pictures/0f8f2c9e-0000-4000-8000-000000000001/960',
  );
});

describe('isDescribed', () => {
  it.each([
    [{ ar: 'المدخل' }, true],
    [{ ar: 'المدخل', en: 'The entrance' }, true],
    [{ en: 'The entrance' }, false],
    [{ ar: '' }, false],
    [{}, false],
    [null, false],
  ])('of %j in Arabic is %s', (alt, described) => {
    expect(isDescribed(alt, 'ar')).toBe(described);
  });
});

describe('visibleBoxOf', () => {
  /** A drawing: a dot is white, x is ink, and + the noise a JPEG leaves. */
  const greys = (...rows: string[]): [Uint8Array, number] => [
    Uint8Array.from(Array.from(rows.join(''), (cell) => ({ '.': 255, '+': 248 })[cell] ?? 10)),
    rows[0]?.length ?? 0,
  ];

  it('cuts the margins, not the gaps inside', () => {
    expect(visibleBoxOf(...greys('......', '..x...', '......', '...xx.', '......'))).toEqual({
      left: 2,
      top: 1,
      width: 3,
      height: 3,
    });
  });

  it('leaves a logo without margins as it is', () => {
    expect(visibleBoxOf(...greys('x..', '...', '..x'))).toEqual({
      left: 0,
      top: 0,
      width: 3,
      height: 3,
    });
  });

  it('takes noise near white for white, and finds nothing in a white logo', () => {
    expect(visibleBoxOf(...greys('+..+', '.x+.', '+..+'))).toEqual({
      left: 1,
      top: 1,
      width: 1,
      height: 1,
    });
    expect(visibleBoxOf(...greys('+..', '..+'))).toBeUndefined();
  });
});

describe('photoStateOf', () => {
  const photo = { id: 'photo-2' };

  it('is agreed only with a consent to exactly this photo', () => {
    expect(photoStateOf(null, null)).toBe('NONE');
    expect(photoStateOf(null, { pictureId: 'photo-2' })).toBe('NONE');
    expect(photoStateOf(photo, null)).toBe('WAITING');
    expect(photoStateOf(photo, { pictureId: 'photo-1' })).toBe('WAITING');
    expect(photoStateOf(photo, { pictureId: null })).toBe('WAITING');
    expect(photoStateOf(photo, { pictureId: 'photo-2' })).toBe('AGREED');
  });
});

describe('isOrderOf', () => {
  it('takes every picture once, and no other', () => {
    expect(isOrderOf(['b', 'a'], ['a', 'b'])).toBe(true);
    expect(isOrderOf([], [])).toBe(true);
    expect(isOrderOf(['a'], ['a', 'b'])).toBe(false);
    expect(isOrderOf(['a', 'a'], ['a', 'b'])).toBe(false);
    expect(isOrderOf(['a', 'c'], ['a', 'b'])).toBe(false);
    expect(isOrderOf(['a', 'b', 'b'], ['a', 'b'])).toBe(false);
  });
});
