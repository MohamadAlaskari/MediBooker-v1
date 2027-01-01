'use client';

import {
  endSupportAccess,
  isApiError,
  resendSupportAccess,
  useGrantSupportAccess,
  type SupportAccessDto,
  type SupportGrantDto,
} from '@medibooker/api-client';
import { GrantSupportAccessBody } from '@medibooker/api-client/zod';
import { isLocale, isolate, isolateLtr } from '@medibooker/i18n';
import { History, LifeBuoy, Send, UserX, X, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Label } from 'react-aria-components';
import { ToneAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { TableRegion } from '@/components/ui/table-region';
import { TextAreaField, TextField } from '@/components/ui/text-field';
import { practiceFormat, type PracticeFormat } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { PersonCell } from './person-cell';
import { Question } from './question';
import { RowMenu } from './row-menu';
import { languageName } from './setup-view';
import {
  endOf,
  grantActionsOf,
  grantToSend,
  lengthInWords,
  lengthsOf,
  SUPPORT_AREAS,
  supportNameOf,
  usualLengthOf,
  type GrantAction,
} from './support-grant-view';
import { useAfterTeamChange } from './team-queries';
import { inviteLocaleOf } from './team-view';

const LABEL = 'text-label-default text-text-primary';
const HEADER = 'px-5 py-3 text-start text-label-small whitespace-nowrap text-text-secondary';
const CELL = 'px-5 py-4 text-body-default text-text-primary';
const META = 'text-body-small text-text-secondary';
/** As long as the API takes a reason (`MAX_REASON_LENGTH`). */
const REASON_MAX = 300;
/** How often the form says anew when the access would end. */
const CLOCK_MS = 30_000;
/** What the form says in its own words: the API's texts of these codes speak of the team. */
const OWN_ERRORS = {
  ALREADY_A_MEMBER: { title: 'memberTitle', body: 'memberBody' },
  ALREADY_INVITED: { title: 'invitedTitle', body: 'invitedBody' },
} as const;

function GrantError({ error }: { readonly error: unknown }): ReactNode {
  const t = useTranslations('dashboard.supportForm');
  const own =
    isApiError(error) && (error.code === 'ALREADY_A_MEMBER' || error.code === 'ALREADY_INVITED')
      ? OWN_ERRORS[error.code]
      : undefined;
  if (own === undefined) return <FormError error={error} fields={['email', 'reason']} />;
  return (
    <ToneAlert tone="danger" role="alert" title={t(own.title)}>
      {t(own.body)}
    </ToneAlert>
  );
}

/**
 * The form of a new access (W25, ADR 0005 §9.4): for whom, why, what it opens and for how long. The
 * API keeps the longest time and one open access per address.
 */
function GrantForm({
  support,
  onCancel,
  onGranted,
}: {
  readonly support: SupportAccessDto;
  readonly onCancel: () => void;
  readonly onGranted: (grant: SupportGrantDto) => void;
}): ReactNode {
  const t = useTranslations('dashboard.supportForm');
  const access = useTranslations('dashboard.supportAccess');
  const page = useTranslations('dashboard.page');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  // Its request holds the reason: kept no longer than the dialog shows it.
  const grant = useGrantSupportAccess({ mutation: { gcTime: 0, onSettled: afterChange } });
  const format = practiceFormat(locale, support);
  const offered = support.locales.filter(isLocale);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [areas, setAreas] = useState<SupportGrantDto['areas']>([]);
  const [hours, setHours] = useState(usualLengthOf(support.maxHours));
  const [language, setLanguage] = useState(inviteLocaleOf(support.locales, locale));
  // Checked when it is sent, and from then on with every change.
  const [isChecked, setChecked] = useState(false);
  const [refusals, setRefusals] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const areasId = useId();
  const now = useNow(CLOCK_MS);
  useEffect(() => {
    if (refusals > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refusals]);

  const isRefused = (field: string): boolean =>
    isApiError(grant.error) && grant.error.fieldErrors.some((error) => error.field === field);
  const choice = { email, reason, areas, hours, locale: language };
  const isAddress = GrantSupportAccessBody.shape.email.safeParse(email.trim()).success;
  const isReason = grantToSend({ ...choice, areas: SUPPORT_AREAS }) !== undefined;
  const wrong = {
    email: (isChecked && !isAddress) || isRefused('email'),
    reason: (isChecked && !isReason) || isRefused('reason'),
    areas: isChecked && areas.length === 0,
  };
  /** What was refused was the form as it stood. */
  const changed = (): void => {
    if (grant.error !== null) grant.reset();
  };
  const lengthText = (length: number): string => {
    const { unit, count } = lengthInWords(length);
    return unit === 'days' ? t('days', { days: count }) : t('hours', { hours: count });
  };
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = grantToSend(choice);
        if (data === undefined || !isAddress) {
          setChecked(true);
          setRefusals((count) => count + 1);
          return;
        }
        grant.mutate(
          { practiceId, data },
          {
            onSuccess: onGranted,
            onError: () => {
              setRefusals((count) => count + 1);
            },
          },
        );
      }}
    >
      <GrantError error={grant.error} />
      <TextField
        label={t('email')}
        hint={t('emailHint')}
        type="email"
        value={email}
        onChange={(value) => {
          setEmail(value);
          changed();
        }}
        autoComplete="off"
        dir="ltr"
        isRequired
        error={wrong.email ? t('invalidEmail') : undefined}
      />
      <TextAreaField
        label={t('reason')}
        hint={t('reasonHint')}
        rows={3}
        value={reason}
        onChange={(value) => {
          setReason(value);
          changed();
        }}
        maxLength={REASON_MAX}
        counter={page('counter', { count: String(reason.length), max: String(REASON_MAX) })}
        isRequired
        error={wrong.reason ? t('reasonMissing') : undefined}
      />
      <div role="group" aria-labelledby={areasId} className="flex flex-col gap-1">
        <p id={areasId} className={LABEL}>
          {t('areas')}
        </p>
        {SUPPORT_AREAS.map((area, index) => (
          <AreaChoice
            key={area}
            label={access('area', { area })}
            hint={area === 'SETTINGS' ? t('settingsHint') : t('deskHint')}
            isSelected={areas.includes(area)}
            // One of them is missing, not each: the first says it.
            error={wrong.areas && index === 0 ? t('areasMissing') : undefined}
            onChange={(isSelected) => {
              setAreas(isSelected ? [...areas, area] : areas.filter((chosen) => chosen !== area));
              changed();
            }}
          />
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 tablet:grid-cols-2">
        <div>
          <Select
            value={hours}
            onChange={(key) => {
              setHours(Number(key));
              changed();
            }}
          >
            <Label className={LABEL}>{t('duration')}</Label>
            <SelectTrigger className="mt-2" />
            <SelectContent>
              {lengthsOf(support.maxHours).map((length) => (
                <SelectItem key={length} id={length} textValue={lengthText(length)}>
                  {lengthText(length)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className={`mt-2 ${META}`}>
            {t('ends', { at: format.momentWithWeekday(endOf(now, hours)) })}
          </p>
        </div>
        <Select
          value={language}
          onChange={(key) => {
            const chosen = String(key);
            if (isLocale(chosen)) setLanguage(chosen);
          }}
        >
          <Label className={LABEL}>{t('language')}</Label>
          <SelectTrigger className="mt-2" />
          <SelectContent>
            {(offered.length === 0 ? [language] : offered).map((code) => (
              <SelectItem key={code} id={code} textValue={languageName(code)}>
                <span lang={code}>{languageName(code)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button variant="outline" isDisabled={grant.isPending} onPress={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" isPending={grant.isPending}>
          <Send aria-hidden data-icon="inline-start" />
          {t('send')}
        </Button>
      </div>
    </form>
  );
}

function AreaChoice({
  label,
  hint,
  isSelected,
  error,
  onChange,
}: {
  readonly label: string;
  readonly hint: string;
  readonly isSelected: boolean;
  readonly error: string | undefined;
  readonly onChange: (isSelected: boolean) => void;
}): ReactNode {
  const hintId = useId();
  return (
    <div className="flex flex-col">
      <Checkbox isSelected={isSelected} onChange={onChange} error={error} aria-describedby={hintId}>
        {label}
      </Checkbox>
      <p id={hintId} className={META}>
        {hint}
      </p>
    </div>
  );
}

function GrantDialog({
  support,
  onDone,
}: {
  readonly support: SupportAccessDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.supportAccess');
  const form = useTranslations('dashboard.supportForm');
  const [isOpen, setOpen] = useState(false);
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
      <Button>
        <LifeBuoy aria-hidden data-icon="inline-start" />
        {t('grant')}
      </Button>
      <DialogContent title={form('title')} description={form('description')} size="medium">
        {(close) => (
          <GrantForm
            support={support}
            onCancel={close}
            onGranted={({ email }) => {
              close();
              onDone(t('grantedNews', { email: isolateLtr(email) }));
            }}
          />
        )}
      </DialogContent>
    </DialogTrigger>
  );
}

/** What an action on a grant is called and looks like in the menu of its row. */
export const GRANT_ACTIONS: Readonly<
  Record<GrantAction, { readonly Icon: LucideIcon; readonly tone: 'default' | 'danger' }>
> = {
  end: { Icon: UserX, tone: 'danger' },
  resend: { Icon: Send, tone: 'default' },
  withdraw: { Icon: X, tone: 'danger' },
};

/** Ending an access, sending its e-mail again and withdrawing it: each asks first. */
export function GrantQuestion({
  grant,
  action,
  onDone,
  onClose,
}: {
  readonly grant: SupportGrantDto;
  readonly action: GrantAction;
  readonly onDone: (news: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.supportAccess');
  const ask = useTranslations('dashboard.supportConfirm');
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const email = isolateLtr(grant.email);
  const name = grant.name === null ? email : isolate(supportNameOf(grant));
  const end = (): Promise<SupportGrantDto> => endSupportAccess(practiceId, grant.id);
  const words = {
    end: {
      title: ask('endTitle', { name }),
      body: ask('endBody', { name }),
      confirm: ask('end'),
      keep: ask('keep'),
      news: t('endedNews', { name }),
      act: end,
    },
    withdraw: {
      title: ask('withdrawTitle', { email }),
      body: ask('withdrawBody'),
      confirm: ask('withdraw'),
      keep: ask('keep'),
      news: t('withdrawnNews', { email }),
      act: end,
    },
    resend: {
      title: ask('resendTitle', { email }),
      body: ask('resendBody'),
      confirm: ask('resend'),
      keep: ask('cancel'),
      news: t('resentNews', { email }),
      act: (): Promise<SupportGrantDto> => resendSupportAccess(practiceId, grant.id),
    },
  }[action];
  return (
    <Question
      title={words.title}
      body={words.body}
      confirm={words.confirm}
      keep={words.keep}
      tone={GRANT_ACTIONS[action].tone}
      act={words.act}
      onDone={() => {
        onDone(words.news);
      }}
      onSettled={afterChange}
      onClose={onClose}
    />
  );
}

function StatusCell({
  grant,
  format,
}: {
  readonly grant: SupportGrantDto;
  readonly format: PracticeFormat;
}): ReactNode {
  const t = useTranslations('dashboard.supportAccess');
  const { state } = grant;
  const over = format.moment(grant.endedAt ?? grant.endsAt);
  const at = format.moment(grant.endsAt);
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge variant={state === 'ACTIVE' ? 'success' : state === 'INVITED' ? 'info' : 'neutral'}>
        {t('state', { state })}
      </Badge>
      <span className={META}>
        {state === 'ACTIVE'
          ? t('until', { at })
          : state === 'INVITED'
            ? t('endsLatest', { at })
            : grant.endedBy === null
              ? over
              : t('endedBy', { at: over, name: isolate(grant.endedBy) })}
      </span>
    </span>
  );
}

function GrantRow({
  grant,
  format,
  onAction,
}: {
  readonly grant: SupportGrantDto;
  readonly format: PracticeFormat;
  readonly onAction: (action: GrantAction) => void;
}): ReactNode {
  const t = useTranslations('dashboard.supportAccess');
  const team = useTranslations('dashboard.team');
  const actions = grantActionsOf(grant);
  const granted = format.moment(grant.createdAt);
  const label = (action: GrantAction): string =>
    action === 'end' ? team('endSupport') : action === 'resend' ? t('resend') : t('withdraw');
  return (
    <tr className="border-t border-border-subtle align-middle">
      <th scope="row" className="px-5 py-4 text-start font-normal">
        <PersonCell
          name={grant.name}
          email={grant.email}
          noName={
            grant.acceptedAt !== null
              ? team('noName')
              : grant.state === 'INVITED'
                ? t('notAccepted')
                : t('neverAccepted')
          }
        />
      </th>
      <td className={CELL}>
        <ul className="flex flex-col gap-1">
          {grant.areas.map((area) => (
            <li key={area}>{t('area', { area })}</li>
          ))}
        </ul>
      </td>
      <td className={CELL}>
        {grant.reason === null ? (
          <p className="text-text-secondary">{t('reasonUnreadable')}</p>
        ) : (
          <p dir="auto" className="wrap-anywhere whitespace-pre-line">
            {grant.reason}
          </p>
        )}
        <p className={`mt-1 ${META}`}>
          {grant.grantedBy === null
            ? t('grantedAt', { at: granted })
            : t('grantedBy', { name: isolate(grant.grantedBy), at: granted })}
        </p>
      </td>
      <td className={CELL}>
        <StatusCell grant={grant} format={format} />
      </td>
      <td className="px-3 py-4 text-end">
        {actions.length === 0 ? null : (
          <RowMenu
            label={team('actionsFor', { name: isolate(supportNameOf(grant)) })}
            actions={actions.map((id) => ({ id, label: label(id), ...GRANT_ACTIONS[id] }))}
            onAction={onAction}
          />
        )}
      </td>
    </tr>
  );
}

/**
 * The support accesses of W15 (M03 part 3b): who was let in, why, to what and until when, those that
 * are over too, and letting someone in. Where the installation allows none any more, only what was.
 */
export function SupportPanel({
  support,
  onDone,
}: {
  readonly support: SupportAccessDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.supportAccess');
  const team = useTranslations('dashboard.team');
  const locale = useLocale();
  const format = practiceFormat(locale, support);
  const [asked, setAsked] = useState<
    { readonly grant: SupportGrantDto; readonly action: GrantAction } | undefined
  >(undefined);
  const head = (text: string): ReactNode => (
    <th scope="col" className={HEADER}>
      {text}
    </th>
  );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-end gap-4">
        <ToneAlert
          tone={support.enabled ? 'info' : 'warning'}
          title={support.enabled ? t('hintTitle') : t('offTitle')}
          className="w-auto min-w-[min(100%,20rem)] flex-1"
        >
          {support.enabled ? t('hintBody') : t('offBody')}
        </ToneAlert>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton variant="ghost" href={`/${locale}/dashboard/settings/audit-log#support`}>
            <History aria-hidden data-icon="inline-start" />
            {t('showLog')}
          </LinkButton>
          {support.enabled ? <GrantDialog support={support} onDone={onDone} /> : null}
        </div>
      </div>
      <TableRegion
        label={t('table')}
        hasStops={support.grants.some((grant) => grantActionsOf(grant).length > 0)}
      >
        {support.grants.length === 0 ? (
          <EmptyState Icon={LifeBuoy} title={t('emptyTitle')}>
            {t('emptyBody')}
          </EmptyState>
        ) : (
          <table className="w-full min-w-[60rem] text-start">
            <caption className="sr-only">{t('table')}</caption>
            <thead className="bg-bg-subtle">
              <tr>
                {head(t('person'))}
                {head(t('mayOpen'))}
                {head(t('reason'))}
                {head(t('status'))}
                <th scope="col" className={HEADER}>
                  <span className="sr-only">{team('actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {support.grants.map((grant) => (
                <GrantRow
                  key={grant.id}
                  grant={grant}
                  format={format}
                  onAction={(action) => {
                    setAsked({ grant, action });
                  }}
                />
              ))}
            </tbody>
          </table>
        )}
      </TableRegion>
      {asked === undefined ? null : (
        <GrantQuestion
          grant={asked.grant}
          action={asked.action}
          onDone={onDone}
          onClose={() => {
            setAsked(undefined);
          }}
        />
      )}
    </div>
  );
}
