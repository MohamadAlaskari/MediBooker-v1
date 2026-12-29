/**
 * The icons practice management chooses from for a service, a highlight and a note for a visit (M01
 * part 2). The names are those of Lucide, the icons of the design system, and every client draws
 * them itself: a practice picks one, it never uploads a drawing.
 */
export const PAGE_ICONS = [
  'stethoscope',
  'heart-pulse',
  'syringe',
  'droplet',
  'test-tube',
  'pill',
  'activity',
  'audio-waveform',
  'bone',
  'brain',
  'eye',
  'ear',
  'baby',
  'flower-2',
  'bandage',
  'apple',
  'clipboard-list',
  'file-text',
  'shield-check',
  'heart-handshake',
  'users',
  'clock',
  'calendar-check',
  'globe',
  'credit-card',
  'bus',
  'car',
  'accessibility',
  'phone',
  'info',
] as const;
export type PageIconName = (typeof PAGE_ICONS)[number];

/** What a service starts with, as the column's default does. */
export const DEFAULT_SERVICE_ICON: PageIconName = 'stethoscope';

/** The icon as stored: one the product no longer has shows the other one, never nothing. */
export function pageIconOf(stored: unknown, otherwise: PageIconName): PageIconName {
  return PAGE_ICONS.find((icon) => icon === stored) ?? otherwise;
}
