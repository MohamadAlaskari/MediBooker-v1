'use client';

import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { FormError } from '../auth/form-parts';

/**
 * The Dialog of Figma: asks before something happens to another person, and waits for the answer. It
 * stands beside the list, not in the row it is about, because the row may be gone with the answer.
 */
export function Question<Answer>({
  title,
  body,
  confirm,
  keep,
  tone,
  act,
  onDone,
  onSettled,
  onClose,
}: {
  readonly title: string;
  readonly body: string;
  /** What the button does, in the words of the question. */
  readonly confirm: string;
  readonly keep: string;
  /** `danger` for what takes something away. */
  readonly tone: 'default' | 'danger';
  readonly act: () => Promise<Answer>;
  readonly onDone: (answer: Answer) => void;
  readonly onSettled: () => Promise<void>;
  readonly onClose: () => void;
}): ReactNode {
  const run = useMutation({
    mutationFn: act,
    onSuccess: (answer) => {
      onClose();
      onDone(answer);
    },
    onSettled,
  });
  return (
    <DialogContent
      title={title}
      description={body}
      isDismissable={!run.isPending}
      open={{
        isOpen: true,
        onOpenChange: (isOpen) => {
          if (!isOpen) onClose();
        },
      }}
    >
      <div className="flex flex-col gap-2">
        <FormError error={run.error} />
        <Button
          size="large"
          variant={tone}
          isPending={run.isPending}
          onPress={() => {
            run.mutate();
          }}
        >
          {confirm}
        </Button>
        <Button size="large" variant="outline" isDisabled={run.isPending} onPress={onClose}>
          {keep}
        </Button>
      </div>
    </DialogContent>
  );
}
