'use client';

import { isolate, type Locale } from '@medibooker/i18n';
import { Pencil, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { PageIcon } from '@/components/page-icon';
import { Button } from '@/components/ui/button';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { TextAreaField, TextField } from '@/components/ui/text-field';
import { IconChoice } from '../icon-choice';
import { MoveButtons, movePlaces, useFocusAfterChange } from '../list-focus';
import { languageName } from '../setup-view';
import { keptTexts, moved, oneLine, readIn, untranslatedIn } from '../written-texts';
import { LanguageTabs } from './settings-parts';
import type { ItemDraft } from './settings-view';
import type { FieldTexts } from './use-settings-form';

/** As long as the API takes them, and as many as the page shows. */
const TITLE_MAX = 60;
const TEXT_MAX = 160;

const LISTS = {
  highlights: {
    max: 4,
    first: 'shield-check',
    body: 'highlightsBody',
    add: 'addHighlight',
    edit: 'editHighlight',
  },
  visitNotes: {
    max: 6,
    first: 'info',
    body: 'visitNotesBody',
    add: 'addVisitNote',
    edit: 'editVisitNote',
  },
} as const;

type ListName = keyof typeof LISTS;

interface Languages {
  /** The languages the practice writes texts in. */
  readonly locales: readonly Locale[];
  /** People of another language read this one until a text is translated. */
  readonly defaultLocale: Locale;
}

/** An entry with its icon and its texts; the page changes it, and its save bar saves it. */
function ItemForm({
  item,
  locales,
  defaultLocale,
  onApply,
  onRemove,
  onCancel,
}: Languages & {
  readonly item: ItemDraft;
  readonly onApply: (item: ItemDraft) => void;
  /** Undefined for an entry that is not in the list yet. */
  readonly onRemove: (() => void) | undefined;
  readonly onCancel: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.pageItems');
  const page = useTranslations('dashboard.page');
  const [draft, setDraft] = useState(item);
  const [tab, setTab] = useState(defaultLocale);
  const [refusals, setRefusals] = useState(0);
  const [isMissing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (refusals > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refusals]);
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        // The form of the page is around this dialog for React: it would save the whole page.
        event.stopPropagation();
        if (keptTexts(draft.title)[defaultLocale] === undefined) {
          setTab(defaultLocale);
          setMissing(true);
          setRefusals((count) => count + 1);
          return;
        }
        onApply(draft);
      }}
    >
      <LanguageTabs label={t('languages')} locales={locales} selected={tab} onSelect={setTab}>
        {(language, text) => (
          <>
            <TextField
              {...text}
              label={t('title')}
              value={draft.title[language] ?? ''}
              onChange={(title) => {
                setDraft({ ...draft, title: { ...draft.title, [language]: title } });
                setMissing(false);
              }}
              maxLength={TITLE_MAX}
              autoComplete="off"
              isRequired={language === defaultLocale}
              error={isMissing && language === defaultLocale ? t('titleMissing') : undefined}
            />
            <TextAreaField
              {...text}
              rows={2}
              label={t('text')}
              value={draft.text[language] ?? ''}
              onChange={(written) => {
                setDraft({ ...draft, text: { ...draft.text, [language]: oneLine(written) } });
              }}
              maxLength={TEXT_MAX}
              counter={page('counter', {
                count: String((draft.text[language] ?? '').length),
                max: String(TEXT_MAX),
              })}
            />
          </>
        )}
      </LanguageTabs>
      <IconChoice
        label={t('icon')}
        value={draft.icon}
        onChange={(icon) => {
          setDraft({ ...draft, icon });
        }}
      />
      <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-4">
        {onRemove === undefined ? null : (
          <Button variant="ghost" onPress={onRemove}>
            {t('remove')}
          </Button>
        )}
        <Button variant="outline" onPress={onCancel} className="ms-auto">
          {t('cancel')}
        </Button>
        <Button type="submit">{t('apply')}</Button>
      </div>
    </form>
  );
}

/** What an entry says on the page, and in which languages it is still to be written. */
function ItemText({
  item,
  error,
  locales,
  defaultLocale,
}: Languages & { readonly item: ItemDraft; readonly error: string | undefined }): ReactNode {
  const t = useTranslations('dashboard.pageItems');
  const locale = useLocale();
  const { list } = useListText();
  const text = readIn(item.text, [locale, defaultLocale]);
  const untranslated = untranslatedIn([item.title, item.text], locales);
  return (
    <div className="min-w-0 flex-1 basis-[10rem]">
      <p className="text-label-default wrap-anywhere text-text-primary">
        <bdi>{readIn(item.title, [locale, defaultLocale])}</bdi>
      </p>
      {text === '' ? null : (
        <p className="line-clamp-2 text-body-small wrap-anywhere text-text-secondary">
          <bdi>{text}</bdi>
        </p>
      )}
      {untranslated.length === 0 ? null : (
        <p className="text-body-small text-text-warning">
          {t('notTranslated', { languages: list(untranslated.map(languageName)) })}
        </p>
      )}
      {error === undefined ? null : (
        <p role="alert" className="text-body-small text-text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function useListText(): { readonly list: (parts: readonly string[]) => string } {
  const locale = useLocale();
  return {
    list: (parts) =>
      new Intl.ListFormat(locale, { type: 'conjunction' }).format(parts.map(isolate)),
  };
}

/**
 * What the practice stands for, and what to know before a visit (W20): a few entries in the order
 * the page shows, each with an icon, a title and a sentence. A change is saved with the page.
 */
export function PageItems({
  name,
  items,
  locales,
  defaultLocale,
  errors,
  onChange,
}: Languages & {
  readonly name: ListName;
  readonly items: readonly ItemDraft[];
  readonly errors: FieldTexts;
  readonly onChange: (items: readonly ItemDraft[]) => void;
}): ReactNode {
  const t = useTranslations('dashboard.pageItems');
  const locale = useLocale();
  const titleId = useId();
  const { container, focusOn } = useFocusAfterChange<HTMLElement>();
  const [news, setNews] = useState('');
  const { add, body, edit, first, max } = LISTS[name];
  const isFull = items.length >= max;
  const titleOf = (item: ItemDraft): string => isolate(readIn(item.title, [locale, defaultLocale]));
  const errorOf = (index: number): string | undefined =>
    Object.entries(errors).find(([field]) => field.startsWith(`${name}[${String(index)}]`))?.[1];
  return (
    <section ref={container} aria-labelledby={titleId} className="flex flex-col gap-2">
      <div className="flex flex-col gap-1 border-t border-border-subtle pt-4">
        <h3 id={titleId} className="text-label-large text-text-primary">
          {t(name)}
        </h3>
        <p className="text-body-small text-text-secondary">{t(body, { max: String(max) })}</p>
      </div>
      {items.length === 0 ? (
        <p className="py-2 text-body-default text-text-secondary">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {items.map((item, index) => {
            const title = titleOf(item);
            const error = errorOf(index);
            return (
              // An entry has no id of its own; the focus goes along with one that moves.
              <li key={index} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-bg-brand-subtle text-icon-brand">
                  <PageIcon name={item.icon} className="size-5" />
                </span>
                <ItemText
                  item={item}
                  error={error}
                  locales={locales}
                  defaultLocale={defaultLocale}
                />
                <div className="ms-auto flex">
                  {items.length < 2 ? null : (
                    <MoveButtons
                      list={name}
                      index={index}
                      count={items.length}
                      upLabel={t('moveUp', { title })}
                      downLabel={t('moveDown', { title })}
                      onMove={(to, way) => {
                        onChange(moved(items, index, to));
                        setNews(
                          t('movedNews', {
                            title,
                            position: String(to + 1),
                            count: String(items.length),
                          }),
                        );
                        focusOn(...movePlaces(name, to, way));
                      }}
                    />
                  )}
                  <DialogTrigger>
                    <Button
                      variant="ghost"
                      size="icon"
                      data-place={`${name}-${String(index)}-edit`}
                      data-refused={error !== undefined}
                      aria-label={t('edit', { title })}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <DialogContent title={t(edit)} description={t('dialogBody')} size="medium">
                      {(close) => (
                        <ItemForm
                          item={item}
                          locales={locales}
                          defaultLocale={defaultLocale}
                          onApply={(next) => {
                            onChange(items.with(index, next));
                            close();
                          }}
                          onRemove={() => {
                            onChange(items.toSpliced(index, 1));
                            close();
                            // Its button is gone: to the entry in its place, or the one before.
                            focusOn(
                              `${name}-${String(index)}-edit`,
                              `${name}-${String(index - 1)}-edit`,
                              `${name}-add`,
                            );
                          }}
                          onCancel={close}
                        />
                      )}
                    </DialogContent>
                  </DialogTrigger>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <DialogTrigger>
          <Button variant="outline" data-place={`${name}-add`} isDisabled={isFull}>
            <Plus aria-hidden data-icon="inline-start" />
            {t(add)}
          </Button>
          <DialogContent title={t(add)} description={t('dialogBody')} size="medium">
            {(close) => (
              <ItemForm
                item={{ icon: first, title: {}, text: {} }}
                locales={locales}
                defaultLocale={defaultLocale}
                onApply={(next) => {
                  onChange([...items, next]);
                  close();
                  // The last entry the page has room for turns the button off.
                  if (items.length + 1 === max) focusOn(`${name}-${String(items.length)}-edit`);
                }}
                onRemove={undefined}
                onCancel={close}
              />
            )}
          </DialogContent>
        </DialogTrigger>
        {isFull ? (
          <p className="min-w-0 flex-1 basis-[12rem] text-body-small text-text-secondary">
            {t('full', { max: String(max) })}
          </p>
        ) : null}
      </div>
      <p role="status" className="sr-only">
        {news}
      </p>
    </section>
  );
}
