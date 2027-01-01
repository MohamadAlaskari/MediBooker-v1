import type { ReactNode } from 'react';
import { StaffInvitation } from '@/features/auth/staff-invitation';
import { pageTitle } from '@/lib/page-title';

// To the team or to a support access: only the page itself can read which.
export const generateMetadata = pageTitle('auth.staffInvitation.pageTitle');

export default function Page(): ReactNode {
  return <StaffInvitation />;
}
