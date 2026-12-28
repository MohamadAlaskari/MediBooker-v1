import type { ReactNode } from 'react';
import { AppearanceSettings } from '@/features/dashboard/settings/appearance-settings';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.settings.tabAppearance');

/** Screen W19: the practice's colour and letters (BR-23). */
export default function Page(): ReactNode {
  return <AppearanceSettings />;
}
