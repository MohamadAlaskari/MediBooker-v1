import type { ReactNode } from 'react';
import { PublicProfilePage } from '@/features/dashboard/public-profile-page';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.publicProfile.title');

/**
 * One's own public profile (M03 part 2b, BR-24): the doctor decides whether the practice's page
 * lists it, behind the layout's gate.
 */
export default function Page(): ReactNode {
  return <PublicProfilePage />;
}
