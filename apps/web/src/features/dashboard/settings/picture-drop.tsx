'use client';

import { Upload } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, FileTrigger } from 'react-aria-components';
import { cn } from '@/lib/utils';
import { Spinner } from '../picture-parts';
import { UPLOAD_TYPES } from '../picture-upload';

/** Whether what is dragged over the page is a file, and not a piece of text. */
function hasFiles(dragged: DataTransfer | null): dragged is DataTransfer {
  return dragged?.types.includes('Files') === true;
}

/**
 * A browser opens a file that was dropped beside the area instead of this page, and everything that
 * is typed but not saved would go with it: the rest of the page takes none.
 */
function useNoFilesElsewhere(): void {
  useEffect(() => {
    const refuse = (event: DragEvent): void => {
      if (event.defaultPrevented || !hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', refuse);
    window.addEventListener('drop', refuse);
    return () => {
      window.removeEventListener('dragover', refuse);
      window.removeEventListener('drop', refuse);
    };
  }, []);
}

/**
 * The area of Figma that takes pictures (W20): one large button that opens the choice of files, on
 * which they can also be dropped. No drop zone of React Aria: it brings a second button with nothing
 * to press for everyone who goes through the page with the keyboard.
 */
export function PictureDrop({
  place,
  title,
  hint,
  isPending,
  onFiles,
}: {
  /** Its name for `useFocusAfterChange`. */
  readonly place: string;
  readonly title: string;
  readonly hint: string;
  readonly isPending: boolean;
  readonly onFiles: (files: readonly File[]) => void;
}): ReactNode {
  const [isOver, setOver] = useState(false);
  useNoFilesElsewhere();
  return (
    <div
      data-slot="picture-drop"
      onDragOver={(event) => {
        if (isPending || !hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={({ currentTarget, relatedTarget }) => {
        // It also leaves one part of the area for another.
        const isInside = relatedTarget instanceof Node && currentTarget.contains(relatedTarget);
        if (!isInside) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (isPending || !hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        onFiles([...event.dataTransfer.files]);
      }}
    >
      <FileTrigger
        acceptedFileTypes={UPLOAD_TYPES}
        allowsMultiple
        onSelect={(files) => {
          onFiles([...(files ?? [])]);
        }}
      >
        <Button
          data-place={place}
          isPending={isPending}
          className={cn(
            'flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border-strong bg-bg-surface p-6 text-center data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus data-[hovered]:bg-bg-subtle data-[pending]:cursor-progress',
            isOver && 'border-border-brand bg-bg-brand-subtle',
          )}
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-bg-brand-subtle text-icon-brand">
            {isPending ? <Spinner className="size-6" /> : <Upload aria-hidden className="size-6" />}
          </span>
          <span className="text-label-large text-text-primary">{title}</span>
          <span className="max-w-full text-caption wrap-anywhere text-text-secondary">{hint}</span>
        </Button>
      </FileTrigger>
    </div>
  );
}
