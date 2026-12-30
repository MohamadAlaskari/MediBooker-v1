'use client';

import { usePreviewPracticePage } from '@medibooker/api-client';
import { ArrowLeft, Eye } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { LinkButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FormError } from '../../auth/form-parts';
import { PracticePage } from '../../practice-page/practice-page';
import { useDesk } from '../desk-context';

/** How long it says why a link did nothing. */
const NEWS_MS = 6000;

/** Whether a press is on a link into the product, such as to sign in: it leads out of the preview. */
function leadsAway(event: MouseEvent<HTMLElement>): boolean {
  const { target } = event;
  const link = target instanceof Element ? target.closest('a[href]') : null;
  return link?.getAttribute('href')?.startsWith('/') === true;
}

/**
 * The practice's page before it is public (W20), as a visitor will see it in this language, from
 * what is saved. Its sections and languages work; the ways to book and to sign in do nothing here,
 * because a page that is not public has none.
 */
export function PagePreview(): ReactNode {
  const t = useTranslations('dashboard.pagePreview');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const preview = usePreviewPracticePage(
    practiceId,
    { 'Accept-Language': locale },
    { query: { retry: false, gcTime: 0 } },
  );
  const [presses, setPresses] = useState(0);
  const [hasNews, setNews] = useState(false);
  useEffect(() => {
    if (presses === 0) return undefined;
    const timer = setTimeout(() => {
      setNews(false);
    }, NEWS_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [presses]);
  return (
    <>
      <section
        aria-label={t('title')}
        className="border-b border-border-default bg-bg-info-subtle text-text-primary"
      >
        <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
          <p className="flex min-w-0 flex-1 basis-[16rem] items-center gap-3 text-body-small">
            <Eye aria-hidden className="size-5 shrink-0 text-icon-info" />
            {t('body')}
          </p>
          <LinkButton variant="ghost" href={`/${locale}/dashboard/settings/page`}>
            <ArrowLeft aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
            {t('back')}
          </LinkButton>
        </div>
      </section>
      {preview.data === undefined ? (
        <main id="main" tabIndex={-1} className="mx-auto max-w-page px-4 py-10">
          {preview.isError ? (
            <FormError error={preview.error} />
          ) : (
            <p role="status" className="text-body-default text-text-secondary">
              {t('loading')}
            </p>
          )}
        </main>
      ) : (
        <div
          onClickCapture={(event) => {
            if (!leadsAway(event)) return;
            event.preventDefault();
            event.stopPropagation();
            setNews(true);
            setPresses((count) => count + 1);
          }}
        >
          <PracticePage
            practice={preview.data}
            locale={locale}
            base={`/${locale}`}
            files={{ of: 'team', practiceId }}
          />
        </div>
      )}
      <p
        role="status"
        className={cn(
          // Above the bar that keeps booking within reach of a phone.
          'pointer-events-none fixed inset-x-4 bottom-[6rem] z-20 mx-auto w-fit rounded-md bg-bg-inverse px-4 py-3 text-body-default text-text-inverse shadow-elevation-3 tablet:bottom-6',
          !hasNews && 'sr-only',
        )}
      >
        {hasNews ? t('linkNews') : ''}
      </p>
    </>
  );
}
