'use client';

import {
  getListDoctorProfilesQueryKey,
  removeDoctorPhoto,
  replaceDoctorPhoto,
  type DoctorPhotoDto,
  type DoctorProfileDto,
  type DoctorProfilesDto,
} from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button as ButtonPrimitive } from 'react-aria-components';
import { ToneAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { initialsOf } from '@/lib/initials';
import { pictureSource } from '@/lib/picture-files';
import { useDesk } from './desk-context';
import { doctorNameOf } from './doctor-profile-view';
import { useFocusAfterChange } from './list-focus';
import { NoStorage, PictureError, RemoveButton, UploadButton } from './picture-parts';
import { sendPicture } from './picture-upload';

const UPLOAD = 'photo-upload';

/** The photo as practice management keeps it: never public without the doctor's own yes (BR-24). */
function PhotoOfDoctor({
  profile,
  hasStorage,
  onNews,
}: {
  readonly profile: DoctorProfileDto;
  readonly hasStorage: boolean;
  readonly onNews: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPhoto');
  const upload = useTranslations('dashboard.upload');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const queryClient = useQueryClient();
  const { container, focusOn } = useFocusAfterChange<HTMLDivElement>();
  const { picture, state } = profile.photo;
  const name = isolate(doctorNameOf(profile));
  const show = (photo: DoctorPhotoDto, news: string): void => {
    queryClient.setQueryData<DoctorProfilesDto>(
      getListDoctorProfilesQueryKey(practiceId),
      (list) =>
        list === undefined
          ? undefined
          : {
              ...list,
              doctors: list.doctors.map((each) =>
                each.id === profile.id ? { ...each, photo } : each,
              ),
            },
    );
    onNews(news);
  };
  const replace = useMutation({
    mutationFn: (file: File) =>
      sendPicture(file, (body, options) =>
        replaceDoctorPhoto(practiceId, profile.id, body, options),
      ),
    onSuccess: (photo) => {
      show(photo, t('savedNews', { name }));
    },
  });
  return (
    <>
      <div className="flex items-center gap-4">
        <Avatar
          size="extraLarge"
          initials={initialsOf(profile.firstName, profile.lastName, locale)}
          photo={picture === null ? null : pictureSource({ of: 'team', practiceId }, picture)}
        />
        <div className="flex min-w-0 flex-col items-start gap-2">
          {state === 'NONE' ? null : (
            <Badge variant={state === 'AGREED' ? 'success' : 'warning'}>
              {t('state', { state })}
            </Badge>
          )}
          {hasStorage ? (
            <p className="text-body-small text-text-secondary">{upload('hint')}</p>
          ) : null}
        </div>
      </div>
      {hasStorage ? null : <NoStorage />}
      <PictureError error={replace.error} />
      <div ref={container} className="flex flex-wrap items-center gap-2 empty:hidden">
        {hasStorage ? (
          <UploadButton place={UPLOAD} isPending={replace.isPending} onFile={replace.mutate}>
            {picture === null ? t('choose') : t('chooseOther')}
          </UploadButton>
        ) : null}
        {picture === null ? null : (
          <RemoveButton
            label={t('remove')}
            title={t('removeTitle', { name })}
            body={t('removeBody')}
            confirm={t('remove')}
            keep={t('removeKeep')}
            remove={() => removeDoctorPhoto(practiceId, profile.id)}
            onRemoved={(photo) => {
              show(photo, t('removedNews', { name }));
              // The button that was pressed is gone with the photo.
              focusOn(UPLOAD);
            }}
          />
        )}
      </div>
    </>
  );
}

/**
 * The Photo Button of Figma beside a doctor's name (W15), and the dialog about the photo it opens.
 * Without an account nobody could agree to a photo, so none can be added.
 */
export function DoctorPhotoButton({
  profile,
  list,
}: {
  readonly profile: DoctorProfileDto;
  readonly list: DoctorProfilesDto;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPhoto');
  const locale = useLocale();
  const { practiceId } = useDesk();
  // Said in the dialog, which stays open: outside of it nobody hears anything meanwhile.
  const [news, setNews] = useState('');
  const { picture } = profile.photo;
  const title = t('title', { name: isolate(doctorNameOf(profile)) });
  const hasAccount = profile.membershipId !== null;
  return (
    <DialogTrigger
      onOpenChange={() => {
        setNews('');
      }}
    >
      <span className="relative shrink-0">
        <Avatar
          size="button"
          initials={initialsOf(profile.firstName, profile.lastName, locale)}
          photo={picture === null ? null : pictureSource({ of: 'team', practiceId }, picture)}
        />
        {/* Over the avatar, not around it: its letters are no words of the button (WCAG 2.5.3). */}
        <ButtonPrimitive
          aria-label={title}
          className="absolute inset-0 rounded-full data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus"
        >
          <span className="absolute -end-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-border-default bg-bg-surface text-icon-primary">
            <Camera aria-hidden className="size-3" />
          </span>
        </ButtonPrimitive>
      </span>
      <DialogContent
        title={title}
        {...(hasAccount ? { description: t('body') } : {})}
        size="medium"
      >
        {(close) => (
          <>
            {hasAccount ? (
              <PhotoOfDoctor profile={profile} hasStorage={list.uploads} onNews={setNews} />
            ) : (
              <ToneAlert title={t('noAccountTitle')}>{t('noAccountBody')}</ToneAlert>
            )}
            <p role="status" className="sr-only">
              {news}
            </p>
            <div className="flex justify-end border-t border-border-subtle pt-4">
              <Button variant="outline" onPress={close}>
                {t('close')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </DialogTrigger>
  );
}
