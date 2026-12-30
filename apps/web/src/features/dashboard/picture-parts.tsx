'use client';

import { isApiError } from '@medibooker/api-client';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { FileTrigger } from 'react-aria-components';
import { Alert, AlertDescription, ToneAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { FormError, useErrorText } from '../auth/form-parts';
import { UPLOAD_TYPES } from './picture-upload';

/** While something goes out. It stands still for people who asked for less motion. */
export function Spinner({ className }: { readonly className?: string }): ReactNode {
  return (
    <LoaderCircle
      aria-hidden
      data-icon="inline-start"
      className={`motion-safe:animate-spin ${className ?? ''}`}
    />
  );
}

/** Why a picture was refused, and what to do about it. */
export function usePictureErrorText(): (error: unknown) => string {
  const t = useTranslations('dashboard.upload');
  const textOf = useErrorText();
  return (error) => {
    const reason = isApiError(error) ? error.params?.reason : undefined;
    if (reason === 'PIXELS') return t('tooManyPixels');
    return reason === 'NOT_VISIBLE' ? t('notVisible') : textOf(error);
  };
}

/** What a failed upload says, in a live region. */
export function PictureError({ error }: { readonly error: unknown }): ReactNode {
  const textOf = usePictureErrorText();
  if (error === null) return null;
  return (
    <Alert role="alert" className="bg-bg-danger-subtle">
      <AlertDescription className="text-text-danger">{textOf(error)}</AlertDescription>
    </Alert>
  );
}

/** Instead of a way to upload, while the installation has nowhere to keep a file (ADR 0015). */
export function NoStorage(): ReactNode {
  const t = useTranslations('dashboard.upload');
  return (
    <ToneAlert tone="warning" title={t('noStorageTitle')}>
      {t('noStorageBody')}
    </ToneAlert>
  );
}

/** Asks for one file. It waits while that goes out, and keeps the focus. */
export function UploadButton({
  place,
  isPending,
  onFile,
  children,
}: {
  /** Its name for `useFocusAfterChange`: the way on once a picture is removed. */
  readonly place?: string;
  readonly isPending: boolean;
  readonly onFile: (file: File) => void;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <FileTrigger
      acceptedFileTypes={UPLOAD_TYPES}
      onSelect={(files) => {
        const file = files?.[0];
        if (file !== undefined) onFile(file);
      }}
    >
      <Button variant="outline" isPending={isPending} data-place={place}>
        {isPending ? <Spinner /> : <Upload aria-hidden data-icon="inline-start" />}
        {children}
      </Button>
    </FileTrigger>
  );
}

/** Removes something for good: its button asks first, and the dialog waits for the answer. */
export function RemoveButton<Answer>({
  label,
  title,
  body,
  confirm,
  keep,
  remove,
  onRemoved,
}: {
  readonly label: string;
  readonly title: string;
  readonly body: string;
  readonly confirm: string;
  readonly keep: string;
  readonly remove: () => Promise<Answer>;
  readonly onRemoved: (answer: Answer) => void;
}): ReactNode {
  const [isOpen, setOpen] = useState(false);
  const run = useMutation({
    mutationFn: remove,
    // In the hook: this button goes with what it removed.
    onSuccess: (answer) => {
      setOpen(false);
      onRemoved(answer);
    },
  });
  return (
    <DialogTrigger
      isOpen={isOpen}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open) run.reset();
      }}
    >
      <Button variant="ghost">{label}</Button>
      <DialogContent title={title} description={body} isDismissable={!run.isPending}>
        {(close) => (
          <div className="flex flex-col gap-2">
            <FormError error={run.error} />
            <Button
              size="large"
              variant="danger"
              isPending={run.isPending}
              onPress={() => {
                run.mutate();
              }}
            >
              {confirm}
            </Button>
            <Button size="large" variant="outline" isDisabled={run.isPending} onPress={close}>
              {keep}
            </Button>
          </div>
        )}
      </DialogContent>
    </DialogTrigger>
  );
}
