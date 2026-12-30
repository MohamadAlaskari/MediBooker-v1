import { isLocale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { PicturesRoute, picturesMetadata } from '@/features/practice-page/pictures-route';
import { installationPractice } from '@/lib/api.server';

interface PicturesPageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export async function generateMetadata({ params }: PicturesPageProps): Promise<Metadata> {
  const { locale } = await params;
  const slug = installationPractice();
  if (slug === undefined || !isLocale(locale)) return {};
  return picturesMetadata({ locale, slug });
}

/** The pictures of the installation's practice, whose page is at the root of the domain (ADR 0016). */
export default async function InstallationPicturesRoute({
  params,
}: PicturesPageProps): Promise<ReactNode> {
  const { locale } = await params;
  const slug = installationPractice();
  if (slug === undefined || !isLocale(locale)) notFound();
  return <PicturesRoute locale={locale} slug={slug} />;
}
