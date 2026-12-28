'use client';

import { useGetMe } from '@medibooker/api-client';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { emailInitialsOf } from '@/lib/initials';
import { SignOutButton } from './sign-out-button';

/**
 * Who is signed in, and the way out beside it (Figma Sidebar, User). An account has an address and
 * no name of its own, so the address stands for the person, cut short where it is too long.
 */
export function SignedInPerson({
  roles = [],
}: {
  /** What this person is here, one line each. */
  readonly roles?: readonly string[];
}): ReactNode {
  const locale = useLocale();
  const me = useGetMe();
  const email = me.data?.email ?? '';
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-3 py-2 ps-2">
      <Avatar initials={emailInitialsOf(email, locale)} />
      <p className="min-w-0 flex-1 text-caption text-text-secondary">
        <span
          dir="ltr"
          title={email}
          className="block truncate text-label-default text-text-primary rtl:text-end"
        >
          {email}
        </span>
        {roles.map((role) => (
          <span key={role} className="block">
            {role}
          </span>
        ))}
      </p>
      <SignOutButton iconOnly />
    </div>
  );
}
