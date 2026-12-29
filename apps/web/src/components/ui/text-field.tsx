'use client';

import { Eye, EyeOff, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode, type Ref } from 'react';
import {
  FieldError,
  Group,
  Input,
  Label,
  Text,
  TextArea,
  TextField as TextFieldPrimitive,
  type TextFieldProps as TextFieldPrimitiveProps,
} from 'react-aria-components';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const FIELD = 'grid grid-cols-1 gap-2 text-start';
const LABEL = 'text-label-default text-text-primary';
const HINT = 'text-body-small text-text-secondary';
const CONTROL =
  'min-h-12 rounded-md border border-border-strong bg-bg-surface text-body-default text-text-primary';
/** Two pixels wide without moving what is typed: a second line inside the border. */
const INVALID =
  'data-[invalid]:border-border-danger data-[invalid]:inset-ring data-[invalid]:inset-ring-border-danger';
const FOCUS_RING =
  'data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[focus-visible]:outline-border-focus';

/** What is wrong, in the place of the hint: it says what to do itself. */
function ErrorText({ children }: { readonly children: string | undefined }): ReactNode {
  return (
    <FieldError className="flex items-start gap-2 text-body-small text-text-danger">
      <TriangleAlert aria-hidden className="mt-px size-4 shrink-0" />
      <span className="min-w-0">{children}</span>
    </FieldError>
  );
}

interface TextFieldProps extends Omit<TextFieldPrimitiveProps, 'className' | 'children'> {
  readonly label: string;
  readonly hint?: string | undefined;
  /** Translated, and shown as long as it is set. */
  readonly error?: string | undefined;
  readonly inputRef?: Ref<HTMLInputElement> | undefined;
  readonly autoComplete?: string;
  readonly inputMode?: 'email' | 'text' | 'tel' | 'numeric' | 'url';
  /**
   * For a value that reads left to right in every language, such as a code or a phone number: it
   * stands at the start of the line of the page all the same.
   */
  readonly dir?: 'ltr' | 'rtl';
  /** The language of what is typed, when it is not the page's: a text per language (W13). */
  readonly lang?: string;
  readonly className?: string;
}

/** The Text Field of Figma, on React Aria (ADR 0007): the label, hint and error are all linked. */
export function TextField({
  label,
  hint,
  error,
  inputRef,
  autoComplete,
  inputMode,
  dir,
  lang,
  className,
  ...props
}: TextFieldProps): ReactNode {
  return (
    <TextFieldPrimitive
      data-slot="text-field"
      validationBehavior="aria"
      isInvalid={error !== undefined}
      className={cn(FIELD, className)}
      {...props}
    >
      <Label className={LABEL}>{label}</Label>
      <Input
        ref={inputRef}
        autoComplete={autoComplete}
        inputMode={inputMode}
        dir={dir}
        lang={lang}
        // A browser's spell check can send what is typed to a service. Nothing here needs it.
        spellCheck={false}
        className={cn(
          CONTROL,
          FOCUS_RING,
          INVALID,
          'w-full px-4',
          dir === 'ltr' && lang === undefined && 'rtl:text-end',
        )}
      />
      {hint === undefined || error !== undefined ? null : (
        <Text slot="description" className={HINT}>
          {hint}
        </Text>
      )}
      <ErrorText>{error}</ErrorText>
    </TextFieldPrimitive>
  );
}

interface TextAreaFieldProps extends Omit<
  TextFieldProps,
  'inputRef' | 'autoComplete' | 'inputMode'
> {
  /** For a page that moves the focus here, when the API refuses what was written. */
  readonly inputRef?: Ref<HTMLTextAreaElement> | undefined;
  /** How much is written of how much fits: "71 / 500". */
  readonly counter?: string | undefined;
  /** How many lines it shows at first; a person can pull it larger. */
  readonly rows?: number;
}

/** The same field over several lines. */
export function TextAreaField({
  label,
  hint,
  error,
  counter,
  rows = 4,
  inputRef,
  dir,
  lang,
  className,
  ...props
}: TextAreaFieldProps): ReactNode {
  return (
    <TextFieldPrimitive
      data-slot="text-area-field"
      validationBehavior="aria"
      isInvalid={error !== undefined}
      className={cn(FIELD, className)}
      {...props}
    >
      <Label className={LABEL}>{label}</Label>
      <TextArea
        ref={inputRef}
        dir={dir}
        lang={lang}
        spellCheck={false}
        rows={rows}
        className={cn(CONTROL, FOCUS_RING, INVALID, 'w-full px-4 py-3')}
      />
      <div className="flex items-start gap-2">
        <ErrorText>{error}</ErrorText>
        {hint === undefined && counter === undefined ? null : (
          <Text slot="description" className={cn(HINT, 'flex grow justify-between gap-2')}>
            <span className="min-w-0">{error === undefined ? hint : null}</span>
            {counter === undefined ? null : (
              <bdi dir="ltr" className="shrink-0 text-caption">
                {counter}
              </bdi>
            )}
          </Text>
        )}
      </div>
    </TextFieldPrimitive>
  );
}

interface PasswordFieldProps extends Omit<TextFieldProps, 'type' | 'inputMode'> {
  readonly showLabel: string;
  readonly hideLabel: string;
}

/** A password field whose text can be shown, so a long passphrase can be checked before sending. */
export function PasswordField({
  label,
  hint,
  error,
  inputRef,
  autoComplete,
  showLabel,
  hideLabel,
  className,
  ...props
}: PasswordFieldProps): ReactNode {
  const [shown, setShown] = useState(false);
  return (
    <TextFieldPrimitive
      data-slot="password-field"
      type={shown ? 'text' : 'password'}
      validationBehavior="aria"
      isInvalid={error !== undefined}
      className={cn(FIELD, className)}
      {...props}
    >
      <Label className={LABEL}>{label}</Label>
      <Group
        className={cn(
          CONTROL,
          INVALID,
          'flex items-center has-[input[data-focused]]:outline-2 has-[input[data-focused]]:outline-offset-2 has-[input[data-focused]]:outline-border-focus',
        )}
      >
        <Input
          ref={inputRef}
          autoComplete={autoComplete}
          // A password has no spelling or capitals to correct, in any language.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          // The group around it draws the ring, around the button too.
          className="min-h-touch-target min-w-0 flex-1 rounded-md bg-transparent px-4 outline-none"
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={shown ? hideLabel : showLabel}
          aria-pressed={shown}
          onPress={() => {
            setShown(!shown);
          }}
        >
          {shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </Button>
      </Group>
      {hint === undefined || error !== undefined ? null : (
        <Text slot="description" className={HINT}>
          {hint}
        </Text>
      )}
      <ErrorText>{error}</ErrorText>
    </TextFieldPrimitive>
  );
}
