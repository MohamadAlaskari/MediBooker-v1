'use client';

import { Ellipsis, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export interface RowAction<Id extends string> {
  readonly id: Id;
  readonly label: string;
  readonly Icon: LucideIcon;
  /** `danger` for what takes something away. */
  readonly tone?: 'default' | 'danger';
}

/** The Menu of Figma at the end of a row (W15): one button for all that can be done with the row. */
export function RowMenu<Id extends string>({
  label,
  actions,
  onAction,
}: {
  /** Names the row too: "Actions for Nour Khalil". */
  readonly label: string;
  readonly actions: readonly RowAction<Id>[];
  readonly onAction: (id: Id) => void;
}): ReactNode {
  return (
    <DropdownMenuTrigger>
      <Button variant="ghost" size="icon" aria-label={label}>
        <Ellipsis aria-hidden />
      </Button>
      <DropdownMenu
        align="end"
        className="w-[18rem] max-w-[calc(100vw-2rem)]"
        onAction={(key) => {
          const chosen = actions.find(({ id }) => id === key);
          if (chosen !== undefined) onAction(chosen.id);
        }}
      >
        {actions.map(({ id, label: text, Icon, tone = 'default' }) => (
          <DropdownMenuItem key={id} id={id} textValue={text} Icon={Icon} tone={tone}>
            <span className="min-w-0 flex-1">{text}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenu>
    </DropdownMenuTrigger>
  );
}
