'use client';

import { X, type LucideIcon } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import {
  ComboBox as ComboBoxPrimitive,
  Group,
  Input,
  Label,
  ListBox as ListBoxPrimitive,
  Popover as PopoverPrimitive,
  type ComboBoxProps as ComboBoxPrimitiveProps,
} from 'react-aria-components';
import { cn } from '@/lib/utils';
import { Button } from './button';

interface ComboBoxProps<Item extends object> extends Omit<
  ComboBoxPrimitiveProps<Item>,
  'className' | 'children' | 'style'
> {
  readonly label: string;
  readonly placeholder: string;
  /** What the field is about, before what is typed. */
  readonly Icon: LucideIcon;
  /** The name of the list of what was found. */
  readonly listLabel: string;
  /** In the list while it has nothing to choose: still searching, or nothing found. */
  readonly empty: ReactNode;
  readonly clearLabel: string;
  readonly onClear: () => void;
  readonly className?: string;
  /** One `SelectItem` per item. */
  readonly children: (item: Item) => ReactNode;
}

/**
 * A field that finds one of many: the Text Field of Figma with its search icon, and the list of the
 * Select below it. From `shadcn add combobox`, on React Aria, reduced to what is used (ADR 0007).
 */
export function ComboBox<Item extends object>({
  label,
  placeholder,
  Icon,
  listLabel,
  empty,
  clearLabel,
  onClear,
  className,
  children,
  ...props
}: ComboBoxProps<Item>): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  const hasText = props.inputValue !== undefined && props.inputValue !== '';
  return (
    <ComboBoxPrimitive
      data-slot="combo-box"
      className={cn('flex min-w-0 flex-col gap-2', className)}
      {...props}
    >
      <Label className="text-label-default text-text-primary">{label}</Label>
      <Group className="flex min-h-12 items-center rounded-md border border-border-strong bg-bg-surface ps-4 has-[input[data-focused]]:outline-2 has-[input[data-focused]]:outline-offset-2 has-[input[data-focused]]:outline-border-focus">
        <Icon aria-hidden className="size-5 shrink-0 text-icon-secondary" />
        <Input
          ref={input}
          placeholder={placeholder}
          autoComplete="off"
          // A browser's spell check can send what is typed to a service. Nothing here needs it.
          spellCheck={false}
          // The group around it draws the ring, around the button too.
          className="min-h-touch-target min-w-0 flex-1 bg-transparent px-2 text-body-default text-text-primary outline-none placeholder:text-text-tertiary"
        />
        {hasText ? (
          // Not the button that opens the list, which a button in a combo box would be.
          <Button
            slot={null}
            variant="ghost"
            size="icon"
            aria-label={clearLabel}
            onPress={() => {
              onClear();
              // This button goes with the text.
              input.current?.focus();
            }}
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </Group>
      <PopoverPrimitive
        data-slot="combo-box-content"
        offset={4}
        className="z-50 w-(--trigger-width) overflow-auto rounded-md border border-border-default bg-bg-surface shadow-elevation-2"
      >
        <ListBoxPrimitive<Item>
          data-slot="combo-box-list"
          aria-label={listLabel}
          className="outline-none"
          renderEmptyState={() => (
            <p className="px-4 py-3 text-body-small text-text-secondary">{empty}</p>
          )}
        >
          {children}
        </ListBoxPrimitive>
      </PopoverPrimitive>
    </ComboBoxPrimitive>
  );
}
