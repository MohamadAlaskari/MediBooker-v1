import 'server-only';
import type { Locale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PRODUCT } from '@/components/practice-mark';
import {
  loadPublicDoctor,
  loadPublicPractice,
  practicePath,
  publicSiteUrl,
} from '@/lib/api.server';
import { DoctorPage } from './doctor-page';
import { publicMetadata, PublicPage } from './practice-route';
import { PracticeUnavailable } from './practice-unavailable';
import { descriptionOf, doctorJsonLd, fullNameOf } from './practice-view';

interface DoctorRouteProps {
  readonly locale: Locale;
  readonly slug: string;
  readonly doctorId: string;
}

/** The rest of the address of a doctor's page, behind the practice's own. */
function behindOf(doctorId: string): string {
  return `/team/${doctorId}`;
}

/** The practice and the doctor of a page, asked at the same time; both, or why there is no page. */
async function load({ locale, slug, doctorId }: DoctorRouteProps) {
  const [practice, doctor] = await Promise.all([
    loadPublicPractice(slug, locale),
    loadPublicDoctor(slug, doctorId, locale),
  ]);
  if (practice.kind !== 'found') return practice;
  if (doctor.kind !== 'found') return doctor;
  return { kind: 'found', practice: practice.practice, doctor: doctor.doctor } as const;
}

export async function doctorMetadata(props: DoctorRouteProps): Promise<Metadata> {
  const result = await load(props);
  if (result.kind === 'unavailable') return { robots: { index: false } };
  if (result.kind !== 'found') notFound();
  const { locale } = props;
  const { practice, doctor } = result;
  const t = await getTranslations({ locale });
  const name = fullNameOf(doctor);
  const brand = practice.name ?? PRODUCT;
  return publicMetadata(practice, locale, {
    title: t('app.pageTitle', { page: name, brand }),
    description:
      descriptionOf({ tagline: null, about: doctor.about }) ??
      t('practicePage.doctor.metaDescription', { name, practice: brand }),
    behind: behindOf(doctor.id),
  });
}

/** The page about a doctor, behind the page of the practice: there only while the doctor agrees. */
export async function DoctorRoute(props: DoctorRouteProps): Promise<ReactNode> {
  const result = await load(props);
  if (result.kind === 'missing') notFound();
  if (result.kind === 'unavailable') return <PracticeUnavailable requestId={result.requestId} />;
  const { locale, slug } = props;
  const { practice, doctor } = result;
  const home = practicePath(locale, practice.slug);
  const path = `${home}${behindOf(doctor.id)}`;
  if (practice.slug !== slug) permanentRedirect(path);
  const site = publicSiteUrl();
  return (
    <PublicPage
      practice={practice}
      jsonLd={doctorJsonLd(doctor, practice, {
        doctor: new URL(path, site).href,
        practice: new URL(home, site).href,
      })}
    >
      <DoctorPage
        practice={practice}
        doctor={doctor}
        locale={locale}
        home={home}
        files={{ of: 'page', slug: practice.slug }}
      />
    </PublicPage>
  );
}
