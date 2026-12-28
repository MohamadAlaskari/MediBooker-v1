import type { ReactNode } from 'react';
import { AppointmentsPage } from '@/features/portal/appointments-page';
import { isPracticePublic } from '@/lib/api.server';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('portal.list.title');

interface PageProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export default async function Page({ params }: PageProps): Promise<ReactNode> {
  const { locale } = await params;
  return <AppointmentsPage takesBookings={await isPracticePublic(locale)} />;
}
