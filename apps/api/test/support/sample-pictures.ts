import { crc32 } from 'node:zlib';
import sharp, { type Sharp } from 'sharp';

/** What the synthetic photos say about their camera and their place, to look for it afterwards. */
export const SAMPLE_CAMERA = 'SYNTHETIC-CAMERA-7';

const WALL = { r: 214, g: 232, b: 228 };
const FLOOR = { r: 122, g: 92, b: 66 };
const CHAIR = { r: 10, g: 99, b: 89 };

interface Size {
  readonly width: number;
  readonly height: number;
}

function area(width: number, height: number, background: typeof WALL) {
  return {
    create: {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      channels: 3 as const,
      background,
    },
  };
}

/** A drawn room, never a photo: a wall, a floor in the lowest third, and a chair on the left. */
export function sampleRoom({ width, height }: Size = { width: 1200, height: 900 }): Sharp {
  const at = (share: number, length: number): number => Math.floor(share * length);
  return sharp(area(width, height, WALL)).composite([
    { input: area(width, height / 3, FLOOR), left: 0, top: at(0.66, height) },
    {
      input: area(width / 5, height / 4, CHAIR),
      left: at(0.1, width),
      top: at(0.45, height),
    },
  ]);
}

/** As a phone writes it: with its camera and the place it was taken, in the middle of a desert. */
export function samplePhoto(size?: Size): Promise<Buffer> {
  return sampleRoom(size)
    .withExif({
      IFD0: { Make: SAMPLE_CAMERA, Copyright: SAMPLE_CAMERA },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '20/1 30/1 0/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '50/1 30/1 0/1',
      },
    })
    .jpeg()
    .toBuffer();
}

/** A logo of one colour on a clear canvas: two bars with a clear gap between them, and wide margins. */
export function sampleLogo(
  mark: Size = { width: 400, height: 100 },
  canvas: Size = { width: 1000, height: 800 },
  background = CHAIR,
): Promise<Buffer> {
  return sharp({
    create: { ...canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(
      [0, 0.6].map((share) => ({
        input: area(mark.width * 0.4, mark.height, background),
        left: Math.round((canvas.width - mark.width) / 2 + share * mark.width),
        top: Math.round((canvas.height - mark.height) / 2),
      })),
    )
    .png()
    .toBuffer();
}

/** A WebP of three frames, each of another colour: the first is as red as the wall. */
export function movingPicture(
  { width, height }: Size = { width: 60, height: 40 },
): Promise<Buffer> {
  const frames = [WALL, FLOOR, CHAIR].map(({ r, g, b }) =>
    Buffer.alloc(width * height * 3, Buffer.from([r, g, b])),
  );
  return sharp(Buffer.concat(frames), {
    raw: { width, height: height * frames.length, channels: 3, pageHeight: height },
  })
    .webp({ lossless: true, loop: 0, delay: frames.map(() => 100) })
    .toBuffer();
}

/** One part of a PNG, as its format writes it. */
export function pngChunk(name: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** A PNG of a few bytes that claims to be this large: what a picture bomb looks like from outside. */
export function pngClaiming({ width, height }: Size): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // 8 bits a channel, RGB.
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01])),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
