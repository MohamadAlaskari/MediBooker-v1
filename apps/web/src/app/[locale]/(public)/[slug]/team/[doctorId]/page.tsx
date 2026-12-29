import { isLocale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { DoctorRoute, doctorMetadata } from '@/features/practice-page/doctor-route';
import { installationPractice } from '@/lib/api.server';

interface PracticeTeamRouteProps {
  readonly params: Promise<{
    readonly locale: string;
    readonly slug: string;
    readonly doctorId: string;
  }>;
}

export async function generateMetadata({ params }: PracticeTeamRouteProps): Promise<Metadata> {
  const { locale, slug, doctorId } = await params;
  if (!isLocale(locale)) return {};
  return doctorMetadata({ locale, slug, doctorId });
}

/** A doctor of a practice at its own path; those of the installation's own are at the root. */
export default async function PracticeTeamRoute({
  params,
}: PracticeTeamRouteProps): Promise<ReactNode> {
  const { locale, slug, doctorId } = await params;
  if (!isLocale(locale)) notFound();
  if (slug === installationPractice()) permanentRedirect(`/${locale}/team/${doctorId}`);
  return <DoctorRoute locale={locale} slug={slug} doctorId={doctorId} />;
}
