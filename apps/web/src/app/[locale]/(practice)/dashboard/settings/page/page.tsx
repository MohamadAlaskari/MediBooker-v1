import type { ReactNode } from 'react';
import { PageSettings } from '@/features/dashboard/settings/page-settings';
import { publicSiteUrl } from '@/lib/api.server';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.settings.tabPage');

/** Screen W20: the public practice page, at the root of the installation's domain (ADR 0016). */
export default function Page(): ReactNode {
  return <PageSettings address={publicSiteUrl()} />;
}
