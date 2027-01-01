'use client';

import {
  changePracticeTheme,
  getGetPracticeThemeQueryKey,
  useGetPracticeTheme,
  type ApiFieldError,
  type PracticeThemeDto,
} from '@medibooker/api-client';
import { ChangePracticeThemeBody } from '@medibooker/api-client/zod';
import { brandContrast, type BrandScale } from '@medibooker/design-tokens';
import { isolateLtr, practiceInitials } from '@medibooker/i18n';
import { CalendarPlus, Check, Phone, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, type ReactNode } from 'react';
import { RadioButton, RadioField, RadioGroup } from 'react-aria-components';
import { PracticeMark, PRODUCT } from '@/components/practice-mark';
import { ToneAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { SwitchTrack } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import type { PictureSource } from '@/lib/picture-files';
import { cn } from '@/lib/utils';
import { can, useDesk, usePracticeFrame } from '../desk-context';
import { PracticeLogo } from './practice-logo';
import { SaveBar } from './save-bar';
import {
  OnlyFor,
  OpenPracticePage,
  SettingsCard,
  SettingsColumns,
  SettingsFrame,
  SettingsWaiting,
} from './settings-parts';
import {
  colourOf,
  EXAMPLE_COLOUR,
  presetScaleOf,
  shownColoursOf,
  THEME_PRESETS,
  themeAfterChoosing,
  themeChangesOf,
  themeDraftOf,
  variablesOf,
  type ThemePreset,
} from './settings-view';
import { useSettingsForm } from './use-settings-form';

/** More than two signs, so that the API says what is wrong with a longer one. */
const INITIALS_MAX = 8;
const COLOUR_MAX = 7;
const CIRCLE = 'size-[1.75rem] rounded-full';

/** A preset by its three colours: its buttons by day and by night, and what it marks as chosen. */
function PresetColours({ preset }: { readonly preset: ThemePreset }): ReactNode {
  return (
    <span
      aria-hidden
      // By day, by night, as a tint: a picture of the scale, in the same order in every language.
      dir="ltr"
      className="flex gap-1"
      style={variablesOf(presetScaleOf(preset))}
    >
      <span data-theme="light" className={`${CIRCLE} bg-bg-brand`} />
      <span data-theme="dark" className={`${CIRCLE} border border-border-default bg-bg-brand`} />
      <span
        data-theme="light"
        className={`${CIRCLE} border border-border-brand bg-bg-brand-subtle`}
      />
    </span>
  );
}

/** The Theme Swatches of Figma: five presets and an own colour, one of them chosen. */
function PresetChoice({
  value,
  onChange,
}: {
  readonly value: ThemePreset;
  readonly onChange: (preset: ThemePreset) => void;
}): ReactNode {
  const t = useTranslations('dashboard.appearance');
  return (
    <RadioGroup
      aria-label={t('colourTitle')}
      value={value}
      onChange={(chosen) => {
        const preset = THEME_PRESETS.find((each) => each === chosen);
        if (preset !== undefined) onChange(preset);
      }}
      className="grid grid-cols-2 gap-3 tablet:grid-cols-3"
    >
      {THEME_PRESETS.map((preset) => (
        <RadioField key={preset} value={preset} className="flex min-w-0">
          <RadioButton className="group flex w-full cursor-default flex-col items-center gap-2 rounded-lg border border-border-default bg-bg-surface p-3 text-center data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus data-[hovered]:bg-bg-subtle data-[selected]:border-border-brand data-[selected]:bg-bg-brand-subtle data-[selected]:inset-ring data-[selected]:inset-ring-border-brand">
            {preset === 'CUSTOM' ? (
              <span
                aria-hidden
                className={`${CIRCLE} flex items-center justify-center border border-dashed border-border-strong`}
              >
                <Plus className="size-4 text-icon-secondary" />
              </span>
            ) : (
              <PresetColours preset={preset} />
            )}
            <span className="text-label-default text-text-primary group-data-[selected]:text-text-brand">
              {t('preset', { preset })}
            </span>
            <span className="text-caption text-text-secondary">{t('presetNote', { preset })}</span>
          </RadioButton>
        </RadioField>
      ))}
    </RadioGroup>
  );
}

/** An own colour, picked or typed: the picker beside the field, level with it. */
function OwnColour({
  typed,
  colour,
  error,
  onChange,
}: {
  readonly typed: string;
  readonly colour: string;
  readonly error: string | undefined;
  readonly onChange: (typed: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.appearance');
  return (
    <div className="flex items-start gap-3">
      <input
        type="color"
        aria-label={t('pick')}
        value={colour}
        onChange={(event) => {
          onChange(event.target.value.toUpperCase());
        }}
        className="mt-[calc(var(--text-label-default--line-height)+var(--spacing-2))] size-12 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-md border border-border-strong bg-bg-surface p-0 [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
      />
      <TextField
        label={t('ownLabel')}
        hint={t('ownHint', { example: isolateLtr(EXAMPLE_COLOUR) })}
        dir="ltr"
        value={typed}
        onChange={onChange}
        maxLength={COLOUR_MAX}
        autoComplete="off"
        error={error}
        className="min-w-0 flex-1"
      />
    </div>
  );
}

/** The parts of a page in the chosen colours, by day or by night: a picture, nothing to press. */
function PreviewPanel({
  mode,
  name,
  initials,
  logo,
}: {
  readonly mode: 'light' | 'dark';
  readonly name: string;
  readonly initials: string;
  readonly logo: PictureSource | null;
}): ReactNode {
  const t = useTranslations('dashboard.appearance');
  const slot = 'flex min-h-12 items-center justify-center gap-1 rounded-md text-label-large';
  return (
    <div
      data-theme={mode}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border-default bg-bg-canvas p-4"
    >
      <span className="text-label-small text-text-secondary">{t(mode)}</span>
      <span className="flex items-center gap-2">
        <PracticeMark initials={initials} logo={logo} />
        <bdi className="min-w-0 text-label-default wrap-anywhere text-text-primary">{name}</bdi>
      </span>
      <span className={buttonVariants()}>
        <CalendarPlus />
        {t('book')}
      </span>
      <span className={cn(buttonVariants({ variant: 'outline' }))}>
        <Phone className="text-icon-primary" />
        {t('call')}
      </span>
      <span className="flex flex-wrap gap-2">
        <Badge dot variant="brandSubtle">
          {t('booked')}
        </Badge>
        <Badge variant="neutral">{t('today')}</Badge>
      </span>
      <span className="tabular-times grid grid-cols-2 gap-2">
        <span className={`${slot} bg-bg-brand text-text-on-brand`}>
          <Check className="size-4" />
          09:30
        </span>
        <span className={`${slot} border border-border-brand bg-bg-surface text-text-brand`}>
          10:00
        </span>
      </span>
      <span className="flex items-center gap-2 text-body-small text-text-primary">
        <SwitchTrack isSelected />
        {t('reminders')}
      </span>
      <span className="text-label-default text-text-brand">{t('hours')}</span>
    </div>
  );
}

/** The whole dashboard in the chosen colours, until this page goes or they are taken back. */
function useColoursOnPage(scale: BrandScale): void {
  const chosen = JSON.stringify(variablesOf(scale));
  useEffect(() => {
    const variables = Object.entries(JSON.parse(chosen) as Record<string, string>);
    const { style } = document.documentElement;
    for (const [name, value] of variables) style.setProperty(name, value);
    return () => {
      for (const [name] of variables) style.removeProperty(name);
    };
  }, [chosen]);
}

function AppearanceForm({ saved }: { readonly saved: PracticeThemeDto }): ReactNode {
  const t = useTranslations('dashboard.appearance');
  const { practiceId } = useDesk();
  const { practice } = usePracticeFrame();
  const example = isolateLtr(EXAMPLE_COLOUR);
  const messageOf = ({ field }: ApiFieldError): string | undefined => {
    if (field === 'customColor') return t('ownInvalid', { example });
    return field === 'initials' ? t('initialsInvalid') : undefined;
  };
  const { ref, draft, errors, change, submit, bar } = useSettingsForm({
    saved,
    queryKey: getGetPracticeThemeQueryKey(practiceId),
    draftOf: themeDraftOf,
    changesOf: themeChangesOf,
    schema: ChangePracticeThemeBody,
    send: (patch) => changePracticeTheme(practiceId, patch),
    messageOf,
  });
  const { scale, adjusted } = shownColoursOf(saved, draft);
  useColoursOnPage(scale);
  const contrast = brandContrast(scale);
  const name = practice.name ?? PRODUCT;
  const own = draft.initials.normalize('NFC').trim();
  const initials = own === '' ? practiceInitials(name) : own;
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
            <SettingsCard title={t('colourTitle')} description={t('colourBody')}>
              <PresetChoice
                value={draft.preset}
                onChange={(preset) => {
                  change(themeAfterChoosing(saved, draft, preset), 'customColor');
                }}
              />
              {draft.preset === 'CUSTOM' ? (
                <OwnColour
                  typed={draft.typed}
                  colour={draft.colour}
                  error={errors.customColor}
                  onChange={(typed) => {
                    change({ typed, colour: colourOf(typed) ?? draft.colour }, 'customColor');
                  }}
                />
              ) : null}
              {adjusted ? (
                <ToneAlert title={t('darkerTitle')}>
                  {t('darkerBody', { color: isolateLtr(scale[600].toUpperCase()) })}
                </ToneAlert>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <Badge dot variant="success">
                  {t('easyToRead')}
                </Badge>
                <p className="text-body-small text-text-secondary">
                  {t('contrast', {
                    button: contrast.button.toFixed(1),
                    link: contrast.link.toFixed(1),
                  })}
                </p>
              </div>
              <ToneAlert title={t('statusTitle')}>{t('statusBody')}</ToneAlert>
            </SettingsCard>
            <SettingsCard title={t('initialsTitle')} description={t('initialsBody')}>
              <div className="flex items-center gap-4">
                <PracticeMark initials={initials} logo={null} size="large" />
                <TextField
                  label={t('initials')}
                  hint={t('initialsHint')}
                  value={draft.initials}
                  onChange={(typed) => {
                    change({ initials: typed }, 'initials');
                  }}
                  maxLength={INITIALS_MAX}
                  autoComplete="off"
                  error={errors.initials}
                  className="min-w-0 flex-1"
                />
              </div>
            </SettingsCard>
          </>
        }
        end={
          <>
            <SettingsCard title={t('previewTitle')} description={t('previewBody')}>
              <div aria-hidden className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
                <PreviewPanel mode="light" name={name} initials={initials} logo={practice.logo} />
                <PreviewPanel mode="dark" name={name} initials={initials} logo={practice.logo} />
              </div>
            </SettingsCard>
            <PracticeLogo />
          </>
        }
      />
      <SaveBar {...bar} />
    </form>
  );
}

/**
 * Settings – Appearance (W19, M01): the practice's colour, which every page and e-mail follows, and
 * the logo or the letters beside its name (BR-23). An unreadable colour is made darker, never refused.
 */
export function AppearanceSettings(): ReactNode {
  const desk = useDesk();
  const { practiceId } = desk;
  const { practice } = usePracticeFrame();
  const theme = useGetPracticeTheme(practiceId, {
    query: { enabled: can(desk, 'SETTINGS'), retry: false },
  });
  return (
    <OnlyFor capability="SETTINGS">
      <SettingsFrame current="appearance" action={practice.published ? <OpenPracticePage /> : null}>
        {theme.data === undefined ? (
          <SettingsWaiting error={theme.error} />
        ) : (
          <AppearanceForm saved={theme.data} />
        )}
      </SettingsFrame>
    </OnlyFor>
  );
}
