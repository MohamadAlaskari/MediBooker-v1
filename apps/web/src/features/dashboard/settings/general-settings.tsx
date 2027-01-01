'use client';

import {
  changePracticeSettings,
  getGetPracticeSettingsQueryKey,
  useGetPracticeSettings,
  type ApiFieldError,
  type PracticeSettingsDto,
} from '@medibooker/api-client';
import { ChangePracticeSettingsBody } from '@medibooker/api-client/zod';
import { LOCALES, type Locale } from '@medibooker/i18n';
import { History } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { LinkButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { TextField } from '@/components/ui/text-field';
import { practiceFormat } from '@/lib/format';
import { leaveForGood } from '@/lib/leave-page';
import { can, useDesk } from '../desk-context';
import { languageName, weekdaysFrom } from '../setup-view';
import { SaveBar } from './save-bar';
import {
  Choice,
  LanguageTabs,
  OnlyFor,
  SettingsCard,
  SettingsColumns,
  SettingsFrame,
  SettingsWaiting,
} from './settings-parts';
import {
  DEADLINE_HOURS,
  generalChangesOf,
  generalDraftOf,
  HORIZON_DAYS,
  languagesAfter,
  NOTICE_MINUTES,
  optionsWith,
  PER_PATIENT,
  timeBefore,
  utcOffsetOf,
  weekendKeyOf,
  weekendOptionsWith,
  wrongLanguageOf,
} from './settings-view';
import { useSettingsForm } from './use-settings-form';

/** As long as the API takes them. */
const NAME_MAX = 120;
const ADDRESS_MAX = 200;
const PHONE_MAX = 30;
const EMAIL_MAX = 254;
const EXAMPLE_TIME = '14:30';
const MINUTES_PER_HOUR = 60;

function GeneralForm({
  saved,
  readAt,
}: {
  readonly saved: PracticeSettingsDto;
  /** When the settings were read: the instant whose offset from UTC the time zone shows. */
  readonly readAt: number;
}): ReactNode {
  const t = useTranslations('dashboard.general');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const [tab, setTab] = useState<Locale>(locale);

  const messageOf = ({ field, code, params }: ApiFieldError): string | undefined => {
    if (code === 'TOO_LONG') return t('tooLong', { max: String(params?.max) });
    if (field.startsWith('name.')) return code === 'REQUIRED' ? t('nameMissing') : t('nameInvalid');
    if (field.startsWith('address.')) return t('textInvalid');
    if (field === 'phone') return t('phoneInvalid');
    return field === 'email' ? t('emailInvalid') : undefined;
  };
  const { ref, draft, errors, change, submit, bar } = useSettingsForm({
    saved,
    queryKey: getGetPracticeSettingsQueryKey(practiceId),
    draftOf: generalDraftOf,
    changesOf: generalChangesOf,
    schema: ChangePracticeSettingsBody,
    send: (patch) => changePracticeSettings(practiceId, patch),
    messageOf,
    onRefused: (found) => {
      const wrong = wrongLanguageOf(Object.keys(found), tab, draft.supportedLocales);
      if (wrong !== undefined) setTab(wrong);
    },
    onSaved: ({ supportedLocales, defaultLocale }) => {
      // The practice does not offer the language of this page any more.
      if (supportedLocales.includes(locale)) return;
      leaveForGood(() => {
        window.location.replace(`/${defaultLocale}/dashboard/settings`);
      });
    },
  });

  // With the digits and the clock being chosen: the fields show what a choice looks like.
  const format = practiceFormat(locale, { ...draft, timeZone: saved.timeZone });
  const before = (minutes: number): string => {
    const time = timeBefore(minutes);
    if (time.key === 'untilStart') return t('untilStart');
    const { key, count } = time;
    return key === 'hoursBefore'
      ? t(key, { count, hours: format.number(count) })
      : t(key, { count, minutes: format.number(count) });
  };
  const weekends = weekendOptionsWith(draft.weekendDays);
  const example = (hourCycle: 'h12' | 'h23'): string =>
    practiceFormat(locale, { ...draft, hourCycle, timeZone: saved.timeZone }).clock(EXAMPLE_TIME);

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
            <SettingsCard title={t('clinicTitle')} description={t('clinicBody')}>
              <LanguageTabs
                label={t('languages')}
                locales={draft.supportedLocales}
                selected={tab}
                onSelect={setTab}
              >
                {(language, text) => (
                  <>
                    <TextField
                      {...text}
                      label={t('name')}
                      value={draft.name[language] ?? ''}
                      onChange={(name) => {
                        change({ name: { ...draft.name, [language]: name } }, `name.${language}`);
                      }}
                      maxLength={NAME_MAX}
                      autoComplete="off"
                      isRequired
                      error={errors[`name.${language}`]}
                    />
                    <TextField
                      {...text}
                      label={t('address')}
                      value={draft.address[language] ?? ''}
                      onChange={(address) => {
                        change(
                          { address: { ...draft.address, [language]: address } },
                          `address.${language}`,
                        );
                      }}
                      maxLength={ADDRESS_MAX}
                      autoComplete="off"
                      error={errors[`address.${language}`]}
                    />
                  </>
                )}
              </LanguageTabs>
              <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
                <TextField
                  label={t('phone')}
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  value={draft.phone}
                  onChange={(phone) => {
                    change({ phone }, 'phone');
                  }}
                  maxLength={PHONE_MAX}
                  autoComplete="off"
                  error={errors.phone}
                />
                <TextField
                  label={t('email')}
                  type="email"
                  inputMode="email"
                  dir="ltr"
                  value={draft.email}
                  onChange={(email) => {
                    change({ email }, 'email');
                  }}
                  maxLength={EMAIL_MAX}
                  autoComplete="off"
                  error={errors.email}
                />
              </div>
            </SettingsCard>
            <SettingsCard title={t('rulesTitle')} description={t('rulesBody')}>
              <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
                <Choice
                  label={t('horizon')}
                  value={draft.maxHorizonDays}
                  options={optionsWith(HORIZON_DAYS, draft.maxHorizonDays).map((count) => ({
                    value: count,
                    text: t('horizonDays', { count, days: format.number(count) }),
                  }))}
                  onChange={(maxHorizonDays) => {
                    change({ maxHorizonDays });
                  }}
                />
                <Choice
                  label={t('notice')}
                  value={draft.minLeadTimeMinutes}
                  options={optionsWith(NOTICE_MINUTES, draft.minLeadTimeMinutes).map((minutes) => ({
                    value: minutes,
                    text: before(minutes),
                  }))}
                  onChange={(minLeadTimeMinutes) => {
                    change({ minLeadTimeMinutes });
                  }}
                />
                <Choice
                  label={t('deadline')}
                  value={draft.cancellationDeadlineHours}
                  options={optionsWith(DEADLINE_HOURS, draft.cancellationDeadlineHours).map(
                    (hours) => ({ value: hours, text: before(hours * MINUTES_PER_HOUR) }),
                  )}
                  onChange={(cancellationDeadlineHours) => {
                    change({ cancellationDeadlineHours });
                  }}
                />
                <Choice
                  label={t('perPatient')}
                  hint={t('perPatientHint')}
                  value={draft.maxFutureAppointmentsPerPatient}
                  options={optionsWith(PER_PATIENT, draft.maxFutureAppointmentsPerPatient).map(
                    (count) => ({ value: count, text: format.number(count) }),
                  )}
                  onChange={(maxFutureAppointmentsPerPatient) => {
                    change({ maxFutureAppointmentsPerPatient });
                  }}
                />
              </div>
            </SettingsCard>
          </>
        }
        end={
          <>
            <SettingsCard title={t('languagesTitle')} description={t('languagesBody')}>
              <div
                role="group"
                aria-label={t('languagesTitle')}
                className="grid grid-cols-2 gap-x-4 tablet:grid-cols-3"
              >
                {LOCALES.map((language) => {
                  const isOffered = draft.supportedLocales.includes(language);
                  return (
                    <Checkbox
                      key={language}
                      isSelected={isOffered}
                      // A practice offers at least one language.
                      isDisabled={isOffered && draft.supportedLocales.length === 1}
                      onChange={(offered) => {
                        change(languagesAfter(draft, language, offered, LOCALES));
                      }}
                    >
                      <span lang={language}>{languageName(language)}</span>
                    </Checkbox>
                  );
                })}
              </div>
              <Choice
                label={t('defaultLanguage')}
                hint={t('defaultLanguageHint')}
                value={draft.defaultLocale}
                options={draft.supportedLocales.map((language) => ({
                  value: language,
                  text: languageName(language),
                }))}
                onChange={(defaultLocale) => {
                  change({ defaultLocale });
                }}
              />
            </SettingsCard>
            <SettingsCard title={t('regionTitle')} description={t('regionBody')}>
              <dl>
                <dt className="text-label-default text-text-primary">{t('timeZone')}</dt>
                <dd className="mt-1 text-body-default text-text-primary">
                  <bdi dir="ltr">{`${saved.timeZone} (${utcOffsetOf(saved.timeZone, readAt)})`}</bdi>
                </dd>
                <dd className="mt-1 text-body-small text-text-secondary">{t('timeZoneHint')}</dd>
              </dl>
              <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
                <Choice
                  label={t('weekStart')}
                  value={draft.weekStart}
                  options={weekdaysFrom(1).map((day) => ({
                    value: day,
                    text: format.weekday(day),
                  }))}
                  onChange={(weekStart) => {
                    change({ weekStart });
                  }}
                />
                <Choice
                  label={t('weekend')}
                  value={weekendKeyOf(draft.weekendDays)}
                  options={weekends.map(({ key, days }) => ({
                    value: key,
                    text:
                      days.length === 0
                        ? t('noWeekend')
                        : new Intl.ListFormat(locale, { type: 'conjunction' }).format(
                            days.map((day) => format.weekday(day)),
                          ),
                  }))}
                  onChange={(chosen) => {
                    const weekend = weekends.find(({ key }) => key === chosen);
                    if (weekend !== undefined) change({ weekendDays: weekend.days });
                  }}
                />
                <Choice
                  label={t('hourCycle')}
                  value={draft.hourCycle}
                  options={[
                    { value: 'h23', text: t('hours24', { example: example('h23') }) },
                    { value: 'h12', text: t('hours12', { example: example('h12') }) },
                  ]}
                  onChange={(hourCycle) => {
                    change({ hourCycle });
                  }}
                />
                <Choice
                  label={t('digits')}
                  value={draft.numberingSystem}
                  options={[
                    { value: 'latn', text: t('digitsLatn') },
                    { value: 'arab', text: t('digitsArab') },
                  ]}
                  onChange={(numberingSystem) => {
                    change({ numberingSystem });
                  }}
                />
              </div>
            </SettingsCard>
          </>
        }
      />
      <SaveBar {...bar} />
    </form>
  );
}

/** To W18, which is no page of the settings: it changes nothing. */
function OpenAuditLog(): ReactNode {
  const t = useTranslations('dashboard.auditLog');
  const locale = useLocale();
  return (
    <LinkButton variant="outline" href={`/${locale}/dashboard/settings/audit-log`}>
      <History aria-hidden data-icon="inline-start" />
      {t('title')}
    </LinkButton>
  );
}

/**
 * Settings – General (W17, M01): who the practice is, in each of its languages, what patients may
 * book online (BR-02 to BR-04), the languages it offers and how it writes dates and times.
 */
export function GeneralSettings(): ReactNode {
  const desk = useDesk();
  const { practiceId } = desk;
  const settings = useGetPracticeSettings(practiceId, {
    query: { enabled: can(desk, 'SETTINGS'), retry: false },
  });
  return (
    <OnlyFor capability="SETTINGS">
      <SettingsFrame current="general" action={can(desk, 'MANAGEMENT') ? <OpenAuditLog /> : null}>
        {settings.data === undefined ? (
          <SettingsWaiting error={settings.error} />
        ) : (
          <GeneralForm saved={settings.data} readAt={settings.dataUpdatedAt} />
        )}
      </SettingsFrame>
    </OnlyFor>
  );
}
