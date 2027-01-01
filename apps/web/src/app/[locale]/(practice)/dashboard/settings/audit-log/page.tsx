import type { ReactNode } from 'react';
import { AuditLogPage } from '@/features/dashboard/settings/audit-log-page';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('dashboard.auditLog.title');

/** Screen W18: who did what in the practice, for practice management (D18). */
export default function Page(): ReactNode {
  return <AuditLogPage />;
}
