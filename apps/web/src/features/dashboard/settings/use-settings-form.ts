'use client';

import { isApiError, type ApiFieldError } from '@medibooker/api-client';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ZodType } from 'zod';
import { usePracticeFrame } from '../desk-context';
import { useInvalidatePractice } from '../setup-parts';
import type { SaveBarProps } from './save-bar';
import { isEmpty, refusalOf } from './settings-view';

/** What takes the focus when something is wrong: a field, or the button that opens an entry. */
const REFUSED = '[aria-invalid="true"], [data-refused="true"]';

/** What is wrong, by the field's name as the API writes it: `name.ar`, `phone`. */
export type FieldTexts = Readonly<Record<string, string>>;

interface SettingsFormOptions<Saved, Draft, Patch> {
  readonly saved: Saved;
  readonly queryKey: QueryKey;
  readonly draftOf: (saved: Saved) => Draft;
  readonly changesOf: (saved: Saved, draft: Draft) => Patch;
  /** The API's own schema of what `send` sends (ADR 0012). */
  readonly schema: ZodType;
  readonly send: (patch: Patch) => Promise<Saved>;
  /** What a refused field says; undefined leaves it to the save bar. */
  readonly messageOf: (error: ApiFieldError) => string | undefined;
  /** Before the refused fields show, such as to open the tab one of them is on. */
  readonly onRefused?: (errors: FieldTexts) => void;
  readonly onSaved?: (saved: Saved) => void;
}

export interface SettingsForm<Draft> {
  readonly ref: RefObject<HTMLFormElement | null>;
  /** What the page shows: what is saved, with what was changed since. */
  readonly draft: Draft;
  readonly errors: FieldTexts;
  /** Changes some fields, and takes back what was said about `field`, or a list's entries. */
  readonly change: (edits: Partial<Draft>, field?: string) => void;
  /** Shows what is wrong and moves the focus to the first of it. */
  readonly refuse: (errors: FieldTexts) => void;
  readonly submit: () => void;
  readonly bar: SaveBarProps;
}

/**
 * A page of settings (M01) that is saved as a whole with its save bar. It keeps only what someone
 * changed, over what is saved, and sends only that: the changes of somebody else stay. The rules are
 * the API's: its schema is asked first and the API itself for the rest, and what either refuses
 * stands at its field.
 */
export function useSettingsForm<Saved, Draft extends object, Patch extends object>({
  saved,
  queryKey,
  draftOf,
  changesOf,
  schema,
  send,
  messageOf,
  onRefused,
  onSaved,
}: SettingsFormOptions<Saved, Draft, Patch>): SettingsForm<Draft> {
  const queryClient = useQueryClient();
  const invalidate = useInvalidatePractice();
  const { refresh } = usePracticeFrame();
  const ref = useRef<HTMLFormElement>(null);
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const [errors, setErrors] = useState<FieldTexts>({});
  const [refusals, setRefusals] = useState(0);

  const draft: Draft = { ...draftOf(saved), ...edits };
  const changes = changesOf(saved, draft);
  const isUnsaved = !isEmpty(changes);

  useEffect(() => {
    if (refusals > 0) ref.current?.querySelector<HTMLElement>(REFUSED)?.focus();
  }, [refusals]);

  const refuse = (found: FieldTexts): void => {
    onRefused?.(found);
    setErrors(found);
    setRefusals((count) => count + 1);
  };

  const mutation = useMutation({
    mutationFn: async ({ patch }: { readonly patch: Patch; readonly sent: Partial<Draft> }) => {
      const checked = schema.safeParse(patch, { reportInput: true });
      if (!checked.success) throw refusalOf(checked.error.issues);
      return await send(patch);
    },
    onSuccess: (next, { sent }) => {
      queryClient.setQueryData(queryKey, next);
      // What was typed while this ran is not saved yet.
      setEdits((current) => (current === sent ? {} : current));
      setErrors({});
      onSaved?.(next);
      void invalidate();
      void refresh();
    },
    onError: (failure) => {
      if (!isApiError(failure)) return;
      const found: Record<string, string> = {};
      for (const error of failure.fieldErrors) {
        const text = messageOf(error);
        if (text !== undefined) found[error.field] ??= text;
      }
      refuse(found);
    },
  });

  return {
    ref,
    draft,
    errors,
    refuse,
    change: (next, field) => {
      setEdits({ ...edits, ...next });
      if (field !== undefined) {
        const isLeft = ([name]: [string, string]): boolean =>
          name !== field && !name.startsWith(`${field}[`);
        setErrors(Object.fromEntries(Object.entries(errors).filter(isLeft)));
      }
      // Never a save that still runs: its answer is needed.
      if (mutation.isError) mutation.reset();
    },
    submit: () => {
      if (isUnsaved && !mutation.isPending) mutation.mutate({ patch: changes, sent: edits });
    },
    bar: {
      isUnsaved,
      isPending: mutation.isPending,
      error: mutation.error,
      onDiscard: () => {
        setEdits({});
        setErrors({});
        mutation.reset();
      },
    },
  };
}
