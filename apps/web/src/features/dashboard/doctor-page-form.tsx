'use client';

import {
  isApiError,
  type ApiFieldError,
  type DoctorPageDto,
  type DoctorPageInputDto,
} from '@medibooker/api-client';
import { ReplaceDoctorPageBody } from '@medibooker/api-client/zod';
import { isLocale, isolate, type Direction, type Locale } from '@medibooker/i18n';
import { useMutation } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { TextAreaField, TextField } from '@/components/ui/text-field';
import { FormError } from '../auth/form-parts';
import {
  doctorPageDraftOf,
  doctorPageInputOf,
  doctorPageTextsOf,
  missingTextsOf,
  withoutEmptyRows,
  type AreaDraft,
  type DoctorPageDraft,
  type StepDraft,
} from './doctor-page-view';
import { MoveButtons, movePlaces, useFocusAfterChange } from './list-focus';
import { LanguageTabs } from './settings/settings-parts';
import { refusalOf, wrongLanguageOf } from './settings/settings-view';
import { counter } from './setup-parts';
import { languageName } from './setup-view';
import { useAfterTeamChange } from './team-queries';
import { moved, readIn, writtenLanguagesOf, type Texts } from './written-texts';

/** As long as the API takes them, and as many as a page holds (doctor-page.rules.ts). */
const ABOUT_MAX = 1500;
const FOCUS_AREAS_MAX = 8;
const FOCUS_AREA_MAX = 60;
const CAREER_MAX = 10;
const STEP_MAX = 120;
const YEARS_MAX = 20;

const LEGEND = 'text-label-large text-text-primary';
/** Level with the field beside it, below the field's label. */
const BESIDE_FIELD = 'mt-[calc(var(--text-label-default--line-height)+var(--spacing-2))]';

/** What the fields of one language need. */
interface LanguageOfFields {
  readonly language: Locale;
  readonly text: { readonly lang: Locale; readonly dir: Direction };
  readonly defaultLocale: string;
  /** What is wrong, by the API's name of the field. */
  readonly errors: Readonly<Record<string, string>>;
}

/** What an entry says in the default language, below a field of another one: what to translate. */
function useOriginal(): (
  texts: Texts,
  language: string,
  defaultLocale: string,
) => string | undefined {
  const t = useTranslations('dashboard.doctorPage');
  return (texts, language, defaultLocale) => {
    const original = readIn({ [defaultLocale]: texts[defaultLocale] ?? '' }, [defaultLocale]);
    return language === defaultLocale || original === ''
      ? undefined
      : t('original', { language: languageName(defaultLocale), text: isolate(original) });
  };
}

function FocusAreas({
  areas,
  language,
  text,
  defaultLocale,
  errors,
  newKey,
  onChange,
}: LanguageOfFields & {
  readonly areas: readonly AreaDraft[];
  readonly newKey: () => string;
  readonly onChange: (areas: readonly AreaDraft[]) => void;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPage');
  const originalOf = useOriginal();
  const { container, focusOn } = useFocusAfterChange<HTMLFieldSetElement>();
  return (
    <fieldset ref={container} className="flex min-w-0 flex-col gap-3">
      <legend className={LEGEND}>{t('focusAreas')}</legend>
      <p className="mt-1 text-body-small text-text-secondary">
        {t('focusAreasHint', { max: String(FOCUS_AREAS_MAX) })}
      </p>
      {areas.length === 0 ? null : (
        <ul className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
          {areas.map((area, index) => {
            const number = String(index + 1);
            return (
              <li key={area.key} className="flex items-start gap-1">
                <TextField
                  {...text}
                  data-place={`area-${String(index)}`}
                  className="min-w-0 flex-1"
                  label={t('focusArea', { number })}
                  hint={originalOf(area.text, language, defaultLocale)}
                  value={area.text[language] ?? ''}
                  onChange={(written) => {
                    onChange(
                      areas.with(index, { ...area, text: { ...area.text, [language]: written } }),
                    );
                  }}
                  maxLength={FOCUS_AREA_MAX}
                  autoComplete="off"
                  error={errors[`focusAreas[${String(index)}].${language}`]}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('removeFocusArea', { number })}
                  className={BESIDE_FIELD}
                  onPress={() => {
                    onChange(areas.toSpliced(index, 1));
                    focusOn(`area-${String(index)}`, `area-${String(index - 1)}`, 'area-add');
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Button
        variant="outline"
        data-place="area-add"
        isDisabled={areas.length >= FOCUS_AREAS_MAX}
        className="self-start"
        onPress={() => {
          onChange([...areas, { key: newKey(), text: {} }]);
          focusOn(`area-${String(areas.length)}`);
        }}
      >
        <Plus aria-hidden data-icon="inline-start" />
        {t('addFocusArea')}
      </Button>
    </fieldset>
  );
}

function Career({
  steps,
  language,
  text,
  defaultLocale,
  errors,
  newKey,
  onChange,
}: LanguageOfFields & {
  readonly steps: readonly StepDraft[];
  readonly newKey: () => string;
  readonly onChange: (steps: readonly StepDraft[]) => void;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPage');
  const originalOf = useOriginal();
  const { container, focusOn } = useFocusAfterChange<HTMLFieldSetElement>();
  const [news, setNews] = useState('');
  return (
    <fieldset ref={container} className="flex min-w-0 flex-col gap-3">
      <legend className={LEGEND}>{t('career')}</legend>
      <p className="mt-1 text-body-small text-text-secondary">
        {t('careerHint', { max: String(CAREER_MAX) })}
      </p>
      {steps.length === 0 ? null : (
        <ol className="flex flex-col gap-3">
          {steps.map((step, index) => {
            const number = String(index + 1);
            return (
              <li
                key={step.key}
                className="flex flex-col gap-3 rounded-md border border-border-subtle p-3"
              >
                <TextField
                  {...text}
                  data-place={`step-${String(index)}`}
                  label={t('step', { number })}
                  hint={originalOf(step.title, language, defaultLocale)}
                  value={step.title[language] ?? ''}
                  onChange={(written) => {
                    onChange(
                      steps.with(index, { ...step, title: { ...step.title, [language]: written } }),
                    );
                  }}
                  maxLength={STEP_MAX}
                  autoComplete="off"
                  error={errors[`career[${String(index)}].title.${language}`]}
                />
                {/* What a step says gets the whole width: the years need little, the buttons follow. */}
                <div className="flex flex-wrap items-end justify-between gap-1">
                  <TextField
                    className="w-[9rem]"
                    label={t('years')}
                    value={step.period}
                    onChange={(period) => {
                      onChange(steps.with(index, { ...step, period }));
                    }}
                    maxLength={YEARS_MAX}
                    autoComplete="off"
                    error={errors[`career[${String(index)}].period`]}
                  />
                  <div className="ms-auto flex">
                    {steps.length < 2 ? null : (
                      <MoveButtons
                        list="step"
                        index={index}
                        count={steps.length}
                        upLabel={t('moveStepUp', { number })}
                        downLabel={t('moveStepDown', { number })}
                        onMove={(to, way) => {
                          onChange(moved(steps, index, to));
                          setNews(
                            t('movedNews', {
                              position: String(to + 1),
                              count: String(steps.length),
                            }),
                          );
                          focusOn(...movePlaces('step', to, way));
                        }}
                      />
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('removeStep', { number })}
                      onPress={() => {
                        onChange(steps.toSpliced(index, 1));
                        focusOn(`step-${String(index)}`, `step-${String(index - 1)}`, 'step-add');
                      }}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <Button
        variant="outline"
        data-place="step-add"
        isDisabled={steps.length >= CAREER_MAX}
        className="self-start"
        onPress={() => {
          onChange([...steps, { key: newKey(), period: '', title: {} }]);
          focusOn(`step-${String(steps.length)}`);
        }}
      >
        <Plus aria-hidden data-icon="inline-start" />
        {t('addStep')}
      </Button>
      <p role="status" className="sr-only">
        {news}
      </p>
    </fieldset>
  );
}

/**
 * The page about a doctor, a language at a time: an introduction, the focus areas and the career
 * (BR-24). Practice management and the doctor write it with the same form; `save` says who does.
 */
export function DoctorPageForm({
  page: given,
  locales,
  defaultLocale,
  save,
  onTouched,
  onSaved,
  onCancel,
}: {
  readonly page: DoctorPageDto;
  readonly locales: readonly string[];
  readonly defaultLocale: string;
  readonly save: (input: DoctorPageInputDto) => Promise<DoctorPageDto>;
  /** Something is written now that closing the dialog by accident would lose. */
  readonly onTouched: () => void;
  readonly onSaved: (saved: DoctorPageDto) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.doctorPage');
  const settings = useTranslations('dashboard.page');
  const general = useTranslations('dashboard.general');
  const locale = useLocale();
  const afterChange = useAfterTeamChange();
  // The page as it was when the form opened: its revision is the one this form changes.
  const [page] = useState(given);
  // Also a language the practice does not offer now: what is written in it is saved again with the
  // rest, so whoever saves can read and change it.
  const languages = [
    ...locales,
    ...writtenLanguagesOf(doctorPageTextsOf(page), []).filter((each) => !locales.includes(each)),
  ].filter(isLocale);
  const [draft, setDraft] = useState<DoctorPageDraft>(() => doctorPageDraftOf(given));
  const [tab, setTab] = useState<Locale>(
    () => [locale, defaultLocale].filter(isLocale).find((each) => locales.includes(each)) ?? locale,
  );
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [refusals, setRefusals] = useState(0);
  const [newKey] = useState(() => counter('new'));
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (refusals > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refusals]);

  const refuse = (found: Readonly<Record<string, string>>): void => {
    const wrong = wrongLanguageOf(Object.keys(found), tab, languages);
    if (wrong !== undefined) setTab(wrong);
    setErrors(found);
    setRefusals((count) => count + 1);
  };
  const messageOf = ({ code, params }: ApiFieldError): string =>
    code === 'REQUIRED'
      ? t('needed')
      : code === 'TOO_LONG'
        ? general('tooLong', { max: String(params?.max) })
        : general('textInvalid');
  const mutation = useMutation({
    mutationFn: async (input: DoctorPageInputDto) => {
      const checked = ReplaceDoctorPageBody.safeParse(input, { reportInput: true });
      if (!checked.success) throw refusalOf(checked.error.issues);
      return await save(input);
    },
    onSuccess: onSaved,
    onError: (failure) => {
      if (!isApiError(failure) || failure.fieldErrors.length === 0) return;
      refuse(
        Object.fromEntries(failure.fieldErrors.map((error) => [error.field, messageOf(error)])),
      );
    },
    onSettled: afterChange,
  });
  const change = (next: Partial<DoctorPageDraft>): void => {
    setDraft({ ...draft, ...next });
    setErrors({});
    mutation.reset();
    onTouched();
  };
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const written = withoutEmptyRows(draft);
        // First without the empty rows: what is wrong is named by its place among the others.
        setDraft(written);
        const missing = missingTextsOf(written, defaultLocale);
        if (missing.length > 0) {
          refuse(Object.fromEntries(missing.map((field) => [field, t('needed')])));
          return;
        }
        mutation.mutate(doctorPageInputOf(written, page.revision));
      }}
    >
      <FormError error={mutation.error} fields={Object.keys(errors)} />
      <LanguageTabs label={t('languages')} locales={languages} selected={tab} onSelect={setTab}>
        {(language, text) => {
          const fields = { language, text, defaultLocale, errors, newKey };
          return (
            <div className="flex flex-col gap-6">
              {locales.includes(language) ? null : (
                <p className="text-body-small text-text-secondary">{t('notOffered')}</p>
              )}
              <TextAreaField
                {...text}
                rows={6}
                label={t('about')}
                hint={t('aboutHint')}
                counter={settings('counter', {
                  count: String((draft.about[language] ?? '').length),
                  max: String(ABOUT_MAX),
                })}
                value={draft.about[language] ?? ''}
                onChange={(about) => {
                  change({ about: { ...draft.about, [language]: about } });
                }}
                maxLength={ABOUT_MAX}
                error={errors[`about.${language}`]}
              />
              <FocusAreas
                {...fields}
                areas={draft.focusAreas}
                onChange={(focusAreas) => {
                  change({ focusAreas });
                }}
              />
              <Career
                {...fields}
                steps={draft.career}
                onChange={(career) => {
                  change({ career });
                }}
              />
            </div>
          );
        }}
      </LanguageTabs>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button variant="outline" isDisabled={mutation.isPending} onPress={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" isPending={mutation.isPending}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}
