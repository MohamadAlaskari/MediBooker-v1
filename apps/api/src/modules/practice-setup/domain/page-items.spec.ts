import { describe, expect, it } from 'vitest';
import { DEFAULT_SERVICE_ICON, PAGE_ICONS, pageIconOf } from './page-icons.js';
import { ITEM_TEXT_MAX, ITEM_TITLE_MAX, pageItemsOf, storedPageItems } from './page-items.js';

describe('pageItemsOf (M01, W20)', () => {
  it('keeps the items in their order, with trimmed texts of every language of the product', () => {
    const items = pageItemsOf(
      'highlights',
      [
        { icon: 'users', title: { ar: ' للعائلة ', de: 'Für die Familie' }, text: { ar: ' ' } },
        { icon: 'clock', title: { ar: 'وقت لأسئلتكم' } },
      ],
      'ar',
    );
    expect(items).toEqual({
      problems: [],
      value: [
        { icon: 'users', title: { ar: 'للعائلة', de: 'Für die Familie' }, text: {} },
        { icon: 'clock', title: { ar: 'وقت لأسئلتكم' }, text: {} },
      ],
    });
  });

  it('needs a title in the default language only, and names the item and the text it refuses', () => {
    const { problems } = pageItemsOf(
      'visitNotes',
      [
        { icon: 'bus', title: { de: 'Bus 12', en: 'Bus 12' } },
        {
          icon: 'car',
          title: { en: 'Parking', de: 'x'.repeat(ITEM_TITLE_MAX + 1), fr: 'Parking' },
          text: { de: 'x'.repeat(ITEM_TEXT_MAX + 1), en: 'two\nlines', ar: 7 },
        },
      ],
      'de',
    );
    expect(problems).toEqual([
      { field: 'visitNotes[1].title.de', code: 'TOO_LONG' },
      { field: 'visitNotes[1].title.fr', code: 'UNKNOWN_FIELD' },
      { field: 'visitNotes[1].text.de', code: 'TOO_LONG' },
      { field: 'visitNotes[1].text.en', code: 'INVALID_FORMAT' },
      { field: 'visitNotes[1].text.ar', code: 'INVALID_TYPE' },
    ]);
    expect(
      pageItemsOf('highlights', [{ icon: 'info', title: { en: 'Only English' } }], 'ar').problems,
    ).toEqual([{ field: 'highlights[0].title.ar', code: 'REQUIRED' }]);
  });

  it('takes a text and a title of exactly the longest length', () => {
    const { problems } = pageItemsOf(
      'highlights',
      [
        {
          icon: 'info',
          title: { en: 'x'.repeat(ITEM_TITLE_MAX) },
          text: { en: 'x'.repeat(ITEM_TEXT_MAX) },
        },
      ],
      'en',
    );
    expect(problems).toEqual([]);
  });
});

describe('storedPageItems', () => {
  it('reads only items, with only their texts, and an icon the product still has', () => {
    expect(
      storedPageItems([
        { icon: 'baby', title: { en: 'Children', ar: 3 }, text: null, note: 'inside' },
        { icon: 'skull', title: { en: 'Old icon' }, text: { en: 'A text' } },
        'text',
        null,
        [],
      ]),
    ).toEqual([
      { icon: 'baby', title: { en: 'Children' }, text: {} },
      { icon: 'info', title: { en: 'Old icon' }, text: { en: 'A text' } },
    ]);
    expect(storedPageItems({ icon: 'baby' })).toEqual([]);
    expect(storedPageItems(null)).toEqual([]);
  });
});

describe('PAGE_ICONS', () => {
  it('names each icon once, in the form the column of a service takes', () => {
    expect(new Set(PAGE_ICONS).size).toBe(PAGE_ICONS.length);
    // services_icon_check of the migration 20261228220000.
    expect(PAGE_ICONS.filter((icon) => !/^[a-z][a-z0-9-]{0,39}$/u.test(icon))).toEqual([]);
    expect(pageIconOf('bone', DEFAULT_SERVICE_ICON)).toBe('bone');
    expect(pageIconOf('BONE', DEFAULT_SERVICE_ICON)).toBe('stethoscope');
  });
});
