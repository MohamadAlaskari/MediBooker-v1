'use client';

import {
  addPracticePicture,
  describePracticePicture,
  getListPracticePicturesQueryKey,
  orderPracticePictures,
  removePracticePicture,
  useListPracticePictures,
  type PracticePictureDto,
  type PracticePicturesDto,
} from '@medibooker/api-client';
import { isLocale, isolate, type Locale } from '@medibooker/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PictureImage } from '@/components/picture-image';
import { ToneAlert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { TextAreaField } from '@/components/ui/text-field';
import { pictureSource, sizesOf } from '@/lib/picture-files';
import { FormError, useFocusOnArrival } from '../../auth/form-parts';
import { useDesk } from '../desk-context';
import { MoveButtons, movePlaces, useFocusAfterChange } from '../list-focus';
import { NoStorage, RemoveButton, usePictureErrorText } from '../picture-parts';
import { sendPicture, uploadAll, type Refusal } from '../picture-upload';
import { languageName } from '../setup-view';
import { keptTexts, moved, oneLine, readIn, untranslatedIn } from '../written-texts';
import { PictureDrop } from './picture-drop';
import { LanguageTabs, SettingsCard, SettingsWaiting } from './settings-parts';

/** As long as the API takes it, and until it says how many pictures there can be. */
const DESCRIPTION_MAX = 160;
const PICTURES_MAX = 12;

const LIST = 'pictures';
const ADD = `${LIST}-add`;

function editPlaceOf(index: number): string {
  return `${LIST}-${String(index)}-edit`;
}

/** People of another language read the default one until there is a translation (BR-22). */
function isDescribed({ alt }: PracticePictureDto, defaultLocale: string): boolean {
  return keptTexts(alt)[defaultLocale] !== undefined;
}

/** The pictures as the page has them, and a change of them that shows before the API is asked again. */
function usePictureList(): {
  readonly change: (
    next: (pictures: readonly PracticePictureDto[]) => readonly PracticePictureDto[],
  ) => Promise<readonly PracticePictureDto[]>;
  readonly refresh: () => Promise<void>;
} {
  const { practiceId } = useDesk();
  const queryClient = useQueryClient();
  const queryKey = getListPracticePicturesQueryKey(practiceId);
  return {
    change: async (next) => {
      // An answer that is on its way would bring back the list as it was.
      await queryClient.cancelQueries({ queryKey });
      const list = queryClient.setQueryData<PracticePicturesDto>(queryKey, (current) =>
        current === undefined ? undefined : { ...current, pictures: [...next(current.pictures)] },
      );
      return list?.pictures ?? [];
    },
    refresh: () => queryClient.invalidateQueries({ queryKey }),
  };
}

/** What a picture shows, in each language, and removing it. Both are on the page at once. */
function PictureForm({
  picture: opened,
  list: { defaultLocale, locales },
  onDescribed,
  onRemoved,
  onCancel,
}: {
  readonly picture: PracticePictureDto;
  readonly list: PracticePicturesDto;
  readonly onDescribed: (picture: PracticePictureDto) => void;
  readonly onRemoved: (picture: PracticePictureDto) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.pictures');
  const page = useTranslations('dashboard.page');
  const locale = useLocale();
  const { practiceId } = useDesk();
  // The one it opened with: the list behind the dialog can change.
  const [picture] = useState(opened);
  const [alt, setAlt] = useState<Readonly<Record<string, string>>>(picture.alt);
  const languages = locales.filter(isLocale);
  const first = languages.find((language) => language === defaultLocale) ?? locale;
  const [tab, setTab] = useState<Locale>(first);
  const [refusals, setRefusals] = useState(0);
  const [isMissing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (refusals > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refusals]);
  const save = useMutation({
    mutationFn: () => describePracticePicture(practiceId, picture.id, { alt: keptTexts(alt) }),
    onSuccess: onDescribed,
  });
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        // The form of the page is around this dialog for React: it would save the whole page.
        event.stopPropagation();
        if (save.isPending) return;
        if (keptTexts(alt)[first] === undefined) {
          setTab(first);
          setMissing(true);
          setRefusals((count) => count + 1);
          return;
        }
        save.mutate();
      }}
    >
      <PictureImage
        source={pictureSource({ of: 'team', practiceId }, picture)}
        alt={readIn(picture.alt, [locale, defaultLocale])}
        sizes={sizesOf({ phone: '100vw', tablet: '37rem' })}
        loading="eager"
        className="h-[12rem] w-full rounded-lg bg-bg-subtle object-contain tablet:h-[17.5rem]"
      />
      <LanguageTabs label={page('languages')} locales={languages} selected={tab} onSelect={setTab}>
        {(language, text) => (
          <TextAreaField
            {...text}
            rows={2}
            label={page('description')}
            hint={t('descriptionHint')}
            counter={page('counter', {
              count: String((alt[language] ?? '').length),
              max: String(DESCRIPTION_MAX),
            })}
            value={alt[language] ?? ''}
            onChange={(written) => {
              setAlt({ ...alt, [language]: oneLine(written) });
              setMissing(false);
              if (save.isError) save.reset();
            }}
            maxLength={DESCRIPTION_MAX}
            isRequired={language === first}
            error={isMissing && language === first ? t('descriptionMissing') : undefined}
          />
        )}
      </LanguageTabs>
      <FormError error={save.error} />
      <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-4">
        <RemoveButton
          label={t('remove')}
          title={t('removeTitle')}
          body={t('removeBody')}
          confirm={t('removeConfirm')}
          keep={t('removeKeep')}
          remove={() => removePracticePicture(practiceId, picture.id)}
          onRemoved={() => {
            onRemoved(picture);
          }}
        />
        <Button
          variant="outline"
          isDisabled={save.isPending}
          onPress={onCancel}
          className="ms-auto"
        >
          {t('cancel')}
        </Button>
        <Button type="submit" isPending={save.isPending}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}

/** What stands beside a picture: what it shows, where it is on the page, and what is missing. */
function PictureText({
  picture,
  isAtTop,
  list: { defaultLocale, locales },
}: {
  readonly picture: PracticePictureDto;
  readonly isAtTop: boolean;
  readonly list: PracticePicturesDto;
}): ReactNode {
  const t = useTranslations('dashboard.pictures');
  const items = useTranslations('dashboard.pageItems');
  const locale = useLocale();
  const description = readIn(picture.alt, [locale, defaultLocale]);
  const untranslated = untranslatedIn([picture.alt], locales);
  return (
    <div className="min-w-0 flex-1 basis-[10rem]">
      <p className="text-label-default wrap-anywhere text-text-primary">
        {description === '' ? t('noDescription') : <bdi>{description}</bdi>}
      </p>
      {isAtTop ? <p className="text-body-small text-text-secondary">{t('atTop')}</p> : null}
      {isDescribed(picture, defaultLocale) ? null : (
        <p className="text-body-small text-text-warning">{t('notOnPage')}</p>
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
    </div>
  );
}

/** The files that were not added, together where the reason is the same. */
function Refusals({ refusals }: { readonly refusals: readonly Refusal[] }): ReactNode {
  const t = useTranslations('dashboard.pictures');
  const locale = useLocale();
  const textOf = usePictureErrorText();
  const reasons = new Map<string, readonly string[]>();
  for (const { name, error } of refusals) {
    const reason = textOf(error);
    reasons.set(reason, [...(reasons.get(reason) ?? []), isolate(name)]);
  }
  return (
    <div role="alert" className="flex flex-col gap-2 empty:hidden">
      {[...reasons].map(([reason, names]) => (
        <ToneAlert
          key={reason}
          tone="danger"
          title={
            names.length === 1
              ? t('refusedOne', { name: names[0] ?? '' })
              : t('refusedMany', {
                  names: new Intl.ListFormat(locale, { type: 'conjunction' }).format(names),
                })
          }
        >
          {reason}
        </ToneAlert>
      ))}
    </div>
  );
}

/** Instead of the area for new pictures, once the page has as many as it can have. */
function PageIsFull({
  max,
  hasFocus,
}: {
  readonly max: number;
  /** The last upload filled it, and took the button it was started with along. */
  readonly hasFocus: boolean;
}): ReactNode {
  const t = useTranslations('dashboard.pictures');
  const note = useFocusOnArrival<HTMLParagraphElement>(hasFocus);
  return (
    <p ref={note} tabIndex={-1} className="text-body-default text-text-primary outline-none">
      {t('full', { max: String(max) })}
    </p>
  );
}

/** Which of several files goes out right now. */
interface Uploading {
  readonly number: number;
  readonly count: number;
  readonly name: string;
}

function Pictures({ list }: { readonly list: PracticePicturesDto }): ReactNode {
  const t = useTranslations('dashboard.pictures');
  const items = useTranslations('dashboard.pageItems');
  const upload = useTranslations('dashboard.upload');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const { change, refresh } = usePictureList();
  const { container, focusOn } = useFocusAfterChange<HTMLDivElement>();
  const [uploading, setUploading] = useState<Uploading>();
  const [refusals, setRefusals] = useState<readonly Refusal[]>([]);
  const [hasUploaded, setUploaded] = useState(false);
  const [news, setNews] = useState('');
  const { defaultLocale, max, pictures, uploads } = list;
  const isFull = pictures.length >= max;
  const top = pictures.find((picture) => isDescribed(picture, defaultLocale));

  const order = useMutation({
    // One after the other: the last order is also the last one the API gets.
    scope: { id: `${LIST}-${practiceId}` },
    mutationFn: (pictureIds: string[]) => orderPracticePictures(practiceId, { pictureIds }),
    onError: refresh,
  });
  const nameOf = (picture: PracticePictureDto, index: number): string => {
    const description = readIn(picture.alt, [locale, defaultLocale]);
    return description === '' ? t('unnamed', { number: String(index + 1) }) : isolate(description);
  };
  const progressText = ({ count, number }: Uploading): string =>
    count === 1
      ? t('uploadingOne')
      : t('uploading', { number: String(number), count: String(count) });

  const add = async (files: readonly File[]): Promise<void> => {
    if (files.length === 0) return;
    setRefusals([]);
    setNews('');
    const result = await uploadAll(files, {
      room: max - pictures.length,
      onStart: (number, { name }) => {
        const next = { number, count: files.length, name };
        setUploading(next);
        // The button says the first itself, because it has the focus.
        if (number > 1) setNews(progressText(next));
      },
      send: async (file) => {
        const picture = await sendPicture(file, (body, options) =>
          addPracticePicture(practiceId, body, options),
        );
        await change((current) => [...current, picture]);
      },
    });
    setUploading(undefined);
    setRefusals(result.refusals);
    if (result.added > 0) {
      setUploaded(true);
      setNews(t('addedNews', { count: result.added, total: String(result.added) }));
    }
    void refresh();
  };
  const move = async (from: number, to: number, way: 'up' | 'down'): Promise<void> => {
    const picture = pictures[from];
    if (picture === undefined) return;
    const next = await change((current) => moved(current, from, to));
    order.mutate(next.map(({ id }) => id));
    setNews(
      items('movedNews', {
        title: nameOf(picture, from),
        position: String(to + 1),
        count: String(next.length),
      }),
    );
    focusOn(...movePlaces(LIST, to, way));
  };
  const leave = (gone: PracticePictureDto, index: number): void => {
    void change((current) => current.filter(({ id }) => id !== gone.id));
    setNews(t('removedNews'));
    // To the entry that takes its place, the one before, or the way to add one: a place that is
    // there before and after the list changes.
    const next = index < pictures.length - 1 ? index : index - 1;
    focusOn(next < 0 ? ADD : editPlaceOf(next));
  };

  return (
    <div ref={container} className="flex flex-col gap-4">
      {!uploads ? (
        <NoStorage />
      ) : isFull ? (
        <PageIsFull max={max} hasFocus={hasUploaded} />
      ) : (
        <PictureDrop
          place={ADD}
          title={uploading === undefined ? t('drop') : progressText(uploading)}
          hint={uploading === undefined ? upload('hint') : isolate(uploading.name)}
          isPending={uploading !== undefined}
          onFiles={(files) => {
            void add(files);
          }}
        />
      )}
      <Refusals refusals={refusals} />
      {uploads ? <p className="text-body-small text-text-secondary">{t('rules')}</p> : null}
      <FormError error={order.error} />
      {pictures.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {pictures.map((picture, index) => {
            const title = nameOf(picture, index);
            return (
              // By its place, so that the focus stays on the button of a place while the pictures
              // move: only the image is the picture's own.
              <li key={index} className="flex flex-wrap items-center gap-3 py-3">
                <PictureImage
                  key={picture.id}
                  source={pictureSource({ of: 'team', practiceId }, picture)}
                  alt=""
                  sizes="4.5rem"
                  className="h-[3.375rem] w-[4.5rem] shrink-0 rounded-md bg-bg-subtle object-cover"
                />
                <PictureText picture={picture} isAtTop={picture.id === top?.id} list={list} />
                <div className="ms-auto flex">
                  {pictures.length < 2 ? null : (
                    <MoveButtons
                      list={LIST}
                      index={index}
                      count={pictures.length}
                      upLabel={items('moveUp', { title })}
                      downLabel={items('moveDown', { title })}
                      onMove={(to, way) => {
                        void move(index, to, way);
                      }}
                    />
                  )}
                  <DialogTrigger>
                    <Button
                      variant="ghost"
                      size="icon"
                      data-place={editPlaceOf(index)}
                      aria-label={items('edit', { title })}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <DialogContent title={t('editTitle')} description={t('editBody')} size="medium">
                      {(close) => (
                        <PictureForm
                          picture={picture}
                          list={list}
                          onDescribed={(described) => {
                            void change((current) =>
                              current.map((each) => (each.id === described.id ? described : each)),
                            );
                            setNews(t('savedNews'));
                            close();
                          }}
                          onRemoved={(gone) => {
                            close();
                            leave(gone, index);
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
      ) : uploads ? (
        <p className="text-body-default text-text-secondary">{t('empty')}</p>
      ) : null}
      <p role="status" className="sr-only">
        {news}
      </p>
    </div>
  );
}

/**
 * The pictures of the practice's page (W20, BR-22): adding, ordering, describing and removing them.
 * Each change is on the page at once and not with the save bar, because a file is kept or deleted
 * the moment it is.
 */
export function PracticePictures(): ReactNode {
  const t = useTranslations('dashboard.pictures');
  const { practiceId } = useDesk();
  const pictures = useListPracticePictures(practiceId, { query: { retry: false } });
  return (
    <SettingsCard
      title={t('title')}
      description={t('body', { max: String(pictures.data?.max ?? PICTURES_MAX) })}
    >
      {pictures.data === undefined ? (
        <SettingsWaiting error={pictures.error} />
      ) : (
        <Pictures list={pictures.data} />
      )}
    </SettingsCard>
  );
}
