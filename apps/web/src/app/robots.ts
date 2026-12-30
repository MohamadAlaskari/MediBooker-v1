import type { MetadataRoute } from 'next';
import { publicSiteUrl } from '@/lib/api.server';

/** At run time: one image serves every environment (RT-30). */
export const dynamic = 'force-dynamic';

/**
 * The public pages may be found, the API on the same address not (P03), except for the pictures of
 * those pages. The photo of a person is among them: its answer says that nobody may keep it, which a
 * search engine reads only where it may ask (BR-24).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/v1/public/practices/*/pictures/'],
      disallow: '/api/',
    },
    sitemap: new URL('/sitemap.xml', publicSiteUrl()).href,
  };
}
