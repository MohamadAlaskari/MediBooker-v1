/**
 * The example pictures of the tests, which the demo data has as well: drawings of rooms that do not
 * exist, a logo, and two portraits of people who were made up.
 */
import { fileURLToPath } from 'node:url';
import type { PictureDto, PublicPictureDto } from '@medibooker/api-client';

const FOLDER = new URL('../../../api/prisma/seed-pictures/', import.meta.url);

/** The file of an example, for a test to choose and for the stub to send. */
export function exampleFile(name: string): string {
  return fileURLToPath(new URL(`${name}.webp`, FOLDER));
}

/** The shapes of what the API keeps: a picture of the page, and the square of a doctor or a logo. */
export const PAGE_PICTURE = { width: 1600, height: 1200, widths: [480, 960, 1600] };
export const DOCTOR_PICTURE = { width: 512, height: 512, widths: [96, 256, 512] };
export const LOGO_PICTURE = { width: 512, height: 512, widths: [512] };

function idOf(number: number): string {
  return `50000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
}

export const LOGO: PictureDto = { id: idOf(1), ...LOGO_PICTURE };
export const PORTRAIT: PictureDto = { id: idOf(2), ...DOCTOR_PICTURE };

/** The rooms of `al-waha`, in the order of its page. */
const ROOMS = [
  { id: idOf(11), file: 'reception', ar: 'مكتب الاستقبال', en: 'The reception' },
  { id: idOf(12), file: 'waiting-room', ar: 'غرفة الانتظار', en: 'The waiting room' },
  { id: idOf(13), file: 'consulting-room', ar: 'غرفة الفحص', en: 'A consulting room' },
  { id: idOf(14), file: 'entrance', ar: 'المدخل بلا درجات', en: 'The step-free entrance' },
  { id: idOf(15), file: 'childrens-corner', ar: 'ركن الأطفال', en: 'The children’s corner' },
  { id: idOf(16), file: 'ultrasound', ar: 'جهاز الموجات فوق الصوتية', en: 'The ultrasound' },
] as const;

export function roomsIn(language: string): PublicPictureDto[] {
  return ROOMS.map(({ id, ar, en }) => ({
    id,
    ...PAGE_PICTURE,
    alt: language === 'ar' ? ar : en,
  }));
}

/** Which example stands behind the id of a picture that was there from the start. */
export const EXAMPLES: readonly (readonly [id: string, name: string])[] = [
  [LOGO.id, 'logo'],
  [PORTRAIT.id, 'doctor-1'],
  ...ROOMS.map(({ id, file }) => [id, file] as const),
];
