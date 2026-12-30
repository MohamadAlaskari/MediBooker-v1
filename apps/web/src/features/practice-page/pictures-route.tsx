import 'server-only';
import type { Locale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PRODUCT } from '@/components/practice-mark';
import { loadPublicPractice, practicePath, publicSiteUrl } from '@/lib/api.server';
import { PicturesPage } from './pictures-page';
import { publicMetadata, PublicPage } from './practice-route';
import { PracticeUnavailable } from './practice-unavailable';
import { picturesJsonLd } from './practice-view';

interface PicturesRouteProps {
  readonly locale: Locale;
  readonly slug: string;
}

/** The rest of the address, behind the practice's own. */
const BEHIND = '/pictures';

/** A practice without pictures has no such page. */
async function load({ locale, slug }: PicturesRouteProps) {
  const result = await loadPublicPractice(slug, locale);
  return result.kind === 'found' && result.practice.pictures.length === 0
    ? ({ kind: 'missing' } as const)
    : result;
}

export async function picturesMetadata(props: PicturesRouteProps): Promise<Metadata> {
  const result = await load(props);
  if (result.kind === 'unavailable') return { robots: { index: false } };
  if (result.kind !== 'found') notFound();
  const { locale } = props;
  const { practice } = result;
  const t = await getTranslations({ locale });
  const brand = practice.name ?? PRODUCT;
  return publicMetadata(practice, locale, {
    title: t('app.pageTitle', { page: t('practicePage.pictures.title'), brand }),
    description: t('practicePage.pictures.metaDescription', { name: brand }),
    behind: BEHIND,
  });
}

/** The page of all pictures, behind the page of the practice. */
export async function PicturesRoute(props: PicturesRouteProps): Promise<ReactNode> {
  const result = await load(props);
  if (result.kind === 'missing') notFound();
  if (result.kind === 'unavailable') return <PracticeUnavailable requestId={result.requestId} />;
  const { locale, slug } = props;
  const { practice } = result;
  const home = practicePath(locale, practice.slug);
  const path = `${home}${BEHIND}`;
  if (practice.slug !== slug) permanentRedirect(path);
  const t = await getTranslations({ locale, namespace: 'practicePage.pictures' });
  const site = publicSiteUrl();
  return (
    <PublicPage
      practice={practice}
      jsonLd={picturesJsonLd(practice, t('title'), {
        pictures: new URL(path, site).href,
        practice: new URL(home, site).href,
      })}
    >
      <PicturesPage
        practice={practice}
        locale={locale}
        home={home}
        files={{ of: 'page', slug: practice.slug }}
      />
    </PublicPage>
  );
}
