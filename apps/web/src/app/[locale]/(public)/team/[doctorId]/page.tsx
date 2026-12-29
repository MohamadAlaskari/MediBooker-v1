import { isLocale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { DoctorRoute, doctorMetadata } from '@/features/practice-page/doctor-route';
import { installationPractice } from '@/lib/api.server';

interface TeamRouteProps {
  readonly params: Promise<{ readonly locale: string; readonly doctorId: string }>;
}

export async function generateMetadata({ params }: TeamRouteProps): Promise<Metadata> {
  const { locale, doctorId } = await params;
  const slug = installationPractice();
  if (slug === undefined || !isLocale(locale)) return {};
  return doctorMetadata({ locale, slug, doctorId });
}

/** A doctor of the installation's practice, whose page is at the root of the domain (ADR 0016). */
export default async function TeamRoute({ params }: TeamRouteProps): Promise<ReactNode> {
  const { locale, doctorId } = await params;
  const slug = installationPractice();
  if (slug === undefined || !isLocale(locale)) notFound();
  return <DoctorRoute locale={locale} slug={slug} doctorId={doctorId} />;
}
