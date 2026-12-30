'use client';

import {
  getGetMyPublicProfileQueryKey,
  isApiError,
  replaceMyPage,
  useDecideMyPublicProfile,
  useGetMyPublicProfile,
  type DoctorPageDto,
  type DoctorPageState,
  type MyPublicProfileDto,
} from '@medibooker/api-client';
import { getDirection, isolate, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { ToneAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { initialsOf } from '@/lib/initials';
import { cn } from '@/lib/utils';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { DoctorPageForm } from './doctor-page-form';
import { doctorPageIn, doctorPageTextsOf } from './doctor-page-view';
import { agreedPhotoOf, doctorNameOf, languageNameIn, myListingOf } from './doctor-profile-view';
import { MyPhoto } from './my-photo';
import { languageName } from './setup-view';
import { untranslatedIn, writtenLanguagesOf } from './written-texts';

const CARD = 'rounded-lg border border-border-subtle bg-bg-surface p-5';
const PART_TITLE = 'text-label-default text-text-primary';

/** One's specialty, in every language it is written in: to agree is to agree to each of them. */
function Specialty({ mine }: { readonly mine: MyPublicProfileDto }): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  const locale = useLocale();
  const { defaultLocale, locales, specialty } = mine;
  const [first, ...others] = writtenLanguagesOf([specialty], [locale, defaultLocale, ...locales]);
  const text = 'mt-1 text-body-default wrap-anywhere text-text-secondary';
  if (first === undefined) return <p className={text}>{t('noSpecialty')}</p>;
  if (others.length === 0) {
    return (
      <p className={text}>
        <bdi lang={first}>{specialty[first]}</bdi>
      </p>
    );
  }
  return (
    <dl className={cn(text, 'grid grid-cols-[auto_1fr] gap-x-3')}>
      {[first, ...others].map((language) => (
        <Fragment key={language}>
          <dt className="text-text-tertiary">
            <bdi lang={language}>{languageName(language)}</bdi>
          </dt>
          <dd>
            <bdi lang={language}>{specialty[language]}</bdi>
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** What the practice's page would show of one's profile: photo, name, specialty, languages. */
function Preview({ mine }: { readonly mine: MyPublicProfileDto }): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  const locale = useLocale();
  const { practiceId } = useDesk();
  return (
    <section aria-labelledby="profile-preview" className={CARD}>
      <h2 id="profile-preview" className="mb-3 text-body-small text-text-secondary">
        {t('preview')}
      </h2>
      <div className="flex items-start gap-4">
        <Avatar
          size="large"
          initials={initialsOf(mine.firstName, mine.lastName, locale)}
          photo={agreedPhotoOf(practiceId, mine.photo)}
        />
        <div className="min-w-0">
          <p className="text-heading-h3 wrap-anywhere text-text-primary">
            <bdi>{doctorNameOf(mine)}</bdi>
          </p>
          <Specialty mine={mine} />
          {mine.languages.length === 0 ? null : (
            <p className="mt-1 text-body-default text-text-secondary">
              {t('languages', {
                languages: new Intl.ListFormat(locale, { type: 'unit' }).format(
                  mine.languages.map((code) => languageNameIn(locale, code)),
                ),
              })}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** The page in one language, as its readers see it there: also what is not translated yet. */
function WordsIn({
  page,
  language,
  defaultLocale,
  isNamed,
  isOffered,
}: {
  readonly page: DoctorPageDto;
  readonly language: string;
  readonly defaultLocale: string;
  readonly isNamed: boolean;
  readonly isOffered: boolean;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPage');
  const locale = useLocale();
  const { about, focusAreas, career } = doctorPageIn(page, language, defaultLocale);
  const hasPeriods = career.some(({ period }) => period !== null);
  const Part = isNamed ? 'h4' : 'h3';
  const direction = getDirection(language);
  return (
    // From the side its language is read from; the titles stay in the language of the dashboard.
    <div
      dir={direction}
      className="flex flex-col gap-4 not-first:border-t not-first:border-border-subtle not-first:pt-5"
    >
      {isNamed ? (
        <div>
          <h3 lang={language} className="text-label-large text-text-primary">
            {languageName(language)}
          </h3>
          {isOffered ? null : (
            <p
              dir={getDirection(locale)}
              className={cn(
                'mt-1 text-body-small text-text-secondary',
                direction !== getDirection(locale) && 'text-end',
              )}
            >
              {t('notOffered')}
            </p>
          )}
        </div>
      ) : null}
      {about === undefined ? null : (
        <p
          lang={about.language}
          dir="auto"
          className="text-start text-body-default wrap-anywhere whitespace-pre-line text-text-primary"
        >
          {about.text}
        </p>
      )}
      {focusAreas.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <Part className={PART_TITLE}>{t('focusAreas')}</Part>
          <ul className="flex flex-wrap gap-2">
            {focusAreas.map((area, index) => (
              <li
                // The entries of one answer: they never change their order here.
                key={index}
                lang={area.language}
                dir="auto"
                className="rounded-full bg-bg-brand-subtle px-3 py-1 text-label-default wrap-anywhere text-text-brand"
              >
                {area.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      {career.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <Part className={PART_TITLE}>{t('career')}</Part>
          <ol className="flex flex-col gap-2">
            {career.map(({ period, title }, index) => (
              <li key={index} className="flex flex-col gap-x-4 text-body-default tablet:flex-row">
                {/* In a column of their own, as the public page shows them. */}
                {hasPeriods ? (
                  <span
                    className={cn(
                      'shrink-0 tabular-times text-text-brand tablet:w-[8rem]',
                      period === null && 'max-tablet:hidden',
                    )}
                  >
                    {period}
                  </span>
                ) : null}
                <span
                  lang={title.language}
                  dir="auto"
                  className="min-w-0 flex-1 text-start wrap-anywhere text-text-primary"
                >
                  {title.text}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/**
 * Every word of the page, in every language it is written in, one below the other: a yes counts for
 * all of them, so none may stay behind a tab or unsaid (the security review of M01 part 2).
 */
function PageWords({ mine }: { readonly mine: MyPublicProfileDto }): ReactNode {
  const locale = useLocale();
  const { defaultLocale, locales, page } = mine;
  const languages = writtenLanguagesOf(doctorPageTextsOf(page), [
    locale,
    defaultLocale,
    ...locales,
  ]);
  return (
    <div className="flex flex-col gap-5">
      {languages.map((language) => (
        <WordsIn
          key={language}
          page={page}
          language={language}
          defaultLocale={defaultLocale}
          isNamed={languages.length > 1 || locales.length > 1}
          isOffered={locales.includes(language)}
        />
      ))}
    </div>
  );
}

const PAGE_BADGE: Readonly<Record<DoctorPageState, 'success' | 'neutral' | 'warning'>> = {
  NONE: 'neutral',
  WAITING: 'warning',
  AGREED: 'success',
};

/**
 * The page about oneself (M01 part 2, BR-24): what it says, writing it, and agreeing to it when
 * somebody else changed it. Without a consent to the profile nobody sees it, whoever wrote it.
 */
function OwnPage({
  mine,
  isPending,
  onAgree,
  onSaved,
}: {
  readonly mine: MyPublicProfileDto;
  readonly isPending: boolean;
  readonly onAgree: () => void;
  readonly onSaved: (saved: DoctorPageDto) => void;
}): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  const form = useTranslations('dashboard.doctorPage');
  const items = useTranslations('dashboard.pageItems');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const [isOpen, setOpen] = useState(false);
  const [isTouched, setTouched] = useState(false);
  const { consent, defaultLocale, locales, page } = mine;
  const { renew } = myListingOf(mine);
  const isWritten = page.state !== 'NONE';
  const untranslated = untranslatedIn(doctorPageTextsOf(page), locales);
  return (
    <section aria-labelledby="profile-page" className={`${CARD} flex flex-col gap-4`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="profile-page" className="text-heading-h3 text-text-primary">
          {t('page')}
        </h2>
        <Badge dot variant={PAGE_BADGE[page.state]}>
          {t('pageState', { state: page.state })}
        </Badge>
        <DialogTrigger
          isOpen={isOpen}
          onOpenChange={(open) => {
            setOpen(open);
            setTouched(false);
          }}
        >
          <Button variant="outline" className="tablet:ms-auto">
            <Pencil aria-hidden data-icon="inline-start" />
            {isWritten ? t('pageEdit') : t('pageWrite')}
          </Button>
          <DialogContent
            title={form('myTitle')}
            // Their own words need no second yes, once they agreed to the text that applies now, and
            // while nothing of somebody else waits for one on the same page.
            description={
              consent === null || renew
                ? form('myBodyLater')
                : page.state === 'WAITING'
                  ? form('myBodyWaiting')
                  : form('myBodyPublic')
            }
            size="medium"
            isDismissable={!isTouched}
          >
            {(close) => (
              <DoctorPageForm
                page={page}
                locales={locales}
                defaultLocale={defaultLocale}
                save={(input) => replaceMyPage(practiceId, input)}
                onTouched={() => {
                  setTouched(true);
                }}
                onCancel={close}
                onSaved={(saved) => {
                  close();
                  onSaved(saved);
                }}
              />
            )}
          </DialogContent>
        </DialogTrigger>
      </div>
      {isWritten ? (
        <PageWords mine={mine} />
      ) : (
        <p className="text-body-default text-text-secondary">{t('pageNone')}</p>
      )}
      {untranslated.length === 0 ? null : (
        <p className="text-body-small text-text-warning">
          {items('notTranslated', {
            languages: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
              untranslated.map((code) => isolate(languageName(code))),
            ),
          })}
        </p>
      )}
      {page.state !== 'WAITING' ? null : consent === null ? (
        <p className="text-body-small text-text-secondary">{t('pageLater')}</p>
      ) : renew ? null : (
        <div className="flex flex-col items-start gap-3 rounded-md bg-bg-warning-subtle p-4">
          <p className="text-body-default text-text-primary">{t('pageChanged')}</p>
          <Button isPending={isPending} onPress={onAgree}>
            {t('pageAgree')}
          </Button>
        </div>
      )}
    </section>
  );
}

/** What the person agrees to before the page lists their profile (BR-24, RT-88). */
function ConsentText({
  version,
  isGiven,
}: {
  readonly version: string;
  readonly isGiven: boolean;
}): ReactNode {
  const t = useTranslations('dashboard.publicProfile');
  return (
    <section aria-labelledby="profile-consent" className="flex flex-col gap-2">
      <h2 id="profile-consent" className="text-heading-h3 text-text-primary">
        {isGiven ? t('consentGivenTitle') : t('consentTitle')}
      </h2>
      <p className="text-body-default text-text-primary">{t('consentIntro')}</p>
      <ul className="list-disc ps-6 text-body-default text-text-primary">
        <li>{t('consentFields')}</li>
        <li>{t('consentCorrections')}</li>
        <li>{t('consentPage')}</li>
        <li>{t('consentPageChange')}</li>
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
 * One's own public profile (M03 part 2b, BR-24): what the practice's page shows of it, the photo and
 * the page about oneself (M01), whether they are public, and the consents, which only this person
 * gives and withdraws, effective at once.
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
          <ToneAlert>{t('noProfile')}</ToneAlert>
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
  const show = (change: Partial<MyPublicProfileDto>, said: string): void => {
    queryClient.setQueryData<MyPublicProfileDto>(
      getGetMyPublicProfileQueryKey(practiceId),
      (current) => (current === undefined ? undefined : { ...current, ...change }),
    );
    setNews(said);
  };
  const agree = (): void => {
    // The version of the text this page shows, the doctor and the words about them it showed: a
    // newer text on the server, another doctor or other words since then are refused, never agreed
    // to unseen (the review of M03 part 2b).
    decide.mutate({
      practiceId,
      data: {
        consent: true,
        textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
        doctorId: profile.doctorId,
        pageRevision: profile.page.revision,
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
        <ToneAlert
          tone={listing.renew ? 'warning' : listing.state === 'LISTED' ? 'success' : 'info'}
          title={t('listingTitle', { state: listing.state })}
        >
          {t('listingBody', { state: listing.state })}
          {listing.renew ? <p className="mt-1">{t('renew')}</p> : null}
        </ToneAlert>
        <Preview mine={profile} />
        <MyPhoto
          mine={profile}
          onChanged={(photo, said) => {
            show({ photo }, said);
          }}
        />
        <OwnPage
          mine={profile}
          isPending={decide.isPending}
          onAgree={agree}
          onSaved={(page) => {
            show({ page }, t('pageNews'));
          }}
        />
        <ConsentText
          version={PUBLIC_PROFILE_CONSENT_VERSION}
          isGiven={profile.consent !== null && !listing.renew}
        />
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
