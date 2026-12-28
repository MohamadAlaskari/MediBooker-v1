import type { ReactNode } from 'react';
import { bookHref } from '@/features/portal/free-times/free-times-view';
import { HomePage } from '@/features/portal/home-page';
import { installationPractice, isPracticePublic, practicePath } from '@/lib/api.server';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('portal.home.title');

interface PageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

/** PW2, where a sign-in without a way back lands (B06). */
export default async function Page({ params }: PageProps): Promise<ReactNode> {
  const { locale } = await params;
  const slug = installationPractice();
  // Where there are several practices, the list leads to each.
  if (slug === undefined) return <HomePage bookHref={`/${locale}/appointments`} />;
  if (!(await isPracticePublic(locale))) return <HomePage />;
  return (
    <HomePage
      slug={slug}
      practiceHref={practicePath(locale, slug)}
      bookHref={bookHref(locale, slug)}
    />
  );
}
