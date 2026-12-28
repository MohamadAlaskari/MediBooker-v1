import type { ReactNode } from 'react';
import { HoursSettings } from '@/features/dashboard/settings/hours-settings';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.settings.tabHours');

/** Screen W22: the opening hours and the special days, for the whole team (D17). */
export default function Page(): ReactNode {
  return <HoursSettings />;
}
