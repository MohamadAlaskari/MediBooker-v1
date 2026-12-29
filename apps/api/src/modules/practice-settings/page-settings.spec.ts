import { describe, expect, it, vi } from 'vitest';
import {
  ACTOR,
  cls,
  PAGE_ROW,
  settingsWorld,
  writtenBy,
} from '../../../test/support/practice-settings-world.js';
import type { PublicPracticeService } from '../public-practice/public-practice.service.js';
import { PageSettings } from './page-settings.js';

const WITHOUT_LINKS = { ...PAGE_ROW, privacyPolicyUrl: null };

function setUp(options: Parameters<typeof settingsWorld>[0] = {}) {
  const world = settingsWorld(options);
  const view = vi.fn().mockResolvedValue({ locale: 'en' });
  const settings = new PageSettings(world.txHost, cls, world.asListing, world.asAudit, {
    view,
  } as unknown as PublicPracticeService);
  const change = (input: Parameters<PageSettings['change']>[1]) =>
    world.inPractice(() => settings.change(ACTOR, input, '192.0.2.1'));
  const setPublished = (published: boolean) =>
    world.inPractice(() => settings.setPublished(ACTOR, published, '192.0.2.1'));
  return { ...world, settings, change, setPublished, view };
}

describe('PageSettings.read (W20)', () => {
  it('answers the page, whether it is public, and the legal pages its market asks for', async () => {
    const { settings, inPractice } = setUp({ market: 'DE', published: true });
    expect(await inPractice(() => settings.read())).toEqual({
      ...PAGE_ROW,
      published: true,
      requiredLinks: ['privacyPolicyUrl', 'legalNoticeUrl'],
      locales: ['ar', 'en'],
      defaultLocale: 'ar',
    });
  });
});

describe('PageSettings.preview (M01 part 2)', () => {
  it('answers the public view under the name and address of the registry', async () => {
    const { settings, inPractice, view, listing } = setUp();
    expect(await inPractice(() => settings.preview('en'))).toEqual({ locale: 'en' });
    expect(listing.read).toHaveBeenCalledWith('practice-a');
    expect(view).toHaveBeenCalledWith(
      { name: { ar: 'عيادة النور', en: 'Al Noor' }, published: false, slug: 'al-noor' },
      'en',
    );
  });
});

describe('PageSettings.change', () => {
  it('writes what is given and keeps the links it does not name', async () => {
    const { change, db, audit, order } = setUp();
    await change({
      tagline: { ar: ' رعاية ', en: '' },
      about: { ar: ' سطر\nآخر ', de: 'Über uns', en: ' ' },
      highlights: [{ icon: 'clock', title: { ar: 'وقت' }, text: { ar: 'لأسئلتكم' } }],
      visitNotes: [],
      showServices: false,
      showTeam: false,
      showOpeningHours: false,
      showDirections: false,
    });
    expect(order).toEqual(['begin', 'lock practice_pages', 'audit', 'commit']);
    expect(writtenBy(db.practicePage.update)).toEqual({
      tagline: { ar: 'رعاية' },
      about: { ar: 'سطر\nآخر', de: 'Über uns' },
      highlights: [{ icon: 'clock', title: { ar: 'وقت' }, text: { ar: 'لأسئلتكم' } }],
      visitNotes: [],
      showServices: false,
      showTeam: false,
      showOpeningHours: false,
      showDirections: false,
      privacyPolicyUrl: 'https://al-noor.example/privacy',
      legalNoticeUrl: null,
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'practice_page.update', subjectId: 'practice-a' }),
    );
  });

  it('refuses a link that is not https before it takes the lock, and names every field', async () => {
    const { change, order } = setUp();
    await expect(
      change({
        privacyPolicyUrl: 'javascript:alert(1)',
        legalNoticeUrl: 'http://al-noor.example/legal',
        directions: { fr: 'Parking' },
      }),
    ).rejects.toMatchObject({
      fieldErrors: [
        { field: 'directions.fr', code: 'UNKNOWN_FIELD' },
        { field: 'privacyPolicyUrl', code: 'INVALID_FORMAT' },
        { field: 'legalNoticeUrl', code: 'INVALID_FORMAT' },
      ],
    });
    expect(order).toEqual([]);
  });

  it('names the item of a list whose title is missing in the default language', async () => {
    const { change, order } = setUp();
    await expect(
      change({
        tagline: { ar: 'two\nlines' },
        highlights: [
          { icon: 'users', title: { ar: 'للعائلة' } },
          { icon: 'clock', title: { en: 'Time for your questions' } },
        ],
        visitNotes: [{ icon: 'bus', title: { ar: 'x'.repeat(61) } }],
      }),
    ).rejects.toMatchObject({
      fieldErrors: [
        { field: 'tagline.ar', code: 'INVALID_FORMAT' },
        { field: 'highlights[1].title.ar', code: 'REQUIRED' },
        { field: 'visitNotes[0].title.ar', code: 'TOO_LONG' },
      ],
    });
    expect(order).toEqual([]);
  });

  it('keeps the legal pages a public page needs, and lets a hidden one drop them', async () => {
    const open = setUp({ published: true });
    await expect(open.change({ privacyPolicyUrl: null })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [{ field: 'privacyPolicyUrl', code: 'REQUIRED' }],
    });
    expect(open.db.practicePage.update).not.toHaveBeenCalled();
    const hidden = setUp();
    await hidden.change({ privacyPolicyUrl: '' });
    expect(writtenBy(hidden.db.practicePage.update)).toMatchObject({ privacyPolicyUrl: null });
  });

  it('lets a page that is public without them change everything else', async () => {
    const { change, db } = setUp({ published: true, page: WITHOUT_LINKS });
    await change({ showTeam: false, legalNoticeUrl: 'https://al-noor.example/legal' });
    expect(writtenBy(db.practicePage.update)).toMatchObject({
      showTeam: false,
      privacyPolicyUrl: null,
      legalNoticeUrl: 'https://al-noor.example/legal',
    });
  });
});

describe('PageSettings.setPublished', () => {
  it('publishes under the lock of the page, as its last statement after the row in the practice log', async () => {
    const { setPublished, listing, audit, order } = setUp();
    await setPublished(true);
    expect(order).toEqual(['begin', 'lock practice_pages', 'audit', 'publication', 'commit']);
    expect(listing.setPublished).toHaveBeenCalledWith(ACTOR.userId, 'practice-a', true);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'practice_page.publish', subjectId: 'practice-a' }),
    );
  });

  it('names the legal pages it misses, and publishes nothing', async () => {
    const { setPublished, listing } = setUp({ market: 'DE', page: WITHOUT_LINKS });
    await expect(setPublished(true)).rejects.toMatchObject({
      code: 'PRACTICE_PAGE_INCOMPLETE',
      params: { missingLinks: ['privacyPolicyUrl', 'legalNoticeUrl'] },
    });
    expect(listing.setPublished).not.toHaveBeenCalled();
  });

  it('takes a page offline whatever it misses', async () => {
    const { setPublished, audit } = setUp({ published: true, page: WITHOUT_LINKS });
    await setPublished(false);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'practice_page.unpublish' }),
    );
  });

  it('writes nothing when nothing changes', async () => {
    const { setPublished, audit, listing } = setUp({ published: true });
    await setPublished(true);
    expect(audit.record).not.toHaveBeenCalled();
    expect(listing.setPublished).not.toHaveBeenCalled();
  });

  it('publishes nothing without its audit row, and keeps none when the registry refuses', async () => {
    const unwritten = setUp();
    unwritten.audit.record.mockRejectedValueOnce(new Error('no audit row'));
    await expect(unwritten.setPublished(true)).rejects.toThrow('no audit row');
    expect(unwritten.listing.setPublished).not.toHaveBeenCalled();
    const refused = setUp();
    refused.listing.setPublished.mockRejectedValueOnce(new Error('the registry is away'));
    await expect(refused.setPublished(true)).rejects.toThrow('is away');
    expect(refused.order).not.toContain('commit');
  });
});
