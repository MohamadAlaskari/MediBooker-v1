'use client';

import { getDirection, type Direction, type Locale } from '@medibooker/i18n';
import { ExternalLink, Eye } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, type ReactNode } from 'react';
import { Label } from 'react-aria-components';
import { LinkButton } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { keepInView, Tab, TAB, TAB_ROW, TabList, TabPanel, Tabs } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { FormError } from '../../auth/form-parts';
import { can, useDesk } from '../desk-context';
import { languageName } from '../setup-view';

const PAGES = [
  { id: 'general', path: '', label: 'tabGeneral' },
  { id: 'hours', path: '/hours', label: 'tabHours' },
  { id: 'page', path: '/page', label: 'tabPage' },
  { id: 'appearance', path: '/appearance', label: 'tabAppearance' },
] as const;

function keepCurrentInView(row: HTMLElement | null): (() => void) | undefined {
  return row === null ? undefined : keepInView(row, '[aria-current]');
}

/**
 * The frame of the settings (W17, W19, W20, W22): their title and the way between them, for who may
 * change them. The rest of the team sees the opening hours alone, without the row of pages (D17).
 */
export function SettingsFrame({
  current,
  action,
  children,
}: {
  readonly current: (typeof PAGES)[number]['id'];
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  const t = useTranslations('dashboard.settings');
  const locale = useLocale();
  const desk = useDesk();
  return (
    <div className="-mt-2 flex grow flex-col gap-4 desktop:-mt-4">
      <header className="flex min-h-touch-target flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading-h1 text-text-primary">{t('title')}</h1>
        {action}
      </header>
      {can(desk, 'SETTINGS') ? (
        <nav aria-label={t('tabs')}>
          <ul ref={keepCurrentInView} className={TAB_ROW}>
            {PAGES.map(({ id, path, label }) => (
              <li key={id} className="flex shrink-0">
                <a
                  href={`/${locale}/dashboard/settings${path}`}
                  aria-current={id === current ? 'page' : undefined}
                  className={cn(
                    TAB,
                    'focus-visible:-outline-offset-2',
                    id === current
                      ? 'border-border-brand text-text-brand'
                      : 'border-transparent text-text-secondary hover:text-text-primary',
                  )}
                >
                  {t(label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {children}
    </div>
  );
}

/** The two columns of a page of settings, one below the other where there is no room for both. */
export function SettingsColumns({
  start,
  end,
}: {
  readonly start: ReactNode;
  readonly end: ReactNode;
}): ReactNode {
  return (
    <div className="grid grid-cols-1 items-start gap-4 desktop:grid-cols-2 desktop:gap-x-5">
      <div className="flex min-w-0 flex-col gap-4">{start}</div>
      <div className="flex min-w-0 flex-col gap-4">{end}</div>
    </div>
  );
}

export function SettingsCard({
  title,
  description,
  action,
  children,
}: {
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-4 rounded-lg border border-border-default bg-bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={titleId} className="text-heading-h3 text-text-primary">
            {title}
          </h2>
          <p className="text-body-small text-text-secondary">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Until the settings are there, or instead of them when they cannot be read. */
export function SettingsWaiting({ error }: { readonly error: unknown }): ReactNode {
  const t = useTranslations('dashboard.settings');
  return error === null ? (
    <p role="status" className="text-body-default text-text-secondary">
      {t('loadingPage')}
    </p>
  ) : (
    <FormError error={error} />
  );
}

/** A page of the settings that not everyone may open (D17): the others go on to the opening hours. */
export function OnlyFor({
  capability,
  children,
}: {
  /** `MANAGEMENT` for what practice management keeps to itself, also from support (M03 part 3b). */
  readonly capability: 'SETTINGS' | 'MANAGEMENT';
  readonly children: ReactNode;
}): ReactNode {
  const isAllowed = can(useDesk(), capability);
  const locale = useLocale();
  useEffect(() => {
    if (!isAllowed) window.location.replace(`/${locale}/dashboard/settings/hours`);
  }, [isAllowed, locale]);
  return isAllowed ? children : null;
}

/** To the page as visitors see it, beside the settings that change it. */
export function OpenPracticePage(): ReactNode {
  const t = useTranslations('dashboard.page');
  const locale = useLocale();
  return (
    <LinkButton variant="outline" href={`/${locale}`} target="_blank" rel="noopener">
      <ExternalLink aria-hidden data-icon="inline-start" />
      {t('openPage')}
    </LinkButton>
  );
}

/** To the page with everything that is saved, also before it is public; only the team sees it. */
export function PreviewPracticePage(): ReactNode {
  const t = useTranslations('dashboard.page');
  const locale = useLocale();
  return (
    <LinkButton
      variant="outline"
      href={`/${locale}/dashboard/settings/page/preview`}
      target="_blank"
      rel="noopener"
    >
      <Eye aria-hidden data-icon="inline-start" />
      {t('preview')}
    </LinkButton>
  );
}

/** What a field of one language needs: its language for a screen reader, and which way it reads. */
interface TextProps {
  readonly lang: Locale;
  readonly dir: Direction;
}

/** The texts of one language at a time, with a tab per language the practice offers (W17, W20). */
export function LanguageTabs({
  label,
  locales,
  selected,
  onSelect,
  children,
}: {
  readonly label: string;
  readonly locales: readonly Locale[];
  readonly selected: Locale;
  readonly onSelect: (locale: Locale) => void;
  readonly children: (locale: Locale, text: TextProps) => ReactNode;
}): ReactNode {
  return (
    <Tabs
      selectedKey={locales.includes(selected) ? selected : (locales[0] ?? selected)}
      onSelectionChange={(key) => {
        const chosen = locales.find((locale) => locale === key);
        if (chosen !== undefined) onSelect(chosen);
      }}
    >
      <TabList aria-label={label}>
        {locales.map((locale) => (
          <Tab key={locale} id={locale}>
            <span lang={locale}>{languageName(locale)}</span>
          </Tab>
        ))}
      </TabList>
      {locales.map((locale) => (
        <TabPanel key={locale} id={locale}>
          <div className="flex flex-col gap-4">
            {children(locale, { lang: locale, dir: getDirection(locale) })}
          </div>
        </TabPanel>
      ))}
    </Tabs>
  );
}

export interface Option<Value extends string | number> {
  readonly value: Value;
  readonly text: string;
}

/** One of a few values, as Figma's select fields show them. */
export function Choice<Value extends string | number>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly value: Value;
  readonly options: readonly Option<Value>[];
  readonly onChange: (value: Value) => void;
}): ReactNode {
  const hintId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Select
        value={value}
        onChange={(key) => {
          const chosen = options.find((option) => option.value === key);
          if (chosen !== undefined) onChange(chosen.value);
        }}
        {...(hint === undefined ? {} : { 'aria-describedby': hintId })}
      >
        <Label className="block text-label-default text-text-primary">{label}</Label>
        <SelectTrigger className="mt-2" />
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} id={option.value}>
              {option.text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint === undefined ? null : (
        <p id={hintId} className="text-body-small text-text-secondary">
          {hint}
        </p>
      )}
    </div>
  );
}
