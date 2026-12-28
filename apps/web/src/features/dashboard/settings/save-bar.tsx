'use client';

import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { askBeforeLeaving, leaveForGood } from '@/lib/leave-page';
import { useErrorText } from '../../auth/form-parts';

export interface SaveBarProps {
  readonly isUnsaved: boolean;
  readonly isPending: boolean;
  /** Why the last save was refused, until something changes. */
  readonly error: unknown;
  readonly onDiscard: () => void;
}

/** The question before someone leaves with unsaved changes (Figma, W17): the way waits for it. */
function LeaveQuestion(): ReactNode {
  const t = useTranslations('dashboard.saveBar');
  const [way, setWay] = useState<{ readonly go: () => void } | null>(null);
  useEffect(
    () =>
      askBeforeLeaving((go) => {
        setWay({ go });
      }),
    [],
  );
  const stay = (): void => {
    setWay(null);
  };
  return (
    <DialogContent
      title={t('leaveTitle')}
      description={t('leaveBody')}
      open={{ isOpen: way !== null, onOpenChange: stay }}
    >
      <div className="flex flex-col gap-2">
        <Button size="large" onPress={stay}>
          {t('stay')}
        </Button>
        <Button
          size="large"
          variant="outline"
          onPress={() => {
            if (way !== null) leaveForGood(way.go);
          }}
        >
          {t('leave')}
        </Button>
      </div>
    </DialogContent>
  );
}

/**
 * The Save Bar of Figma at the end of a page of settings (W17, W19, W20): whether everything is
 * saved, and the two ways on. It stays at the bottom of the window, except in one so low that it
 * would cover the form (a phone on its side, a page at 400 %). While something is unsaved, the page
 * asks before it goes.
 */
export function SaveBar({ isUnsaved, isPending, error, onDiscard }: SaveBarProps): ReactNode {
  const t = useTranslations('dashboard.saveBar');
  const errorText = useErrorText();
  const save = useRef<HTMLButtonElement>(null);
  const isRefused = error !== null;
  return (
    <div
      data-slot="save-bar"
      className="-mx-4 mt-auto flex flex-wrap items-center gap-3 border-t border-border-default bg-bg-surface px-4 py-3 tablet:-mx-8 tablet:px-8 [@media(min-height:30rem)]:sticky [@media(min-height:30rem)]:bottom-0 [@media(min-height:30rem)]:z-10"
    >
      <p role="status" className="me-auto flex min-w-0 items-center gap-3 text-body-default">
        {isRefused ? (
          <>
            <TriangleAlert aria-hidden className="size-5 shrink-0 text-icon-danger" />
            <span className="text-text-danger">{errorText(error)}</span>
          </>
        ) : isUnsaved ? (
          <span className="text-text-primary">{t('unsaved')}</span>
        ) : (
          <>
            <CircleCheck aria-hidden className="size-5 shrink-0 text-icon-success" />
            <span className="text-text-secondary">{t('saved')}</span>
          </>
        )}
      </p>
      <div className="ms-auto flex flex-wrap items-center gap-3">
        {isUnsaved || isRefused ? (
          <Button
            variant="ghost"
            isDisabled={isPending}
            onPress={() => {
              onDiscard();
              // This button goes with the changes, and the focus would drop to the page.
              save.current?.focus();
            }}
          >
            {t('discard')}
          </Button>
        ) : null}
        <Button ref={save} type="submit" isPending={isPending}>
          {t('save')}
        </Button>
      </div>
      {isUnsaved ? <LeaveQuestion /> : null}
    </div>
  );
}
