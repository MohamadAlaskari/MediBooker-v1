'use client';

import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { emailInitialsOf, fullNameInitialsOf } from '@/lib/initials';

/**
 * A person in a table of the team (W15): the avatar, the name with the address below it, or the
 * address alone with what there is to say instead of a name. An address of the usual length has its
 * line, whatever the other columns hold; a longer one wraps.
 */
export function PersonCell({
  name,
  email,
  badge,
  noName,
}: {
  readonly name: string | null;
  readonly email: string;
  readonly badge?: ReactNode;
  /** Below the address of someone without a name. */
  readonly noName?: string | undefined;
}): ReactNode {
  const locale = useLocale();
  const address = (
    <span
      dir="ltr"
      className={
        name === null
          ? 'text-label-default wrap-anywhere text-text-primary'
          : 'text-body-small wrap-anywhere text-text-secondary'
      }
    >
      {email}
    </span>
  );
  return (
    <span className="flex min-w-[16rem] items-center gap-3">
      <Avatar
        size="small"
        initials={name === null ? emailInitialsOf(email, locale) : fullNameInitialsOf(name, locale)}
      />
      <span className="flex min-w-0 flex-col items-start gap-1">
        <span className="flex flex-wrap items-center gap-2">
          {name === null ? (
            address
          ) : (
            <span dir="auto" className="text-label-default text-text-primary">
              {name}
            </span>
          )}
          {badge}
        </span>
        {name === null ? (
          noName === undefined ? null : (
            <span className="text-body-small text-text-secondary">{noName}</span>
          )
        ) : (
          address
        )}
      </span>
    </span>
  );
}
