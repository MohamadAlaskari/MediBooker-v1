import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface FrameLink {
  readonly href: string;
  readonly label: string;
  readonly Icon: LucideIcon;
  readonly isCurrent: boolean;
}

/** The Sidebar Items of Figma, one below the other: where a person is, and where they can go. */
export function FrameNav({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly FrameLink[];
}): ReactNode {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-col gap-1">
        {links.map(({ href, label: name, Icon, isCurrent }) => (
          <li key={href}>
            <a
              href={href}
              aria-current={isCurrent ? 'page' : undefined}
              className={cn(
                'flex min-h-touch-target items-center gap-3 rounded-md px-3 text-label-default desktop:min-h-10',
                isCurrent
                  ? 'bg-bg-brand-subtle text-text-brand'
                  : 'text-text-secondary hover:bg-bg-subtle hover:text-text-primary',
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              {name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
