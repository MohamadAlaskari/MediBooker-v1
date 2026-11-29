import type { ReactNode } from 'react';
import { StaffInvitation } from '@/features/auth/staff-invitation';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('auth.staffInvitation.title');

export default function Page(): ReactNode {
  return <StaffInvitation />;
}
