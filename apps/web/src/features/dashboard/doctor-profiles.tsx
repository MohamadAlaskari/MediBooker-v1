'use client';

import {
  isApiError,
  replaceDoctorPage,
  updateDoctorProfile,
  useCreateDoctorProfile,
  useGetDoctorPage,
  useUpdateDoctorProfile,
  type DoctorProfileDto,
  type DoctorProfilesDto,
  type TeamDto,
} from '@medibooker/api-client';
import { getDirection, isLocale, isolate } from '@medibooker/i18n';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, FileUser, Pencil, UserPlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { ToneAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { TextField } from '@/components/ui/text-field';
import { textIn } from '../portal/appointment-view';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { DoctorPageForm } from './doctor-page-form';
import { DoctorPhotoButton } from './doctor-photo';
import {
  doctorNameOf,
  fieldsOf,
  languageNameIn,
  languagesOffered,
  listingOf,
  missingOf,
  profileInputOf,
  type Listing,
  type ProfileFields,
} from './doctor-profile-view';
import { languageName } from './setup-view';
import { useAfterTeamChange } from './team-queries';

const HEADER = 'px-5 py-3 text-start text-label-small text-text-secondary';
/** The limits of the API's DTO (doctor-profile.rules.ts). */
const TITLE_MAX = 30;
const NAME_MAX = 60;
const SPECIALTY_MAX = 80;

const LISTING_BADGE: Readonly<Record<Listing, 'success' | 'neutral' | 'warning'>> = {
  LISTED: 'success',
  NO_CONSENT: 'neutral',
  HIDDEN: 'warning',
};

/**
 * A doctor's profile as practice management keeps it (M03 part 2b): the title, the names, the
 * specialty in each language of the practice and the languages spoken. Nothing here consents for
 * the doctor (BR-24).
 */
function ProfileForm({
  profile,
  locales,
  onCancel,
  onSaved,
}: {
  readonly profile: DoctorProfileDto | undefined;
  readonly locales: readonly string[];
  readonly onCancel: () => void;
  readonly onSaved: (saved: DoctorProfileDto) => void;
}): ReactNode {
  const t = useTranslations('dashboard.profileForm');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const create = useCreateDoctorProfile({ mutation: { onSettled: afterChange } });
  const update = useUpdateDoctorProfile({ mutation: { onSettled: afterChange } });
  const [fields, setFields] = useState<ProfileFields>(() => fieldsOf(profile));
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const pending = create.isPending || update.isPending;
  const error = create.error ?? update.error;

  const messageOf = (code: string, max: number): string =>
    code === 'REQUIRED'
      ? t('required')
      : code === 'TOO_LONG'
        ? t('tooLong', { max: new Intl.NumberFormat(locale).format(max) })
        : t('invalid');
  const refused = (failure: unknown): void => {
    if (!isApiError(failure)) return;
    const found: Record<string, string> = {};
    for (const { field, code } of failure.fieldErrors) {
      if (field === 'title') found[field] = messageOf(code, TITLE_MAX);
      else if (field === 'firstName' || field === 'lastName') {
        found[field] = messageOf(code, NAME_MAX);
      } else if (field.startsWith('specialty.')) found[field] = messageOf(code, SPECIALTY_MAX);
    }
    setErrors(found);
  };
  const change = (next: Partial<ProfileFields>): void => {
    setFields({ ...fields, ...next });
    setErrors({});
    create.reset();
    update.reset();
  };
  const toggle = (code: string, on: boolean): void => {
    const languages = on
      ? languagesOffered(fields.languages).filter(
          (offered) => offered === code || fields.languages.includes(offered),
        )
      : fields.languages.filter((spoken) => spoken !== code);
    change({ languages });
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const missing = missingOf(fields);
        if (missing.length > 0) {
          setErrors(Object.fromEntries(missing.map((name) => [name, t('required')])));
          return;
        }
        const data = profileInputOf(fields, locales);
        if (profile === undefined) {
          create.mutate({ practiceId, data }, { onSuccess: onSaved, onError: refused });
        } else {
          update.mutate(
            { practiceId, doctorId: profile.id, data },
            { onSuccess: onSaved, onError: refused },
          );
        }
      }}
    >
      <FormError error={error} fields={Object.keys(errors)} />
      <TextField
        label={t('title')}
        hint={t('titleHint')}
        value={fields.title}
        onChange={(title) => {
          change({ title });
        }}
        maxLength={TITLE_MAX}
        autoComplete="off"
        error={errors.title}
      />
      <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
        <TextField
          label={t('firstName')}
          value={fields.firstName}
          onChange={(firstName) => {
            change({ firstName });
          }}
          maxLength={NAME_MAX}
          autoComplete="off"
          isRequired
          error={errors.firstName}
        />
        <TextField
          label={t('lastName')}
          value={fields.lastName}
          onChange={(lastName) => {
            change({ lastName });
          }}
          maxLength={NAME_MAX}
          autoComplete="off"
          isRequired
          error={errors.lastName}
        />
      </div>
      {locales.map((code) => {
        const dir = isLocale(code) ? getDirection(code) : undefined;
        return (
          <TextField
            key={code}
            label={t('specialty', { language: languageName(code) })}
            value={fields.specialty[code] ?? ''}
            onChange={(text) => {
              change({ specialty: { ...fields.specialty, [code]: text } });
            }}
            maxLength={SPECIALTY_MAX}
            autoComplete="off"
            lang={code}
            {...(dir === undefined ? {} : { dir })}
            error={errors[`specialty.${code}`]}
          />
        );
      })}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-label-default text-text-primary">{t('languages')}</legend>
        <div className="grid grid-cols-2 gap-2 tablet:grid-cols-3">
          {languagesOffered(fields.languages).map((code) => (
            <Checkbox
              key={code}
              isSelected={fields.languages.includes(code)}
              onChange={(on) => {
                toggle(code, on);
              }}
            >
              {languageNameIn(locale, code)}
            </Checkbox>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button variant="outline" isDisabled={pending} onPress={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" isPending={pending}>
          {profile === undefined ? t('add') : t('save')}
        </Button>
      </div>
    </form>
  );
}

function ProfileDialog({
  profile,
  locales,
  onDone,
}: {
  readonly profile?: DoctorProfileDto;
  readonly locales: readonly string[];
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.profiles');
  const form = useTranslations('dashboard.profileForm');
  const [isOpen, setOpen] = useState(false);
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
      {profile === undefined ? (
        <Button>
          <UserPlus aria-hidden data-icon="inline-start" />
          {t('add')}
        </Button>
      ) : (
        <Button variant="ghost">
          <Pencil aria-hidden data-icon="inline-start" />
          {t('edit')}
        </Button>
      )}
      <DialogContent
        title={
          profile === undefined
            ? form('addTitle')
            : form('editTitle', { name: isolate(doctorNameOf(profile)) })
        }
        description={form('description')}
        size="medium"
      >
        {(close) => (
          <ProfileForm
            profile={profile}
            locales={locales}
            onCancel={close}
            onSaved={(saved) => {
              close();
              const name = isolate(doctorNameOf(saved));
              onDone(profile === undefined ? t('addedNews', { name }) : t('savedNews', { name }));
            }}
          />
        )}
      </DialogContent>
    </DialogTrigger>
  );
}

/**
 * The page about a doctor as practice management writes it (M01 part 2). It is read when the dialog
 * opens, and what is saved waits until the doctor agrees to it (BR-24).
 */
function OwnPageEditor({
  profile,
  list,
  onTouched,
  onCancel,
  onDone,
}: {
  readonly profile: DoctorProfileDto;
  readonly list: DoctorProfilesDto;
  readonly onTouched: () => void;
  readonly onCancel: () => void;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPage');
  const profiles = useTranslations('dashboard.profiles');
  const { practiceId } = useDesk();
  const page = useGetDoctorPage(practiceId, profile.id, { query: { retry: false, gcTime: 0 } });
  if (page.data === undefined) {
    return page.isError ? (
      <FormError error={page.error} />
    ) : (
      <p role="status" className="text-body-default text-text-secondary">
        {t('loading')}
      </p>
    );
  }
  return (
    <DoctorPageForm
      page={page.data}
      locales={list.locales}
      defaultLocale={list.defaultLocale}
      save={(input) => replaceDoctorPage(practiceId, profile.id, input)}
      onTouched={onTouched}
      onCancel={onCancel}
      onSaved={({ state }) => {
        const name = isolate(doctorNameOf(profile));
        onDone(
          state === 'NONE'
            ? profiles('ownPageGoneNews', { name })
            : profiles('ownPageNews', { name }),
        );
      }}
    />
  );
}

function OwnPageDialog({
  profile,
  list,
  onDone,
}: {
  readonly profile: DoctorProfileDto;
  readonly list: DoctorProfilesDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPage');
  const profiles = useTranslations('dashboard.profiles');
  const [isOpen, setOpen] = useState(false);
  const [isTouched, setTouched] = useState(false);
  return (
    <DialogTrigger
      isOpen={isOpen}
      onOpenChange={(open) => {
        setOpen(open);
        setTouched(false);
      }}
    >
      <Button variant="ghost">
        <FileUser aria-hidden data-icon="inline-start" />
        {profiles('ownPage')}
      </Button>
      <DialogContent
        title={t('title', { name: isolate(doctorNameOf(profile)) })}
        description={t('body')}
        size="medium"
        isDismissable={!isTouched}
      >
        {(close) => (
          <OwnPageEditor
            profile={profile}
            list={list}
            onTouched={() => {
              setTouched(true);
            }}
            onCancel={close}
            onDone={(news) => {
              close();
              onDone(news);
            }}
          />
        )}
      </DialogContent>
    </DialogTrigger>
  );
}

/** Hiding a profile from the page, or showing it again: each asks first. */
function VisibilityAction({
  profile,
  onDone,
}: {
  readonly profile: DoctorProfileDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.profiles');
  const confirm = useTranslations('dashboard.profileConfirm');
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const [isOpen, setOpen] = useState(false);
  const hide = !profile.hidden;
  const name = isolate(doctorNameOf(profile));
  const run = useMutation({
    mutationFn: () => updateDoctorProfile(practiceId, profile.id, { hidden: hide }),
    // In the hook, as for the team's actions: the row's button changes with the answer.
    onSuccess: () => {
      setOpen(false);
      onDone(hide ? t('hiddenNews', { name }) : t('shownNews', { name }));
    },
    onSettled: afterChange,
  });
  const Icon = hide ? EyeOff : Eye;
  return (
    <DialogTrigger
      isOpen={isOpen}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open) run.reset();
      }}
    >
      <Button variant="ghost">
        <Icon aria-hidden data-icon="inline-start" />
        {hide ? t('hide') : t('show')}
      </Button>
      <DialogContent
        title={confirm(hide ? 'hideTitle' : 'showTitle', { name })}
        description={confirm(hide ? 'hideBody' : 'showBody')}
        isDismissable={!run.isPending}
      >
        {(close) => (
          <div className="flex flex-col gap-4">
            <FormError error={run.error} />
            <div className="flex flex-wrap items-center justify-end gap-3">
              <Button variant="outline" isDisabled={run.isPending} onPress={close}>
                {confirm('cancel')}
              </Button>
              <Button
                variant={hide ? 'danger' : 'default'}
                isPending={run.isPending}
                onPress={() => {
                  run.mutate();
                }}
              >
                {hide ? t('hide') : t('show')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </DialogTrigger>
  );
}

function ProfileRow({
  profile,
  list,
  team,
  onDone,
}: {
  readonly profile: DoctorProfileDto;
  readonly list: DoctorProfilesDto;
  readonly team: TeamDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.profiles');
  const locale = useLocale();
  const account = team.members.find(({ id }) => id === profile.membershipId);
  const specialty = textIn(profile.specialty, locale);
  const languages = new Intl.ListFormat(locale, { type: 'unit' }).format(
    profile.languages.map((code) => languageNameIn(locale, code)),
  );
  const about = [specialty === '' ? '' : isolate(specialty), languages]
    .filter((part) => part !== '')
    .join(' · ');
  const listing = listingOf(profile);
  return (
    <tr className="border-t border-border-subtle align-middle">
      <th scope="row" className="px-5 py-4 text-start font-normal">
        <div className="flex items-center gap-3">
          <DoctorPhotoButton profile={profile} list={list} />
          <div className="min-w-0">
            <bdi className="text-label-default text-text-primary">{doctorNameOf(profile)}</bdi>
            {about === '' ? null : (
              <p className="mt-1 text-body-small text-text-secondary">{about}</p>
            )}
          </div>
        </div>
      </th>
      <td className="px-5 py-4 text-body-default">
        {account === undefined ? (
          <span className="text-text-secondary">{t('noAccount')}</span>
        ) : (
          <span dir="ltr" className="text-text-primary">
            {account.email}
          </span>
        )}
      </td>
      <td className="px-5 py-4">
        <Badge variant={LISTING_BADGE[listing]}>{t('listing', { listing })}</Badge>
        <p className="mt-1 text-body-small text-text-secondary">
          {t('ownPageState', { state: profile.page })}
        </p>
        <p className="mt-1 text-body-small text-text-secondary">
          {t('photoState', { state: profile.photo.state })}
        </p>
      </td>
      <td className="px-5 py-4">
        <div className="flex justify-end gap-1">
          <ProfileDialog profile={profile} locales={list.locales} onDone={onDone} />
          <OwnPageDialog profile={profile} list={list} onDone={onDone} />
          <VisibilityAction profile={profile} onDone={onDone} />
        </div>
      </td>
    </tr>
  );
}

/**
 * The doctors' profiles on the team page (W15, M03 part 2b): every doctor, the account linked to
 * it, whether the page lists it, and adding, correcting and hiding one; and the page about each and
 * the photo (M01), which wait for the doctor's agreement.
 */
export function DoctorProfilesPanel({
  list,
  team,
  onDone,
}: {
  readonly list: DoctorProfilesDto;
  readonly team: TeamDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.profiles');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <ToneAlert title={t('consentHintTitle')} className="max-w-prose">
          {t('consentHintBody')}
        </ToneAlert>
        <ProfileDialog locales={list.locales} onDone={onDone} />
      </div>
      <section
        aria-label={t('table')}
        className="relative overflow-x-auto rounded-lg border border-border-subtle bg-bg-surface"
      >
        {list.doctors.length === 0 ? (
          <p className="p-4 text-body-default text-text-secondary">{t('empty')}</p>
        ) : (
          <table className="w-full min-w-[60rem] text-start">
            <caption className="sr-only">{t('table')}</caption>
            <thead className="bg-bg-subtle">
              <tr>
                <th scope="col" className={HEADER}>
                  {t('name')}
                </th>
                <th scope="col" className={HEADER}>
                  {t('account')}
                </th>
                <th scope="col" className={HEADER}>
                  {t('page')}
                </th>
                <th scope="col" className={HEADER}>
                  <span className="sr-only">{t('edit')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.doctors.map((profile) => (
                <ProfileRow
                  key={profile.id}
                  profile={profile}
                  list={list}
                  team={team}
                  onDone={onDone}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
