'use client';

import { useId, type ReactNode } from 'react';
import {
  Dialog as DialogPrimitive,
  DialogTrigger,
  Heading,
  Modal,
  ModalOverlay,
} from 'react-aria-components';
import { cn } from '@/lib/utils';

export { DialogTrigger };

interface DialogContentProps {
  /** Every dialog has a title, which also names it for a screen reader. */
  readonly title: string;
  /** The text below the title, which a screen reader reads out with it when the dialog opens. */
  readonly description?: ReactNode;
  /** False while a request runs: neither Escape nor a press outside may leave it without its answer. */
  readonly isDismissable?: boolean;
  /**
   * The Dialog of Figma, which asks one thing; its Modal is medium for a form (W13) and wide for one
   * with columns, such as booking for a patient (W7).
   */
  readonly size?: 'default' | 'medium' | 'wide';
  /** For a dialog that no button opens: without a `DialogTrigger` around it. */
  readonly open?: { readonly isOpen: boolean; readonly onOpenChange: (isOpen: boolean) => void };
  readonly children: ReactNode | ((close: () => void) => ReactNode);
}

/**
 * The Modal of Figma on React Aria, as `shadcn add dialog` builds it, adapted to the tokens (ADR 0007).
 * React Aria keeps the focus inside, closes on Escape, and gives it back to the trigger.
 */
export function DialogContent({
  title,
  description,
  isDismissable = true,
  size = 'default',
  open,
  children,
}: DialogContentProps): ReactNode {
  const descriptionId = useId();
  return (
    <ModalOverlay
      {...open}
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={!isDismissable}
      // On a small or zoomed window the dialog can be taller than the screen, and the page below it
      // cannot scroll: this does. `my-auto` centres it only where there is room, so its top stays.
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-bg-overlay p-4"
    >
      <Modal
        className={cn(
          'my-auto w-full rounded-xl bg-bg-surface p-6 shadow-elevation-2',
          { default: 'max-w-[30rem]', medium: 'max-w-[40rem]', wide: 'max-w-[56rem]' }[size],
        )}
      >
        <DialogPrimitive
          data-slot="dialog"
          // Only a script focuses the dialog itself, when it opens.
          className="flex flex-col gap-4 outline-none"
          {...(description === undefined ? {} : { 'aria-describedby': descriptionId })}
        >
          {({ close }) => (
            <>
              <Heading
                slot="title"
                className={cn(
                  'text-text-primary',
                  size === 'default' ? 'text-heading-h2' : 'text-heading-h3',
                )}
              >
                {title}
              </Heading>
              {description === undefined ? null : (
                <p id={descriptionId} className="text-body-default text-text-secondary">
                  {description}
                </p>
              )}
              {typeof children === 'function' ? children(close) : children}
            </>
          )}
        </DialogPrimitive>
      </Modal>
    </ModalOverlay>
  );
}
