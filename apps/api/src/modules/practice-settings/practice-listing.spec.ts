import { describe, expect, it, vi } from 'vitest';
import type { PlatformPrismaService } from '../../common/database/platform-prisma.service.js';
import type { PlatformTransactionHost } from '../../common/database/platform-transactional.js';
import type { PlatformAudit } from '../../common/security/platform-audit.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import { PracticeListingSettings } from './practice-listing.js';

const NOW = Temporal.Instant.from('2026-11-15T07:00:00Z');

function setUp({
  count = 1,
  publishedAt = null,
  name = {},
}: { count?: number; publishedAt?: Date | null; name?: object } = {}) {
  const updateMany = vi.fn().mockResolvedValue({ count });
  const platform = {
    practice: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ name, publishedAt, slugs: [{ slug: 'al-noor' }] }),
    },
  } as unknown as PlatformPrismaService;
  const platformTx = {
    tx: { practice: { updateMany } },
    withTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
  } as unknown as PlatformTransactionHost;
  const record = vi.fn().mockResolvedValue(undefined);
  const listing = new PracticeListingSettings(
    platform,
    platformTx,
    { record } as unknown as PlatformAudit,
    new FixedClock(NOW),
  );
  return { listing, updateMany, record };
}

const audited = (action: string) => [
  [{ actor: 'user:user-1', action, outcome: 'SUCCEEDED', practiceId: 'practice-a' }],
];

describe('PracticeListingSettings (M01)', () => {
  it('reads the name, only its texts, whether the page is public, and its address', async () => {
    const { listing } = setUp({ name: { en: 'Al Noor', ar: 7 }, publishedAt: new Date(0) });
    expect(await listing.read('practice-a')).toEqual({
      name: { en: 'Al Noor' },
      published: true,
      slug: 'al-noor',
    });
    expect((await setUp().listing.read('practice-a')).published).toBe(false);
  });

  it('renames the practice, with a row in the platform log that names it', async () => {
    const { listing, updateMany, record } = setUp();
    await listing.rename('user-1', 'practice-a', { en: 'Noor' });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'practice-a' },
      data: { name: { en: 'Noor' } },
    });
    expect(record.mock.calls).toEqual(audited('practice.rename'));
  });

  it('publishes an unpublished practice now, and takes a public one offline', async () => {
    const publish = setUp();
    expect(await publish.listing.setPublished('user-1', 'practice-a', true)).toBe(true);
    expect(publish.updateMany).toHaveBeenCalledWith({
      where: { id: 'practice-a', publishedAt: null },
      data: { publishedAt: new Date('2026-11-15T07:00:00Z') },
    });
    expect(publish.record.mock.calls).toEqual(audited('practice.publish'));
    const unpublish = setUp();
    expect(await unpublish.listing.setPublished('user-1', 'practice-a', false)).toBe(true);
    expect(unpublish.updateMany).toHaveBeenCalledWith({
      where: { id: 'practice-a', publishedAt: { not: null } },
      data: { publishedAt: null },
    });
    expect(unpublish.record.mock.calls).toEqual(audited('practice.unpublish'));
  });

  it('changes and records nothing when it is so already', async () => {
    const { listing, record } = setUp({ count: 0 });
    expect(await listing.setPublished('user-1', 'practice-a', true)).toBe(false);
    expect(record).not.toHaveBeenCalled();
  });
});
