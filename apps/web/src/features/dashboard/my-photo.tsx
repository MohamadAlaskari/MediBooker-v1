'use client';

import {
  agreeToMyPhoto,
  removeMyPhoto,
  replaceMyPhoto,
  type DoctorPhotoDto,
  type MyPublicProfileDto,
} from '@medibooker/api-client';
import { DOCTOR_PHOTO_CONSENT_VERSION } from '@medibooker/i18n';
import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { initialsOf } from '@/lib/initials';
import { pictureSource } from '@/lib/picture-files';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { myListingOf } from './doctor-profile-view';
import { NoStorage, PictureError, UploadButton } from './picture-parts';
import { sendPicture } from './picture-upload';

/** What a yes to the photo means (BR-24): of its own, beside the one to the profile. */
function PhotoConsent({ isGiven }: { readonly isGiven: boolean }): ReactNode {
  const t = useTranslations('dashboard.myPhoto');
  const profile = useTranslations('dashboard.publicProfile');
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-label-default text-text-primary">
        {isGiven ? profile('consentGivenTitle') : t('consentTitle')}
      </h3>
      <ul className="list-disc ps-6 text-body-default text-text-primary">
        <li>{t('consentWhere')}</li>
        <li>{t('consentPublic')}</li>
        <li>{t('consentThisOne')}</li>
        <li>{t('consentWithdraw')}</li>
        <li>{t('consentCopies')}</li>
        <li>{t('consentWithout')}</li>
      </ul>
      <p className="text-body-small text-text-secondary">
        {profile('consentVersion', { version: DOCTOR_PHOTO_CONSENT_VERSION })}
      </p>
    </div>
  );
}

/**
 * One's own photo (W23, BR-24): adding it, agreeing to exactly the one shown here, and withdrawing
 * that, which deletes it. Nobody else can agree, whoever uploaded it.
 */
export function MyPhoto({
  mine,
  onChanged,
}: {
  readonly mine: MyPublicProfileDto;
  readonly onChanged: (photo: DoctorPhotoDto, news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.myPhoto');
  const profile = useTranslations('dashboard.publicProfile');
  const upload = useTranslations('dashboard.upload');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const { picture, state } = mine.photo;
  const isAgreed = state === 'AGREED';
  const replace = useMutation({
    mutationFn: (file: File) =>
      sendPicture(file, (body, options) => replaceMyPhoto(practiceId, body, options)),
    // In the hooks: the buttons change with the answer.
    onSuccess: (photo) => {
      onChanged(photo, t('savedNews'));
    },
  });
  const agree = useMutation({
    // The version of the text this page shows and the photo it showed: a newer text or another photo
    // is refused, never agreed to unseen.
    mutationFn: (pictureId: string) =>
      agreeToMyPhoto(practiceId, { pictureId, textVersion: DOCTOR_PHOTO_CONSENT_VERSION }),
    onSuccess: (photo) => {
      onChanged(photo, profile('agreedNews'));
    },
  });
  const remove = useMutation({
    mutationFn: () => removeMyPhoto(practiceId),
    onSuccess: (photo) => {
      onChanged(photo, t('removedNews'));
    },
  });
  const isPending = agree.isPending || remove.isPending;
  return (
    <section
      aria-labelledby="profile-photo"
      className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-bg-surface p-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="profile-photo" className="text-heading-h3 text-text-primary">
          {t('title')}
        </h2>
        {state === 'NONE' ? null : (
          <Badge dot variant={isAgreed ? 'success' : 'warning'}>
            {profile('pageState', { state })}
          </Badge>
        )}
        {mine.uploads ? (
          <div className="tablet:ms-auto">
            <UploadButton isPending={replace.isPending} onFile={replace.mutate}>
              {picture === null ? t('choose') : t('chooseOther')}
            </UploadButton>
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-4">
        <Avatar
          size="extraLarge"
          initials={initialsOf(mine.firstName, mine.lastName, locale)}
          photo={picture === null ? null : pictureSource({ of: 'team', practiceId }, picture)}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-body-default text-text-primary">
            {picture === null
              ? t('none')
              : isAgreed && myListingOf(mine).state === 'LISTED'
                ? t('seen')
                : t('willBeSeen')}
          </p>
          {state === 'WAITING' ? (
            <p className="text-body-small text-text-secondary">{t('waiting')}</p>
          ) : null}
          {mine.uploads ? (
            <p className="text-body-small text-text-secondary">{upload('hint')}</p>
          ) : null}
        </div>
      </div>
      {mine.uploads ? null : <NoStorage />}
      <PictureError error={replace.error} />
      {picture === null ? null : (
        <>
          <PhotoConsent isGiven={isAgreed} />
          {mine.consent === null ? (
            <p className="text-body-small text-text-secondary">{t('later')}</p>
          ) : null}
          <FormError error={agree.error ?? remove.error} />
          <div className="flex flex-wrap items-center gap-3">
            {isAgreed ? null : (
              <Button
                isPending={isPending}
                onPress={() => {
                  agree.mutate(picture.id);
                }}
              >
                {t('agree')}
              </Button>
            )}
            <Button
              variant={isAgreed ? 'outline' : 'ghost'}
              isPending={isPending}
              onPress={() => {
                remove.mutate();
              }}
            >
              {isAgreed ? t('withdraw') : t('remove')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
