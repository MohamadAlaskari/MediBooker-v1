'use client';

import {
  getGetMyPublicProfileQueryKey,
  isApiError,
  useDecideMyPublicProfile,
  useGetMyPublicProfile,
  type MyPublicProfileDto,
} from '@medibooker/api-client';
import { PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, EyeOff, Info } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { textIn } from '../portal/appointment-view';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { doctorNameOf, languageNameIn, myListingOf } from './doctor-profile-view';

/** What the practice's page would show of one's profile: name, specialty, languages. */
function Preview({ mine }: { readonly mine: MyPublicProfileDto }): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  const locale = useLocale();
  const specialty = textIn(mine.specialty, locale);
  return (
    <section
      aria-labelledby="profile-preview"
      className="rounded-lg border border-border-subtle bg-bg-surface p-5"
    >
      <h2 id="profile-preview" className="mb-3 text-body-small text-text-secondary">
        {t('preview')}
      </h2>
      <p className="text-heading-h3 text-text-primary">
        <bdi>{doctorNameOf(mine)}</bdi>
      </p>
      <p className="mt-1 text-body-default text-text-secondary">
        {specialty === '' ? t('noSpecialty') : <bdi>{specialty}</bdi>}
      </p>
      {mine.languages.length === 0 ? null : (
        <p className="mt-1 text-body-default text-text-secondary">
          {t('languages', {
            languages: new Intl.ListFormat(locale, { type: 'unit' }).format(
              mine.languages.map((code) => languageNameIn(locale, code)),
            ),
          })}
        </p>
      )}
    </section>
  );
}

/** What the person agrees to before the page lists their profile (BR-24, RT-88). */
function ConsentText({ version }: { readonly version: string }): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  return (
    <section aria-labelledby="profile-consent" className="flex flex-col gap-2">
      <h2 id="profile-consent" className="text-heading-h4 text-text-primary">
        {t('consentTitle')}
      </h2>
      <p className="text-body-default text-text-primary">{t('consentIntro')}</p>
      <ul className="list-disc ps-6 text-body-default text-text-primary">
        <li>{t('consentFields')}</li>
        <li>{t('consentPublic')}</li>
        <li>{t('consentWithdraw')}</li>
        <li>{t('consentCopies')}</li>
        <li>{t('consentAnyDoctor')}</li>
      </ul>
      <p className="text-body-small text-text-secondary">{t('consentVersion', { version })}</p>
    </section>
  );
}

/**
 * One's own public profile (M03 part 2b, BR-24): what the practice's page shows of it, whether it
 * shows it, and the consent, which only this person gives and withdraws, effective at once.
 */
export function PublicProfilePage(): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  const { practiceId } = useDesk();
  const queryClient = useQueryClient();
  const mine = useGetMyPublicProfile(practiceId, { query: { retry: false, gcTime: 0 } });
  const [news, setNews] = useState('');
  const newsRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (news !== '') newsRef.current?.focus();
  }, [news]);
  const decide = useDecideMyPublicProfile({
    mutation: {
      // In the hook: the buttons change with the answer.
      onSuccess: (answer, { data }) => {
        queryClient.setQueryData(getGetMyPublicProfileQueryKey(practiceId), answer);
        setNews(data.consent ? t('agreedNews') : t('withdrawnNews'));
      },
    },
  });
  const header = (
    <header className="mb-6">
      <h1 className="text-heading-h1 text-text-primary">{t('title')}</h1>
    </header>
  );
  if (mine.data === undefined) {
    return (
      <>
        {header}
        {isApiError(mine.error, 'NOT_FOUND') ? (
          <Alert className="flex gap-3 bg-bg-info-subtle">
            <Info aria-hidden className="size-5 shrink-0 text-icon-info" />
            <AlertDescription>{t('noProfile')}</AlertDescription>
          </Alert>
        ) : mine.isError ? (
          <FormError error={mine.error} />
        ) : (
          <p role="status" className="text-body-default text-text-secondary">
            {t('loading')}
          </p>
        )}
      </>
    );
  }
  const profile = mine.data;
  const listing = myListingOf(profile);
  const Icon =
    listing.state === 'LISTED' ? CircleCheck : listing.state === 'HIDDEN' ? EyeOff : Info;
  const agree = (): void => {
    // The version of the text this page shows, and the doctor it showed: a newer text on the server
    // or another doctor since then is refused, never agreed to unseen (the review of M03 part 2b).
    decide.mutate({
      practiceId,
      data: {
        consent: true,
        textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
        doctorId: profile.doctorId,
      },
    });
  };
  return (
    <>
      {header}
      <p
        ref={newsRef}
        role="status"
        tabIndex={-1}
        className="mb-4 text-body-default text-text-success outline-none empty:hidden"
      >
        {news}
      </p>
      <div className="flex max-w-prose flex-col gap-6">
        <Alert
          className={
            listing.state === 'LISTED'
              ? 'flex gap-3 bg-bg-success-subtle'
              : 'flex gap-3 bg-bg-info-subtle'
          }
        >
          <Icon aria-hidden className="size-5 shrink-0 text-icon-info" />
          <div>
            <AlertTitle>{t('listingTitle', { state: listing.state })}</AlertTitle>
            <AlertDescription>{t('listingBody', { state: listing.state })}</AlertDescription>
            {listing.renew ? <AlertDescription>{t('renew')}</AlertDescription> : null}
          </div>
        </Alert>
        <Preview mine={profile} />
        <ConsentText version={PUBLIC_PROFILE_CONSENT_VERSION} />
        <FormError error={decide.error} />
        <div className="flex flex-wrap items-center gap-3">
          {profile.consent === null || listing.renew ? (
            <Button isPending={decide.isPending} onPress={agree}>
              {profile.consent === null ? t('agree') : t('agreeAgain')}
            </Button>
          ) : null}
          {profile.consent === null ? null : (
            <Button
              variant="danger"
              isPending={decide.isPending}
              onPress={() => {
                decide.mutate({ practiceId, data: { consent: false, doctorId: profile.doctorId } });
              }}
            >
              {t('withdraw')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
