'use client';

import {
  isApiError,
  resendStaffInvitation,
  revokeStaffInvitation,
  useCreateStaffInvitation,
  type StaffInvitationDto,
  type StaffInvitationsDto,
  type TeamDto,
} from '@medibooker/api-client';
import { CreateStaffInvitationBody } from '@medibooker/api-client/zod';
import { isLocale, isolate, isolateLtr } from '@medibooker/i18n';
import { Send, UserPlus, X, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { Label } from 'react-aria-components';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { TextField } from '@/components/ui/text-field';
import { practiceFormat, type PracticeFormat } from '@/lib/format';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { PersonCell } from './person-cell';
import { Question } from './question';
import { RowMenu } from './row-menu';
import { languageName } from './setup-view';
import { useAfterTeamChange } from './team-queries';
import { freeDoctorsOf, invitationOf, inviteLocaleOf } from './team-view';

const LABEL = 'text-label-default text-text-primary';
const HEADER = 'px-5 py-3 text-start text-label-small text-text-secondary';
/** The key of "link later" among the doctors: no doctor has it, as theirs are UUIDs. */
const LATER = 'later';

/**
 * The invitation form (W16, D17): the address, the base role, for a doctor the doctor, practice
 * management and the language of the e-mail. The API refuses a member (ALREADY_A_MEMBER), a second
 * open invitation of one address (ALREADY_INVITED) and more than its cap (INVITATION_LIMIT_REACHED).
 */
function InviteForm({
  team,
  locales,
  onCancel,
  onSent,
}: {
  readonly team: TeamDto;
  readonly locales: readonly string[];
  readonly onCancel: () => void;
  readonly onSent: (email: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.inviteForm');
  const locale = useLocale();
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const create = useCreateStaffInvitation({ mutation: { onSettled: afterChange } });
  const offered = locales.filter(isLocale);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'STAFF' | 'DOCTOR'>('STAFF');
  const [doctorId, setDoctorId] = useState(LATER);
  const [managesPractice, setManagesPractice] = useState(false);
  const [language, setLanguage] = useState(inviteLocaleOf(locales, locale));
  const [invalid, setInvalid] = useState(false);
  const managementHintId = useId();
  const choices = freeDoctorsOf(team);
  const refusedEmail =
    isApiError(create.error) && create.error.fieldErrors.some(({ field }) => field === 'email');
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        // The contract's own rule of an address (ADR 0012): what the API would refuse is not sent.
        if (!CreateStaffInvitationBody.shape.email.safeParse(email.trim()).success) {
          setInvalid(true);
          return;
        }
        create.mutate(
          {
            practiceId,
            data: invitationOf({
              email,
              role,
              managesPractice,
              doctorId: doctorId === LATER ? null : doctorId,
              locale: language,
            }),
          },
          {
            onSuccess: (invitation) => {
              onSent(invitation.email);
            },
          },
        );
      }}
    >
      <FormError error={create.error} fields={['email']} />
      <TextField
        label={t('email')}
        hint={t('emailHint')}
        type="email"
        value={email}
        onChange={(value) => {
          setEmail(value);
          setInvalid(false);
          if (create.error !== null) create.reset();
        }}
        autoComplete="off"
        dir="ltr"
        isRequired
        error={invalid || refusedEmail ? t('invalidEmail') : undefined}
      />
      <RadioGroup
        label={t('role')}
        value={role}
        onChange={(value) => {
          setRole(value === 'DOCTOR' ? 'DOCTOR' : 'STAFF');
        }}
      >
        <Radio value="STAFF">{t('staff')}</Radio>
        <Radio value="DOCTOR">{t('doctor')}</Radio>
      </RadioGroup>
      {role === 'DOCTOR' ? (
        <Select
          value={doctorId}
          onChange={(key) => {
            if (key !== null) setDoctorId(String(key));
          }}
          disabledKeys={choices.filter(({ taken }) => taken).map(({ id }) => id)}
        >
          <Label className={LABEL}>{t('doctorLink')}</Label>
          <SelectTrigger className="mt-2" />
          <SelectContent>
            <SelectItem id={LATER}>{t('linkLater')}</SelectItem>
            {choices.map(({ id, name, taken }) => (
              <SelectItem key={id} id={id} textValue={name}>
                {taken ? t('linkedElsewhere', { name: isolate(name) }) : <bdi>{name}</bdi>}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      <div className="flex flex-col gap-1">
        <Checkbox
          isSelected={managesPractice}
          onChange={setManagesPractice}
          aria-describedby={managementHintId}
        >
          {t('management')}
        </Checkbox>
        <p id={managementHintId} className="text-body-small text-text-secondary">
          {t('managementHint')}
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
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button variant="outline" isDisabled={create.isPending} onPress={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" isPending={create.isPending}>
          <Send aria-hidden data-icon="inline-start" />
          {t('send')}
        </Button>
      </div>
    </form>
  );
}

/** W16 behind the page's Invite button. */
export function InviteDialog({
  team,
  locales,
  onDone,
}: {
  readonly team: TeamDto;
  readonly locales: readonly string[];
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.team');
  const form = useTranslations('dashboard.inviteForm');
  const [isOpen, setOpen] = useState(false);
  return (
    <DialogTrigger isOpen={isOpen} onOpenChange={setOpen}>
      <Button>
        <UserPlus aria-hidden data-icon="inline-start" />
        {t('invite')}
      </Button>
      <DialogContent title={form('title')} description={form('description')} size="medium">
        {(close) => (
          <InviteForm
            team={team}
            locales={locales}
            onCancel={close}
            onSent={(email) => {
              close();
              onDone(t('invitedNews', { email: isolateLtr(email) }));
            }}
          />
        )}
      </DialogContent>
    </DialogTrigger>
  );
}

/** What an action on an invitation is called, asks and does, and what the page says after it. */
interface InvitationActionKind {
  readonly label: 'resend' | 'withdraw';
  readonly title: 'resendTitle' | 'withdrawTitle';
  readonly body: 'resendBody' | 'withdrawBody';
  readonly news: 'resentNews' | 'withdrawnNews';
  readonly Icon: LucideIcon;
  readonly tone: 'default' | 'danger';
  readonly run: (practiceId: string, invitationId: string) => Promise<unknown>;
}

type InvitationAction = 'resend' | 'withdraw';

const ACTIONS: Readonly<Record<InvitationAction, InvitationActionKind>> = {
  resend: {
    label: 'resend',
    title: 'resendTitle',
    body: 'resendBody',
    news: 'resentNews',
    Icon: Send,
    tone: 'default',
    run: resendStaffInvitation,
  },
  withdraw: {
    label: 'withdraw',
    title: 'withdrawTitle',
    body: 'withdrawBody',
    news: 'withdrawnNews',
    Icon: X,
    tone: 'danger',
    run: revokeStaffInvitation,
  },
};

/** Sending again and withdrawing: each asks first, because each is an e-mail or ends a link. */
function InvitationQuestion({
  invitation,
  action,
  onDone,
  onClose,
}: {
  readonly invitation: StaffInvitationDto;
  readonly action: InvitationAction;
  readonly onDone: (news: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.invitations');
  const team = useTranslations('dashboard.team');
  const ask = useTranslations('dashboard.invitationConfirm');
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const { title, body, label, news, tone, run } = ACTIONS[action];
  const email = isolateLtr(invitation.email);
  return (
    <Question
      title={ask(title, { email })}
      body={ask(body)}
      confirm={t(label)}
      keep={ask('cancel')}
      tone={tone}
      act={() => run(practiceId, invitation.id)}
      onDone={() => {
        onDone(team(news, { email }));
      }}
      onSettled={afterChange}
      onClose={onClose}
    />
  );
}

function InvitationRow({
  invitation,
  format,
  onAction,
}: {
  readonly invitation: StaffInvitationDto;
  readonly format: PracticeFormat;
  readonly onAction: (action: InvitationAction) => void;
}): ReactNode {
  const t = useTranslations('dashboard.invitations');
  const team = useTranslations('dashboard.team');
  const shell = useTranslations('dashboard.shell');
  const actions: readonly InvitationAction[] = invitation.canResend
    ? ['resend', 'withdraw']
    : ['withdraw'];
  return (
    <tr className="border-t border-border-subtle align-middle">
      <th scope="row" className="px-5 py-4 text-start font-normal">
        <PersonCell name={null} email={invitation.email} />
      </th>
      <td className="px-5 py-4">
        <span className="flex flex-col items-start gap-1">
          <span className="text-body-default text-text-primary">
            {shell('role', { role: invitation.role })}
          </span>
          {invitation.managesPractice ? <Badge variant="info">{shell('management')}</Badge> : null}
        </span>
      </td>
      <td className="px-5 py-4 text-body-default text-text-primary">
        {invitation.doctor !== null ? (
          <bdi>{invitation.doctor.name}</bdi>
        ) : (
          <span className="text-text-secondary">
            {invitation.role === 'DOCTOR' ? t('linkedLater') : t('none')}
          </span>
        )}
      </td>
      <td className="px-5 py-4">
        {invitation.expired ? (
          <Badge variant="neutral">{t('expired')}</Badge>
        ) : (
          <span className="text-body-default text-text-primary">
            {t('validUntil', {
              date: format.calendarDate(format.instantDate(invitation.expiresAt)),
            })}
          </span>
        )}
      </td>
      <td className="px-3 py-4 text-end">
        <RowMenu
          label={team('actionsFor', { name: isolateLtr(invitation.email) })}
          actions={actions.map((id) => ({
            id,
            label: t(ACTIONS[id].label),
            Icon: ACTIONS[id].Icon,
            tone: ACTIONS[id].tone,
          }))}
          onAction={onAction}
        />
      </td>
    </tr>
  );
}

/** The open invitations of W15: the address, the place, the doctor and how long the link works. */
export function InvitationsPanel({
  list,
  onDone,
}: {
  readonly list: StaffInvitationsDto;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.invitations');
  const team = useTranslations('dashboard.team');
  const locale = useLocale();
  const [asked, setAsked] = useState<
    { readonly invitation: StaffInvitationDto; readonly action: InvitationAction } | undefined
  >(undefined);
  const format = practiceFormat(locale, list);
  return (
    <>
      <section
        aria-label={t('table')}
        className="relative overflow-x-auto rounded-lg border border-border-subtle bg-bg-surface"
      >
        {list.invitations.length === 0 ? (
          <p className="p-4 text-body-default text-text-secondary">{t('empty')}</p>
        ) : (
          <table className="w-full min-w-[52rem] text-start">
            <caption className="sr-only">{t('table')}</caption>
            <thead className="bg-bg-subtle">
              <tr>
                <th scope="col" className={HEADER}>
                  {t('address')}
                </th>
                <th scope="col" className={HEADER}>
                  {t('role')}
                </th>
                <th scope="col" className={HEADER}>
                  {t('doctor')}
                </th>
                <th scope="col" className={HEADER}>
                  {t('validity')}
                </th>
                <th scope="col" className={HEADER}>
                  <span className="sr-only">{team('actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.invitations.map((invitation) => (
                <InvitationRow
                  key={invitation.id}
                  invitation={invitation}
                  format={format}
                  onAction={(action) => {
                    setAsked({ invitation, action });
                  }}
                />
              ))}
            </tbody>
          </table>
        )}
      </section>
      {asked === undefined ? null : (
        <InvitationQuestion
          {...asked}
          onDone={onDone}
          onClose={() => {
            setAsked(undefined);
          }}
        />
      )}
    </>
  );
}
