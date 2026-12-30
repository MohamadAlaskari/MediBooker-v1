import { DEFAULT_LOCALE } from '@medibooker/i18n';
import type { MetadataRoute } from 'next';
import { sitemapEntries } from '@/features/practice-page/practice-sitemap';
import { loadInstallation, practicePath, publicSiteUrl } from '@/lib/api.server';
import { offeredLocalesOf } from '@/lib/offered-locales';

/** At run time: one image serves every installation, each with its own practice (RT-30). */
export const dynamic = 'force-dynamic';

/**
 * The practice of the installation, at the root of its site (ADR 0016), in the languages it offers
 * and while its page is public (M01). An installation without one, as in development, has no page of
 * its own to name. An outage is an error and no empty list, so that a search engine comes back.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const practice = await loadInstallation(DEFAULT_LOCALE);
  if (practice?.published !== true) return [];
  const { locales } = offeredLocalesOf(practice) ?? { locales: [] };
  return sitemapEntries(publicSiteUrl(), [practice.slug], locales, practicePath);
}
