import type { ReactNode } from 'react';
import { PagePreview } from '@/features/dashboard/settings/page-preview';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.pagePreview.title');

/** The practice's page as visitors will see it, from what is saved (W20). */
export default function Page(): ReactNode {
  return <PagePreview />;
}
