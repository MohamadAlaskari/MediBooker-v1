/**
 * The pictures of the demo practices (08 M01 part 3, ADR 0018): drawings of rooms that do not exist,
 * a logo, and two portraits of people who were made up. Each takes the way of an upload, through the
 * API's own encoder into its file storage, so the demo shows what a practice would really get.
 */
import { readFile } from 'node:fs/promises';
import { DOCTOR_PHOTO_CONSENT_VERSION } from '@medibooker/i18n';
import type { Client } from 'pg';
import {
  filePathOf,
  type PictureKind,
  STORED_TYPE,
} from '../src/modules/pictures/domain/picture.rules.js';
import { type EncodedPicture, PictureEncoder } from '../src/modules/pictures/picture-encoder.js';
import { ObjectKey } from '../src/modules/storage/object-key.js';
import type { ObjectStorage } from '../src/modules/storage/object-storage.js';
import { CONSENT, type LocaleText, PICTURE, rowId, seedStaffId } from './seed-practices.js';

/** A fixed time: the seed never reads the clock, so its rows are the same on every run. */
const STORED_AT = '2026-11-01T00:00:00.000Z';

/**
 * As far ahead as the seed's slots: a photo that nobody agrees to is deleted 30 days after it was
 * stored (BR-24), and the demo is to show one for longer than that.
 */
const STILL_WAITING_AT = '2036-01-01T00:00:00.000Z';

interface SeedPicture {
  /** `pictures.id`, fixed: the names of its files as well. */
  readonly id: string;
  readonly kind: PictureKind;
  /** `prisma/seed-pictures/<file>.webp`. */
  readonly file: string;
  readonly alt?: LocaleText;
  /** Its place on the page. */
  readonly sortOrder?: number;
  readonly doctor?: {
    readonly staffMemberId: string;
    /** The doctor's yes to exactly this photo; without one it waits for it. */
    readonly consentId?: string;
  };
}

/** The pictures of a practice's page, in their order. */
function rooms(
  practice: number,
  entries: readonly (readonly [file: string, alt: LocaleText])[],
): readonly SeedPicture[] {
  return entries.map(([file, alt], index) => ({
    id: rowId(practice, PICTURE, index + 1),
    kind: 'GALLERY',
    file,
    alt,
    sortOrder: index,
  }));
}

/** The pictures of each seed practice, by its slug. */
export const SEED_PICTURES: Readonly<Record<string, readonly SeedPicture[]>> = {
  'al-noor': [
    ...rooms(1, [
      ['reception', { ar: 'مكتب الاستقبال', en: 'The reception' }],
      ['waiting-room', { ar: 'غرفة الانتظار', en: 'The waiting room' }],
      ['consulting-room', { ar: 'غرفة الفحص', en: 'A consulting room' }],
      ['entrance', { ar: 'المدخل بلا درجات', en: 'The step-free entrance' }],
      ['childrens-corner', { ar: 'ركن الأطفال', en: 'The children’s corner' }],
      ['ultrasound', { ar: 'جهاز الموجات فوق الصوتية', en: 'The ultrasound' }],
    ]),
    { id: rowId(1, PICTURE, 7), kind: 'LOGO', file: 'logo' },
    {
      id: rowId(1, PICTURE, 8),
      kind: 'DOCTOR_PHOTO',
      file: 'doctor-1',
      doctor: { staffMemberId: seedStaffId(1, 1), consentId: rowId(1, CONSENT, 3) },
    },
    {
      id: rowId(1, PICTURE, 9),
      kind: 'DOCTOR_PHOTO',
      file: 'doctor-2',
      doctor: { staffMemberId: seedStaffId(1, 2) },
    },
  ],
  lindenhof: rooms(2, [
    ['reception', { de: 'Der Empfang', en: 'The reception' }],
    ['waiting-room', { de: 'Das Wartezimmer', en: 'The waiting room' }],
    ['consulting-room', { de: 'Ein Behandlungszimmer', en: 'A consulting room' }],
  ]),
};

/** Its files, encoded and stored. The ids are fixed, so a run after one that stopped replaces them. */
async function storeFiles(
  practiceId: string,
  { id, kind, file }: SeedPicture,
  storage: ObjectStorage,
  encoder: PictureEncoder,
): Promise<EncodedPicture> {
  const source = await readFile(new URL(`./seed-pictures/${file}.webp`, import.meta.url));
  const picture = await encoder.encode(kind, source);
  for (const { width, bytes } of picture.files) {
    await storage.put(ObjectKey.of(practiceId, filePathOf(id, width)), bytes, STORED_TYPE);
  }
  return picture;
}

/** The row of a picture whose files are stored, with the yes of its doctor. */
async function insertPicture(
  owner: Client,
  { id, kind, alt, sortOrder, doctor }: SeedPicture,
  { width, height, files }: EncodedPicture,
): Promise<void> {
  const isWaiting = doctor !== undefined && doctor.consentId === undefined;
  await owner.query(
    `INSERT INTO pictures (id, kind, staff_member_id, alt, sort_order, width, height, widths,
       created_at, stored_at)
     VALUES ($1, $2::picture_kind, $3, $4, $5, $6, $7, $8, $9, $9)`,
    [
      id,
      kind,
      doctor?.staffMemberId ?? null,
      alt ?? {},
      sortOrder ?? 0,
      width,
      height,
      files.map((file) => file.width),
      isWaiting ? STILL_WAITING_AT : STORED_AT,
    ],
  );
  if (doctor?.consentId === undefined) return;
  // One of before stays as it is, also when it was withdrawn: only the doctor says yes again.
  await owner.query(
    `INSERT INTO staff_consents (id, staff_member_id, type, text_version, given_at, picture_id)
     VALUES ($1, $2, 'PHOTO', $3, $4, $5) ON CONFLICT DO NOTHING`,
    [doctor.consentId, doctor.staffMemberId, DOCTOR_PHOTO_CONSENT_VERSION, STORED_AT, id],
  );
}

/**
 * The pictures of one practice, and how many it added: none when the practice has a picture already,
 * so a second run changes nothing and nobody's own pictures get company.
 */
export async function fillPictures(
  owner: Client,
  practiceId: string,
  pictures: readonly SeedPicture[],
  storage: ObjectStorage,
): Promise<number> {
  const existing = await owner.query('SELECT 1 FROM pictures LIMIT 1');
  if (existing.rowCount !== 0) return 0;
  const encoder = new PictureEncoder();
  const stored: (readonly [SeedPicture, EncodedPicture])[] = [];
  for (const picture of pictures) {
    stored.push([picture, await storeFiles(practiceId, picture, storage, encoder)]);
  }
  await owner.query('BEGIN');
  try {
    for (const [picture, encoded] of stored) await insertPicture(owner, picture, encoded);
    await owner.query('COMMIT');
  } catch (error) {
    await owner.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
  return stored.length;
}
