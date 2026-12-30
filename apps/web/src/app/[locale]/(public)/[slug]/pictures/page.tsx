import { isLocale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { PicturesRoute, picturesMetadata } from '@/features/practice-page/pictures-route';
import { installationPractice } from '@/lib/api.server';

interface PracticePicturesPageProps {
  readonly params: Promise<{ readonly locale: string; readonly slug: string }>;
}

export async function generateMetadata({ params }: PracticePicturesPageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  return picturesMetadata({ locale, slug });
}

/** The pictures of a practice at its own path; those of the installation's own are at the root. */
export default async function PracticePicturesRoute({
  params,
}: PracticePicturesPageProps): Promise<ReactNode> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  if (slug === installationPractice()) permanentRedirect(`/${locale}/pictures`);
  return <PicturesRoute locale={locale} slug={slug} />;
}
