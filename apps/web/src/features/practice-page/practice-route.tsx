import 'server-only';
import type { PublicPracticeDto } from '@medibooker/api-client';
import { LOCALES, type Locale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { loadPublicPractice, practicePath, publicSiteUrl } from '@/lib/api.server';
import { brandStyle } from '@/lib/brand-style';
import { pictureSource } from '@/lib/picture-files';
import { PracticePage } from './practice-page';
import { descriptionOf, practiceJsonLd, takesBookings } from './practice-view';
import { PracticeUnavailable } from './practice-unavailable';

/** What search engines and a shared link show of a page a practice makes public. */
export function publicMetadata(
  practice: Pick<PublicPracticeDto, 'name' | 'pictures' | 'slug' | 'supportedLocales'>,
  locale: Locale,
  {
    title,
    description,
    behind = '',
  }: {
    readonly title: string;
    readonly description: string;
    /** The rest of the address of a page behind the practice's own. */
    readonly behind?: string;
  },
): Metadata {
  const pathIn = (code: string): string => `${practicePath(code, practice.slug)}${behind}`;
  // Always one of the practice, never the photo of a person: a shared link keeps it (BR-24).
  const [picture] = practice.pictures;
  const languages = LOCALES.filter((code) => practice.supportedLocales.includes(code));
  return {
    metadataBase: new URL(publicSiteUrl()),
    // It names the practice already: the layout's template would name it twice.
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      url: pathIn(locale),
      ...(practice.name === null ? {} : { siteName: practice.name }),
      ...(picture === undefined
        ? {}
        : {
            images: {
              url: pictureSource({ of: 'page', slug: practice.slug }, picture).src,
              width: picture.width,
              height: picture.height,
              alt: picture.alt,
            },
          }),
    },
    // It names people who agreed (BR-24): search engines keep no copy that outlives a withdrawal.
    robots: { index: true, follow: true, noarchive: true },
    alternates: {
      canonical: pathIn(locale),
      languages: Object.fromEntries(languages.map((code) => [code, pathIn(code)])),
    },
  };
}

/**
 * The metadata of a practice's page, wherever it is served: at its own path, or at the root of the
 * installation's domain (ADR 0016). Its canonical address is always the one `practicePath` gives.
 */
export async function practiceMetadata(locale: Locale, slug: string): Promise<Metadata> {
  const result = await loadPublicPractice(slug, locale);
  // A short outage or a throttled crawler: the page answers 200, but it is nothing to keep.
  if (result.kind === 'unavailable') return { robots: { index: false } };
  // Here too, or a page that is not there would keep the title of the layout.
  if (result.kind !== 'found') notFound();
  const { practice } = result;
  const t = await getTranslations({ locale, namespace: 'practicePage' });
  const name = practice.name ?? '';
  const books = takesBookings(practice);
  return publicMetadata(practice, locale, {
    title: books ? t('metaTitle', { name }) : name,
    description: descriptionOf(practice) ?? (books ? t('metaDescription', { name }) : name),
  });
}

/** A public page in the practice's colours, with its structured data for search engines. */
export async function PublicPage({
  practice,
  jsonLd,
  children,
}: {
  readonly practice: Pick<PublicPracticeDto, 'theme'>;
  /** Escaped by `practice-view`: no text a practice wrote can end the script. */
  readonly jsonLd: string;
  readonly children: ReactNode;
}): Promise<ReactNode> {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <>
      {/* The browser hides a nonce from the DOM, so hydration cannot compare it. */}
      <style nonce={nonce} suppressHydrationWarning>
        {brandStyle(practice.theme)}
      </style>
      <script
        type="application/ld+json"
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      {children}
    </>
  );
}

/** Fetches and decides; the content is in synchronous components (03 §8). */
export async function PracticeRoute({
  locale,
  slug,
}: {
  readonly locale: Locale;
  readonly slug: string;
}): Promise<ReactNode> {
  const result = await loadPublicPractice(slug, locale);
  if (result.kind === 'missing') notFound();
  if (result.kind === 'unavailable') return <PracticeUnavailable requestId={result.requestId} />;
  const { practice } = result;
  const path = practicePath(locale, practice.slug);
  // A retired slug: to where the practice is now, for good.
  if (practice.slug !== slug) permanentRedirect(path);
  return (
    <PublicPage
      practice={practice}
      jsonLd={practiceJsonLd(practice, new URL(path, publicSiteUrl()).href)}
    >
      <PracticePage
        practice={practice}
        locale={locale}
        base={path}
        files={{ of: 'page', slug: practice.slug }}
      />
    </PublicPage>
  );
}
