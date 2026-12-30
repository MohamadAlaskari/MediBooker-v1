import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  movingPicture,
  pngChunk,
  sampleLogo,
  samplePhoto,
  sampleRoom,
} from '../../../../test/support/sample-pictures.js';
import type { UploadType } from '../../../common/http/picture-upload.js';
import { barePictureOf } from './picture-container.js';

const SMALL = { width: 60, height: 40 };

function bareOf(file: Buffer, type: UploadType): Buffer {
  const bare = barePictureOf(file, type);
  if (bare === undefined) throw new Error('refused');
  return bare;
}

const pixelsOf = (file: Buffer): Promise<Buffer> => sharp(file).raw().toBuffer();

/** How often these letters stand in a file. */
const timesIn = (file: Buffer, letters: string): number =>
  file.toString('latin1').split(letters).length - 1;

const riffChunk = (name: string, data: string): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32LE(data.length);
  const fill = '\0'.repeat(data.length % 2);
  return Buffer.concat([Buffer.from(name, 'latin1'), length, Buffer.from(data + fill, 'latin1')]);
};

const jpegSegment = (marker: number, data: string): Buffer => {
  const length = Buffer.alloc(2);
  length.writeUInt16BE(data.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, Buffer.from(data, 'latin1')]);
};

describe('barePictureOf', () => {
  describe('a PNG', () => {
    it('keeps its pixels and none of its words, packed or not', async () => {
      const file = await sampleRoom(SMALL).png().toBuffer();
      const words = ['tEXt', 'zTXt', 'iTXt', 'tIME', 'aaAa'].map((name) =>
        pngChunk(name, Buffer.from('Comment\0hidden')),
      );
      // Behind the header, before the pixels: there a decoder unpacks them.
      const upload = Buffer.concat([file.subarray(0, 33), ...words, file.subarray(33)]);
      const bare = bareOf(upload, 'image/png');
      expect(timesIn(upload, 'hidden')).toBe(5);
      expect(timesIn(bare, 'hidden')).toBe(0);
      expect(await pixelsOf(bare)).toEqual(await pixelsOf(file));
    });

    it('keeps its colours, its clear parts and how the camera was held', async () => {
      const file = await sharp(await sampleLogo({ width: 40, height: 20 }, SMALL))
        .withIccProfile('p3')
        .withMetadata({ orientation: 6 })
        .png({ palette: true })
        .toBuffer();
      const bare = bareOf(file, 'image/png');
      const notes = ['PLTE', 'tRNS', 'iCCP', 'eXIf'];
      expect(notes.map((name) => timesIn(file, name))).toEqual([1, 1, 1, 1]);
      expect(notes.map((name) => timesIn(bare, name))).toEqual([1, 1, 1, 1]);
      expect(await pixelsOf(bare)).toEqual(await pixelsOf(file));
    });

    it('keeps the first of what may stand there once, and nothing behind its end', async () => {
      const file = await sampleRoom(SMALL).png().toBuffer();
      const turns = ['first', 'second'].map((note) => pngChunk('eXIf', Buffer.from(note)));
      const upload = Buffer.concat([
        file.subarray(0, 33),
        ...turns,
        file.subarray(33),
        Buffer.from('<script>'),
      ]);
      const bare = bareOf(upload, 'image/png');
      expect([timesIn(bare, 'first'), timesIn(bare, 'second')]).toEqual([1, 0]);
      expect(timesIn(bare, '<script>')).toBe(0);
    });

    it('is refused with more parts than any picture has', async () => {
      const file = await sampleRoom(SMALL).png().toBuffer();
      const empty = Buffer.alloc(100_000 * 12, pngChunk('IDAT', Buffer.alloc(0)));
      const upload = Buffer.concat([file.subarray(0, -12), empty, file.subarray(-12)]);
      expect(barePictureOf(upload, 'image/png')).toBeUndefined();
    });
  });

  describe('a JPEG', () => {
    it('keeps its pixels, its colours and how the camera was held, and no other note', async () => {
      const photo = await samplePhoto(SMALL);
      const file = await sharp(photo).keepMetadata().withIccProfile('p3').jpeg().toBuffer();
      const notes = [
        jpegSegment(0xfe, 'a hidden comment'),
        jpegSegment(0xe1, 'http://ns.adobe.com/xap/1.0/\0hidden'),
        jpegSegment(0xe2, 'MPF\0hidden'),
        jpegSegment(0xed, 'Photoshop 3.0\0hidden'),
      ];
      const upload = Buffer.concat([file.subarray(0, 2), ...notes, file.subarray(2)]);
      const bare = bareOf(upload, 'image/jpeg');
      expect(timesIn(upload, 'hidden')).toBe(4);
      expect(timesIn(bare, 'hidden')).toBe(0);
      expect([timesIn(bare, 'Exif\0'), timesIn(bare, 'ICC_PROFILE\0')]).toEqual([1, 1]);
      expect(await pixelsOf(bare)).toEqual(await pixelsOf(file));
    });

    it('keeps every byte of its scans, and nothing between them or behind its end', () => {
      const start = [0xff, 0xd8, 0xff, 0xda, 0, 2];
      // A 255 among the pixels, a mark to start again at, one byte too many, and a filled-up gap.
      const pixels = [1, 0xff, 0x00, 2, 0xff, 0xd0, 3, 0xff, 0xff];
      const end = [0xff, 0xd9];
      const comment = [...jpegSegment(0xfe, 'hidden')];
      const upload = Buffer.from([...start, ...pixels, ...comment, 4, ...end, 0xff, 0xda, 9]);
      expect([...bareOf(upload, 'image/jpeg')]).toEqual([...start, ...pixels, 4, ...end]);
    });

    it('is refused with more scans than any picture has', () => {
      const scan = Buffer.concat([jpegSegment(0xda, 'x'), Buffer.from([1])]);
      const withScans = (count: number): Buffer =>
        Buffer.concat([
          Buffer.from([0xff, 0xd8]),
          Buffer.alloc(count * scan.length, scan),
          Buffer.from([0xff, 0xd9]),
        ]);
      expect(barePictureOf(withScans(100), 'image/jpeg')).toEqual(withScans(100));
      expect(barePictureOf(withScans(500), 'image/jpeg')).toBeUndefined();
    });
  });

  describe('a WebP', () => {
    it('keeps its pixels and how the camera was held, and says how long it is now', async () => {
      const file = await sampleRoom(SMALL)
        .withMetadata({ orientation: 6 })
        .webp({ lossless: true })
        .toBuffer();
      const words = [riffChunk('XMP ', 'hidden!'), riffChunk('aaaa', 'hidden')];
      const upload = Buffer.concat([file, ...words]);
      upload.writeUInt32LE(upload.length - 8, 4);
      const bare = bareOf(upload, 'image/webp');
      expect(timesIn(bare, 'hidden')).toBe(0);
      expect(timesIn(bare, 'EXIF')).toBe(1);
      expect(bare.readUInt32LE(4)).toBe(bare.length - 8);
      expect(await pixelsOf(bare)).toEqual(await pixelsOf(file));
    });

    it('keeps the first frame when it moves', async () => {
      const upload = await movingPicture();
      expect(timesIn(upload, 'ANMF')).toBe(3);
      const bare = bareOf(upload, 'image/webp');
      expect(timesIn(bare, 'ANMF')).toBe(1);
      expect(await pixelsOf(bare)).toEqual(await pixelsOf(upload));
    });

    it('is refused with more parts than any picture has', async () => {
      const file = await sampleRoom(SMALL).webp().toBuffer();
      const empty = Buffer.alloc(100_000 * 8, riffChunk('XMP ', ''));
      expect(barePictureOf(Buffer.concat([file, empty]), 'image/webp')).toBeUndefined();
    });
  });

  it.each([
    ['image/png', () => sampleRoom(SMALL).png(), 33],
    ['image/webp', () => sampleRoom(SMALL).webp(), 16],
    ['image/jpeg', () => sampleRoom(SMALL).jpeg(), 4],
  ] as const)('leaves a broken %s for its decoder to refuse', async (type, draw, at) => {
    const file = await draw().toBuffer();
    // Its first part claims to be longer than the file, and another file ends in the middle.
    const endless = Buffer.concat([
      file.subarray(0, at),
      Buffer.alloc(4, 0xff),
      file.subarray(at + 4),
    ]);
    for (const upload of [endless, file.subarray(0, file.length / 2)]) {
      await expect(pixelsOf(bareOf(upload, type))).rejects.toThrow();
    }
  });
});
