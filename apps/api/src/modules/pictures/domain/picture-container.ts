import type { UploadType } from '../../../common/http/picture-upload.js';

/**
 * What a JPEG, a PNG and a WebP are made of, one part after the other (ADR 0018, security review of
 * M01 part 3). A decoder goes through every part it knows, and no limit of ours stops it there: the
 * packed comments of a PNG of 800 KB fill gigabytes, and the 200,000 frames of a WebP or the 6,000
 * scans of a JPEG keep it busy for more than a minute. So only the parts a still picture needs reach
 * one, and no file with more of them than a real one has.
 */
interface Part {
  readonly name: string;
  readonly from: number;
  readonly to: number;
}

interface Container {
  readonly partsOf: (file: Buffer) => Iterable<Part>;
  /** Far more than a real file has. */
  readonly maxParts: number;
  /** What is drawn, and what says how: colours, clear parts, how the camera was held. */
  readonly needed: ReadonlyMap<string, number>;
}

const ANY_NUMBER = Number.POSITIVE_INFINITY;

const PNG_HEAD = 8;
/** Before and behind the data of a chunk: its length and name, and its checksum. */
const PNG_CHUNK = 12;

function* pngParts(file: Buffer): Iterable<Part> {
  yield { name: 'head', from: 0, to: PNG_HEAD };
  let at = PNG_HEAD;
  while (at + PNG_CHUNK <= file.length) {
    const to = at + PNG_CHUNK + file.readUInt32BE(at);
    const name = file.toString('latin1', at + 4, at + 8);
    yield { name, from: at, to };
    if (name === 'IEND') return;
    at = to;
  }
}

/** "RIFF", the length of the rest, "WEBP". */
const WEBP_HEAD = 12;
const WEBP_CHUNK = 8;

function* webpParts(file: Buffer): Iterable<Part> {
  yield { name: 'head', from: 0, to: WEBP_HEAD };
  let at = WEBP_HEAD;
  while (at + WEBP_CHUNK <= file.length) {
    const length = file.readUInt32LE(at + 4);
    // An odd number of bytes is filled up with one more.
    const to = at + WEBP_CHUNK + length + (length % 2);
    yield { name: file.toString('latin1', at, at + 4), from: at, to };
    at = to;
  }
}

const JPEG_END = 0xd9;

/** The notes of a JPEG by their marker, when they begin like this. Every other one is a stranger's. */
const JPEG_NOTES: ReadonlyMap<number, string> = new Map([
  [0xe0, 'JFIF\0'],
  [0xe1, 'Exif\0'],
  [0xe2, 'ICC_PROFILE\0'],
  [0xee, 'Adobe'],
]);

/** Its frames, tables and scans: C0 to CF, DA, DB and DD. */
function drawsJpeg(marker: number): boolean {
  return (marker & 0xf0) === 0xc0 || marker === 0xda || marker === 0xdb || marker === 0xdd;
}

function jpegPartNameOf(file: Buffer, at: number): string {
  const marker = file[at + 1] ?? 0;
  if (drawsJpeg(marker)) return 'picture';
  const start = JPEG_NOTES.get(marker);
  if (start === undefined) return 'other';
  return file.toString('latin1', at + 4, at + 4 + start.length) === start ? start : 'other';
}

/**
 * Where the next segment begins. The bytes before it are the pixels of a scan: there a marker is
 * followed by 0, or is one of the ten without a length.
 */
function nextJpegSegment(file: Buffer, from: number): number {
  for (let at = from; at + 1 < file.length; at += 1) {
    if (file[at] !== 0xff) continue;
    const marker = file[at + 1] ?? 0;
    if (marker > 0x01 && marker !== 0xff && (marker < 0xd0 || marker > 0xd8)) return at;
  }
  return file.length;
}

function* jpegParts(file: Buffer): Iterable<Part> {
  let at = 0;
  while (at < file.length) {
    const segment = nextJpegSegment(file, at);
    if (segment > at) yield { name: 'picture', from: at, to: segment };
    if (segment === file.length) return;
    if (file[segment + 1] === JPEG_END) {
      yield { name: 'picture', from: segment, to: segment + 2 };
      return;
    }
    // Its length counts its own two bytes.
    const length = (file[segment + 2] ?? 0) * 256 + (file[segment + 3] ?? 0);
    at = segment + 2 + length;
    yield { name: jpegPartNameOf(file, segment), from: segment, to: at };
  }
}

const CONTAINERS: Readonly<Record<UploadType, Container>> = {
  'image/jpeg': {
    partsOf: jpegParts,
    // A scan is two of them or more, and each goes through the whole picture again.
    maxParts: 1000,
    needed: new Map([
      ['picture', ANY_NUMBER],
      ['JFIF\0', 1],
      ['Exif\0', 1],
      // A colour profile comes in as many pieces as one byte can count.
      ['ICC_PROFILE\0', 255],
      ['Adobe', 1],
    ]),
  },
  'image/png': {
    partsOf: pngParts,
    maxParts: 100_000,
    needed: new Map([
      ['head', 1],
      ['IHDR', 1],
      ['PLTE', 1],
      ['tRNS', 1],
      ['gAMA', 1],
      ['cHRM', 1],
      ['sRGB', 1],
      ['iCCP', 1],
      ['eXIf', 1],
      ['IDAT', ANY_NUMBER],
      ['IEND', 1],
    ]),
  },
  'image/webp': {
    partsOf: webpParts,
    maxParts: 100_000,
    needed: new Map([
      ['head', 1],
      ['VP8X', 1],
      ['ICCP', 1],
      ['ALPH', 1],
      ['VP8 ', 1],
      ['VP8L', 1],
      // Of a moving picture the first frame.
      ['ANIM', 1],
      ['ANMF', 1],
      ['EXIF', 1],
    ]),
  },
};

/**
 * A copy of an upload with nothing in it but its picture: no comment, no second picture, nothing
 * behind the end. Undefined for a file of more parts than any picture has. A file that is broken or
 * ends early stays so, for the decoder to refuse.
 */
export function barePictureOf(upload: Uint8Array, type: UploadType): Buffer | undefined {
  const file = Buffer.from(upload.buffer, upload.byteOffset, upload.byteLength);
  const { partsOf, maxParts, needed } = CONTAINERS[type];
  const taken = new Map<string, number>();
  // One buffer for all of them: a copy of each part would take more than the file.
  const bare = Buffer.allocUnsafe(file.length);
  let size = 0;
  let count = 0;
  for (const { name, from, to } of partsOf(file)) {
    count += 1;
    if (count > maxParts) return undefined;
    const before = taken.get(name) ?? 0;
    if (before >= (needed.get(name) ?? 0)) continue;
    taken.set(name, before + 1);
    size += file.copy(bare, size, from, to);
  }
  // The head of a WebP says how long the rest is.
  if (type === 'image/webp') bare.writeUInt32LE(size - 8, 4);
  return bare.subarray(0, size);
}
