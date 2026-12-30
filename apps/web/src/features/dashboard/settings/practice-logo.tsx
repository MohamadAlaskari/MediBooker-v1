'use client';

import {
  getGetPracticeLogoQueryKey,
  removePracticeLogo,
  replacePracticeLogo,
  useGetPracticeLogo,
  type PracticeLogoDto,
} from '@medibooker/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { PracticeMark } from '@/components/practice-mark';
import { pictureSource } from '@/lib/picture-files';
import { useDesk, usePracticeFrame } from '../desk-context';
import { useFocusAfterChange } from '../list-focus';
import { NoStorage, PictureError, RemoveButton, UploadButton } from '../picture-parts';
import { sendPicture } from '../picture-upload';
import { SettingsCard, SettingsWaiting } from './settings-parts';

const UPLOAD = 'logo-upload';

function Logo({ saved: { picture, uploads } }: { readonly saved: PracticeLogoDto }): ReactNode {
  const t = useTranslations('dashboard.logo');
  const { practiceId } = useDesk();
  const { refresh } = usePracticeFrame();
  const queryClient = useQueryClient();
  const { container, focusOn } = useFocusAfterChange<HTMLDivElement>();
  const [news, setNews] = useState('');
  const show = (next: PracticeLogoDto): void => {
    queryClient.setQueryData(getGetPracticeLogoQueryKey(practiceId), next);
    // The frame around this page has it too, and so has the preview beside this card.
    void refresh();
  };
  const replace = useMutation({
    mutationFn: (file: File) =>
      sendPicture(file, (body, options) => replacePracticeLogo(practiceId, body, options)),
    onSuccess: (next) => {
      show(next);
      setNews(t('savedNews'));
    },
  });
  return (
    <>
      <div ref={container} className="flex flex-wrap items-center gap-4">
        {picture === null ? (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-bg-subtle">
            <Image aria-hidden className="size-6 text-icon-secondary" />
          </span>
        ) : (
          <PracticeMark
            size="large"
            initials=""
            logo={pictureSource({ of: 'team', practiceId }, picture)}
          />
        )}
        <div className="flex min-w-0 flex-1 basis-[14rem] flex-col gap-2">
          {uploads || picture !== null ? (
            <div className="flex flex-wrap items-center gap-2">
              {uploads ? (
                <UploadButton place={UPLOAD} isPending={replace.isPending} onFile={replace.mutate}>
                  {picture === null ? t('upload') : t('replace')}
                </UploadButton>
              ) : null}
              {picture === null ? null : (
                <RemoveButton
                  label={t('remove')}
                  title={t('removeTitle')}
                  body={t('removeBody')}
                  confirm={t('removeConfirm')}
                  keep={t('removeKeep')}
                  remove={() => removePracticeLogo(practiceId)}
                  onRemoved={(next) => {
                    show(next);
                    setNews(t('removedNews'));
                    // The button that was pressed is gone with the logo.
                    focusOn(UPLOAD);
                  }}
                />
              )}
            </div>
          ) : null}
          {uploads ? (
            <p className="text-body-small text-text-secondary">{t('hint')}</p>
          ) : (
            <NoStorage />
          )}
        </div>
      </div>
      <PictureError error={replace.error} />
      <p role="status" className="sr-only">
        {news}
      </p>
    </>
  );
}

/**
 * The practice's logo (W19, BR-23), beside its name on every page; the letters stand there while it
 * has none. A change shows at once and not with the save bar: the file is kept or deleted right then.
 */
export function PracticeLogo(): ReactNode {
  const t = useTranslations('dashboard.logo');
  const { practiceId } = useDesk();
  const logo = useGetPracticeLogo(practiceId, { query: { retry: false } });
  return (
    <SettingsCard title={t('title')} description={t('body')}>
      {logo.data === undefined ? (
        <SettingsWaiting error={logo.error} />
      ) : (
        <Logo saved={logo.data} />
      )}
    </SettingsCard>
  );
}
