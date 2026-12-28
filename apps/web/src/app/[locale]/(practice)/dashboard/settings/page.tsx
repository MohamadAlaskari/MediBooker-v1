import type { ReactNode } from 'react';
import { GeneralSettings } from '@/features/dashboard/settings/general-settings';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.settings.title');

/** Screen W17: the practice, its booking rules, languages and formats, behind the layout's gate. */
export default function Page(): ReactNode {
  return <GeneralSettings />;
}
