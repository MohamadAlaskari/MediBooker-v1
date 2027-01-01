'use client';

import {
  changePracticePageSettings,
  getGetPracticePageSettingsQueryKey,
  useGetPracticePageSettings,
  useListDoctorProfiles,
  useSetPracticePublication,
  type ApiFieldError,
  type PracticePageSettingsDto,
} from '@medibooker/api-client';
import { ChangePracticePageSettingsBody } from '@medibooker/api-client/zod';
import { isolate, type Locale } from '@medibooker/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Stethoscope } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { ToneAlert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { TextAreaField, TextField } from '@/components/ui/text-field';
import { initialsOf } from '@/lib/initials';
import { FormError } from '../../auth/form-parts';
import { textIn } from '../../portal/appointment-view';
import { can, useDesk, usePracticeFrame } from '../desk-context';
import { agreedPhotoOf, doctorNameOf, listingOf } from '../doctor-profile-view';
import { useInvalidatePractice } from '../setup-parts';
import { oneLine } from '../written-texts';
import { PageItems } from './page-items';
import { PracticePictures } from './practice-pictures';
import { SaveBar } from './save-bar';
import {
  LanguageTabs,
  OnlyFor,
  OpenPracticePage,
  PreviewPracticePage,
  SettingsCard,
  SettingsColumns,
  SettingsFrame,
  SettingsWaiting,
} from './settings-parts';
import {
  missingLinksOf,
  pageChangesOf,
  pageDraftOf,
  shownAddressOf,
  wrongLanguageOf,
  type LegalLink,
} from './settings-view';
import { useSettingsForm } from './use-settings-form';

/** As long as the API takes them. */
const TAGLINE_MAX = 160;
const ABOUT_MAX = 1200;
const DIRECTIONS_MAX = 500;
const LINK_MAX = 500;

/** The texts with a tab per language, by their fields. */
const TEXTS = /^(?:tagline|about|directions)\./u;

/** How long the button says that the address was copied. */
const COPIED_MS = 2000;

const SECTIONS = [
  { field: 'showServices', label: 'services' },
  { field: 'showOpeningHours', label: 'openingHours' },
  { field: 'showTeam', label: 'team' },
  { field: 'showDirections', label: 'directions' },
] as const;

/**
 * Whether the page is public, its address, and publishing it or taking it offline: at once and not
 * with the save bar, because it changes what everybody sees, so each asks first.
 */
function Publication({
  page,
  address,
  onIncomplete,
}: {
  readonly page: PracticePageSettingsDto;
  readonly address: string;
  /** A legal page that has to be there first is missing; answers what to do about it, if anything. */
  readonly onIncomplete: (missing: readonly LegalLink[]) => string;
}): ReactNode {
  const t = useTranslations('dashboard.page');
  const desk = useDesk();
  const { practiceId } = desk;
  // What everybody sees changes with it: practice management keeps it to itself (M03 part 3b).
  const mayPublish = can(desk, 'MANAGEMENT');
  const { refresh } = usePracticeFrame();
  const queryClient = useQueryClient();
  const invalidate = useInvalidatePractice();
  const [isOpen, setOpen] = useState(false);
  // For a screen reader what everyone else sees change; `todo` is for everybody.
  const [news, setNews] = useState('');
  const [todo, setTodo] = useState('');
  const [copies, setCopies] = useState(0);
  const [isCopied, setCopied] = useState(false);
  useEffect(() => {
    if (copies === 0) return undefined;
    const timer = setTimeout(() => {
      setCopied(false);
    }, COPIED_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copies]);
  const tell = (text: string, isTodo = false): void => {
    setNews(isTodo ? '' : text);
    setTodo(isTodo ? text : '');
  };
  const publishes = !page.published;
  const missing = missingLinksOf(page);
  const run = useSetPracticePublication({
    mutation: {
      // In the hook, as for the team's actions: the button changes with the answer.
      onSuccess: (saved) => {
        setOpen(false);
        queryClient.setQueryData(getGetPracticePageSettingsQueryKey(practiceId), saved);
        tell(saved.published ? t('publishedNews') : t('offlineNews'));
        void refresh();
      },
      onSettled: invalidate,
    },
  });
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setCopies((count) => count + 1);
      tell(t('copied'));
    } catch {
      tell(t('copyFailed'), true);
    }
  };
  return (
    <SettingsCard
      title={t('publicTitle')}
      description={publishes ? t('publicBodyLater') : t('publicBody')}
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge dot variant={page.published ? 'success' : 'neutral'}>
            {page.published ? t('public') : t('notPublic')}
          </Badge>
          <bdi dir="ltr" className="min-w-0 text-body-default wrap-anywhere text-text-primary">
            {shownAddressOf(address)}
          </bdi>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('copy')}
            onPress={() => {
              void copy();
            }}
          >
            {isCopied ? (
              <Check aria-hidden className="size-5 text-icon-success" />
            ) : (
              <Copy aria-hidden />
            )}
          </Button>
          {mayPublish ? (
            <DialogTrigger
              isOpen={isOpen}
              onOpenChange={(open) => {
                if (open && publishes && missing.length > 0) {
                  tell(onIncomplete(missing), true);
                  return;
                }
                setOpen(open);
                if (!open) run.reset();
              }}
            >
              <Button variant={publishes ? 'default' : 'outline'} className="tablet:ms-auto">
                {publishes ? t('publish') : t('takeOffline')}
              </Button>
              <DialogContent
                title={publishes ? t('publishTitle') : t('offlineTitle')}
                description={publishes ? t('publishBody') : t('offlineBody')}
                isDismissable={!run.isPending}
              >
                {(close) => (
                  <div className="flex flex-col gap-2">
                    <FormError error={run.error} />
                    <Button
                      size="large"
                      variant={publishes ? 'default' : 'danger'}
                      isPending={run.isPending}
                      onPress={() => {
                        run.mutate({ practiceId, data: { published: publishes } });
                      }}
                    >
                      {publishes ? t('publish') : t('takeOffline')}
                    </Button>
                    <Button
                      size="large"
                      variant="outline"
                      isDisabled={run.isPending}
                      onPress={close}
                    >
                      {publishes ? t('cancel') : t('offlineKeep')}
                    </Button>
                  </div>
                )}
              </DialogContent>
            </DialogTrigger>
          ) : null}
        </div>
        <p className="text-body-small text-text-secondary">
          {page.published ? t('publicHint') : t('notPublicHint')}
        </p>
        {mayPublish ? null : (
          <p className="text-body-small text-text-secondary">{t('onlyManagement')}</p>
        )}
        <p role="status" className="sr-only">
          {news}
        </p>
        <p role="status" className="text-body-small text-text-primary empty:hidden">
          {todo}
        </p>
      </div>
      {publishes && missing.length > 0 ? (
        <ToneAlert
          tone="warning"
          title={
            missing.length > 1
              ? t('needsBoth')
              : missing.includes('privacyPolicyUrl')
                ? t('needsPrivacy')
                : t('needsNotice')
          }
        >
          {missing.length > 1 ? t('needsBodyBoth') : t('needsBody')}
        </ToneAlert>
      ) : null}
    </SettingsCard>
  );
}

/** The doctors as the page lists them (BR-24): each agrees in their own profile, never here. */
function TeamOnPage({ isTeamShown }: { readonly isTeamShown: boolean }): ReactNode {
  const t = useTranslations('dashboard.page');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const profiles = useListDoctorProfiles(practiceId, { query: { retry: false } });
  return (
    <SettingsCard
      title={t('teamTitle')}
      description={t('teamBody')}
      action={
        <LinkButton variant="ghost" href={`/${locale}/dashboard/team`}>
          <Stethoscope aria-hidden data-icon="inline-start" />
          {t('openTeam')}
        </LinkButton>
      }
    >
      {profiles.data === undefined ? (
        <SettingsWaiting error={profiles.error} />
      ) : profiles.data.doctors.length === 0 ? (
        <p className="text-body-default text-text-secondary">{t('noDoctors')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {profiles.data.doctors.map((doctor) => {
            const specialty = textIn(doctor.specialty, locale);
            const isShown = isTeamShown && listingOf(doctor) === 'LISTED';
            return (
              <li key={doctor.id} className="flex items-center gap-3">
                <Avatar
                  initials={initialsOf(doctor.firstName, doctor.lastName, locale)}
                  photo={agreedPhotoOf(practiceId, doctor.photo)}
                />
                <span className="me-auto flex min-w-0 flex-col">
                  <span className="text-label-default wrap-anywhere text-text-primary">
                    <bdi>{doctorNameOf(doctor)}</bdi>
                  </span>
                  <span className="text-body-small text-text-secondary">
                    {specialty === ''
                      ? t('doctor')
                      : t('doctorWith', { specialty: isolate(specialty) })}
                  </span>
                </span>
                <Badge dot variant={isShown ? 'success' : 'neutral'}>
                  {isShown ? t('shown') : t('notShown')}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </SettingsCard>
  );
}

function PageForm({
  saved,
  address,
}: {
  readonly saved: PracticePageSettingsDto;
  readonly address: string;
}): ReactNode {
  const t = useTranslations('dashboard.page');
  const general = useTranslations('dashboard.general');
  const items = useTranslations('dashboard.pageItems');
  const locale = useLocale();
  const desk = useDesk();
  const { practiceId } = desk;
  const [tab, setTab] = useState<Locale>(locale);

  const messageOf = ({ field, code, params }: ApiFieldError): string | undefined => {
    if (/^(?:highlights|visitNotes)\[/u.test(field)) return items('wrong');
    if (code === 'TOO_LONG') return general('tooLong', { max: String(params?.max) });
    if (field === 'privacyPolicyUrl') {
      return code === 'REQUIRED' ? t('privacyPolicyHint') : t('linkInvalid');
    }
    if (field === 'legalNoticeUrl') {
      return code === 'REQUIRED' ? t('legalNoticeRequired') : t('linkInvalid');
    }
    return TEXTS.test(field) ? general('textInvalid') : undefined;
  };
  const { ref, draft, errors, change, refuse, submit, bar } = useSettingsForm({
    saved,
    queryKey: getGetPracticePageSettingsQueryKey(practiceId),
    draftOf: pageDraftOf,
    changesOf: pageChangesOf,
    schema: ChangePracticePageSettingsBody,
    send: (patch) => changePracticePageSettings(practiceId, patch),
    messageOf,
    onRefused: (found) => {
      const texts = Object.keys(found).filter((field) => TEXTS.test(field));
      const wrong = wrongLanguageOf(texts, tab, saved.locales);
      if (wrong !== undefined) setTab(wrong);
    },
  });
  const counterOf = (text: string | undefined, max: number): string =>
    t('counter', { count: String(text?.length ?? 0), max: String(max) });

  return (
    <form
      ref={ref}
      noValidate
      className="flex grow flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <SettingsColumns
        start={
          <>
            <Publication
              page={saved}
              address={address}
              onIncomplete={(missing) => {
                const empty = missing.filter((link) => draft[link].trim() === '');
                // Written already, but not saved.
                if (empty.length === 0) return t('saveFirst');
                refuse(Object.fromEntries(empty.map((link) => [link, t('linkInvalid')])));
                return '';
              }}
            />
            <SettingsCard title={t('shownTitle')} description={t('shownBody')}>
              <div
                role="group"
                aria-label={t('shownTitle')}
                className="grid grid-cols-1 gap-x-4 gap-y-1 tablet:grid-cols-2"
              >
                {SECTIONS.map(({ field, label }) => (
                  <Checkbox
                    key={field}
                    isSelected={draft[field]}
                    onChange={(isShown) => {
                      change({ [field]: isShown });
                    }}
                  >
                    {t(label)}
                  </Checkbox>
                ))}
              </div>
            </SettingsCard>
            <SettingsCard title={t('legalTitle')} description={t('legalBody')}>
              <TextField
                label={t('privacyPolicy')}
                hint={t('privacyPolicyHint')}
                type="url"
                inputMode="url"
                dir="ltr"
                value={draft.privacyPolicyUrl}
                onChange={(privacyPolicyUrl) => {
                  change({ privacyPolicyUrl }, 'privacyPolicyUrl');
                }}
                maxLength={LINK_MAX}
                autoComplete="off"
                error={errors.privacyPolicyUrl}
              />
              <TextField
                label={t('legalNotice')}
                hint={
                  saved.requiredLinks.includes('legalNoticeUrl')
                    ? t('legalNoticeRequired')
                    : t('legalNoticeOptional')
                }
                type="url"
                inputMode="url"
                dir="ltr"
                value={draft.legalNoticeUrl}
                onChange={(legalNoticeUrl) => {
                  change({ legalNoticeUrl }, 'legalNoticeUrl');
                }}
                maxLength={LINK_MAX}
                autoComplete="off"
                error={errors.legalNoticeUrl}
              />
            </SettingsCard>
            {/* The list of the doctors' accounts is practice management's (D17). */}
            {can(desk, 'MANAGEMENT') ? <TeamOnPage isTeamShown={draft.showTeam} /> : null}
            <PracticePictures />
          </>
        }
        end={
          <>
            <SettingsCard title={t('aboutTitle')} description={t('aboutBody')}>
              <LanguageTabs
                label={t('languages')}
                locales={saved.locales}
                selected={tab}
                onSelect={setTab}
              >
                {(language, text) => (
                  <>
                    <TextAreaField
                      {...text}
                      rows={2}
                      label={t('tagline')}
                      hint={t('taglineHint')}
                      counter={counterOf(draft.tagline[language], TAGLINE_MAX)}
                      value={draft.tagline[language] ?? ''}
                      onChange={(tagline) => {
                        change(
                          { tagline: { ...draft.tagline, [language]: oneLine(tagline) } },
                          `tagline.${language}`,
                        );
                      }}
                      maxLength={TAGLINE_MAX}
                      error={errors[`tagline.${language}`]}
                    />
                    <TextAreaField
                      {...text}
                      rows={6}
                      label={t('description')}
                      hint={t('descriptionHint')}
                      counter={counterOf(draft.about[language], ABOUT_MAX)}
                      value={draft.about[language] ?? ''}
                      onChange={(about) => {
                        change(
                          { about: { ...draft.about, [language]: about } },
                          `about.${language}`,
                        );
                      }}
                      maxLength={ABOUT_MAX}
                      error={errors[`about.${language}`]}
                    />
                  </>
                )}
              </LanguageTabs>
              <PageItems
                name="highlights"
                items={draft.highlights}
                locales={saved.locales}
                defaultLocale={saved.defaultLocale}
                errors={errors}
                onChange={(highlights) => {
                  change({ highlights }, 'highlights');
                }}
              />
            </SettingsCard>
            <SettingsCard title={t('visitTitle')} description={t('visitBody')}>
              <LanguageTabs
                label={t('languages')}
                locales={saved.locales}
                selected={tab}
                onSelect={setTab}
              >
                {(language, text) => (
                  <TextAreaField
                    {...text}
                    rows={3}
                    label={t('gettingHere')}
                    hint={t('directionsHint')}
                    counter={counterOf(draft.directions[language], DIRECTIONS_MAX)}
                    value={draft.directions[language] ?? ''}
                    onChange={(directions) => {
                      change(
                        { directions: { ...draft.directions, [language]: directions } },
                        `directions.${language}`,
                      );
                    }}
                    maxLength={DIRECTIONS_MAX}
                    error={errors[`directions.${language}`]}
                  />
                )}
              </LanguageTabs>
              <PageItems
                name="visitNotes"
                items={draft.visitNotes}
                locales={saved.locales}
                defaultLocale={saved.defaultLocale}
                errors={errors}
                onChange={(visitNotes) => {
                  change({ visitNotes }, 'visitNotes');
                }}
              />
            </SettingsCard>
          </>
        }
      />
      <SaveBar {...bar} />
    </form>
  );
}

/**
 * Settings – Practice page (W20, M01): whether the page is public, what it shows and says, its legal
 * pages, which doctors agreed to be on it, and its pictures (BR-22, BR-24).
 */
export function PageSettings({
  address,
}: {
  /** Where the page is: the installation's own domain. */
  readonly address: string;
}): ReactNode {
  const desk = useDesk();
  const { practiceId } = desk;
  const page = useGetPracticePageSettings(practiceId, {
    query: { enabled: can(desk, 'SETTINGS'), retry: false },
  });
  return (
    <OnlyFor capability="SETTINGS">
      <SettingsFrame
        current="page"
        action={
          <div className="flex flex-wrap gap-3">
            <PreviewPracticePage />
            {page.data?.published === true ? <OpenPracticePage /> : null}
          </div>
        }
      >
        {page.data === undefined ? (
          <SettingsWaiting error={page.error} />
        ) : (
          <PageForm saved={page.data} address={address} />
        )}
      </SettingsFrame>
    </OnlyFor>
  );
}
