'use client';

import {
  deactivateTeamMember,
  reactivateTeamMember,
  resetTeamSecondFactor,
  useChangeTeamRole,
  type SupportAccessDto,
  type TeamDto,
  type TeamMemberDto,
} from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { KeyRound, Pencil, UserCheck, UserX, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { Label } from 'react-aria-components';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogContent } from '@/components/ui/dialog';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { practiceFormat } from '@/lib/format';
import { FormError } from '../auth/form-parts';
import { useDesk } from './desk-context';
import { PersonCell } from './person-cell';
import { Question } from './question';
import { RowMenu, type RowAction } from './row-menu';
import { runningGrantOf } from './support-grant-view';
import { useAfterTeamChange } from './team-queries';
import { GRANT_ACTIONS, GrantQuestion } from './team-support';
import {
  actionsOf,
  countsOf,
  doctorChoicesOf,
  filterOf,
  inView,
  nameOf,
  roleChangeOf,
  TEAM_FILTERS,
  type MemberAction,
  type TeamFilter,
} from './team-view';

const LABEL = 'text-label-default text-text-primary';
const HEADER = 'px-5 py-3 text-start text-label-small whitespace-nowrap text-text-secondary';
/** The key of "not linked" among the doctors: no doctor has it, as theirs are UUIDs. */
const NO_DOCTOR = 'none';

/**
 * The role form (W15, D17): a base role, for a doctor the doctor it is, and practice management.
 * The API keeps the last person with practice management (LAST_PRACTICE_MANAGER) and one account per
 * doctor (DOCTOR_ALREADY_LINKED); a doctor another account is already is not offered here.
 */
function RoleForm({
  member,
  team,
  onCancel,
  onSaved,
}: {
  readonly member: TeamMemberDto;
  readonly team: TeamDto;
  readonly onCancel: () => void;
  readonly onSaved: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.roleForm');
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const change = useChangeTeamRole({ mutation: { onSettled: afterChange } });
  const [role, setRole] = useState(member.role);
  const [doctorId, setDoctorId] = useState(member.doctor?.id ?? NO_DOCTOR);
  const [managesPractice, setManagesPractice] = useState(member.managesPractice);
  const managementHintId = useId();
  const choices = doctorChoicesOf(team, member);
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate(
          {
            practiceId,
            membershipId: member.id,
            data: roleChangeOf({
              role,
              managesPractice,
              doctorId: doctorId === NO_DOCTOR ? null : doctorId,
            }),
          },
          { onSuccess: onSaved },
        );
      }}
    >
      <FormError error={change.error} />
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
            <SelectItem id={NO_DOCTOR}>{t('notLinked')}</SelectItem>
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
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <Button variant="outline" isDisabled={change.isPending} onPress={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" isPending={change.isPending}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}

/** The role form as a dialog of the list, which a row's menu opens. */
function RoleDialog({
  member,
  team,
  onDone,
  onClose,
}: {
  readonly member: TeamMemberDto;
  readonly team: TeamDto;
  readonly onDone: (news: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.team');
  const form = useTranslations('dashboard.roleForm');
  const name = isolate(nameOf(member));
  return (
    <DialogContent
      title={form('title')}
      description={form('description', { name })}
      size="medium"
      open={{
        isOpen: true,
        onOpenChange: (isOpen) => {
          if (!isOpen) onClose();
        },
      }}
    >
      <RoleForm
        member={member}
        team={team}
        onCancel={onClose}
        onSaved={() => {
          onClose();
          onDone(t('roleNews', { name }));
        }}
      />
    </DialogContent>
  );
}

/** What changes a member's access: how the menu shows it, and what it asks, does and says. */
interface AccessChange {
  readonly label: 'deactivate' | 'reactivate' | 'resetSecondFactor';
  readonly title: 'deactivateTitle' | 'reactivateTitle' | 'resetTitle';
  readonly body: 'deactivateBody' | 'reactivateBody' | 'resetBody';
  readonly news: 'deactivatedNews' | 'reactivatedNews' | 'resetNews';
  readonly Icon: LucideIcon;
  /** In the menu only what takes the access away stands out. */
  readonly menuTone: 'default' | 'danger';
  readonly tone: 'default' | 'danger';
  readonly run: (practiceId: string, membershipId: string) => Promise<TeamMemberDto>;
}

const CHANGES: Readonly<Record<Exclude<MemberAction, 'role'>, AccessChange>> = {
  deactivate: {
    label: 'deactivate',
    title: 'deactivateTitle',
    body: 'deactivateBody',
    news: 'deactivatedNews',
    Icon: UserX,
    menuTone: 'danger',
    tone: 'danger',
    run: deactivateTeamMember,
  },
  reactivate: {
    label: 'reactivate',
    title: 'reactivateTitle',
    body: 'reactivateBody',
    news: 'reactivatedNews',
    Icon: UserCheck,
    menuTone: 'default',
    tone: 'default',
    run: reactivateTeamMember,
  },
  reset: {
    label: 'resetSecondFactor',
    title: 'resetTitle',
    body: 'resetBody',
    news: 'resetNews',
    Icon: KeyRound,
    menuTone: 'default',
    tone: 'danger',
    run: resetTeamSecondFactor,
  },
};

/**
 * Deactivating, reactivating and resetting the second factor (D17): each asks first, because it ends
 * a person's sign-ins or gives access back. The API refuses each on one's own account.
 */
function ChangeQuestion({
  member,
  action,
  onDone,
  onClose,
}: {
  readonly member: TeamMemberDto;
  readonly action: keyof typeof CHANGES;
  readonly onDone: (news: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const t = useTranslations('dashboard.team');
  const ask = useTranslations('dashboard.teamConfirm');
  const { practiceId } = useDesk();
  const afterChange = useAfterTeamChange();
  const { title, body, label, news, tone, run } = CHANGES[action];
  const name = isolate(nameOf(member));
  return (
    <Question
      title={ask(title, { name })}
      body={ask(body)}
      confirm={t(label)}
      keep={ask('cancel')}
      tone={tone}
      act={() => run(practiceId, member.id)}
      onDone={() => {
        onDone(t(news, { name }));
      }}
      onSettled={afterChange}
      onClose={onClose}
    />
  );
}

/** What was chosen in the menu of a row: for the team, or the end of a support access. */
type Chosen = MemberAction | 'end';

function MemberRow({
  member,
  support,
  onAction,
}: {
  readonly member: TeamMemberDto;
  readonly support: SupportAccessDto | undefined;
  readonly onAction: (action: Chosen) => void;
}): ReactNode {
  const t = useTranslations('dashboard.team');
  const shell = useTranslations('dashboard.shell');
  const locale = useLocale();
  const actions: RowAction<Chosen>[] = actionsOf(member).map((id) =>
    id === 'role'
      ? { id, label: t('changeRole'), Icon: Pencil }
      : { id, label: t(CHANGES[id].label), Icon: CHANGES[id].Icon, tone: CHANGES[id].menuTone },
  );
  if (runningGrantOf(member, support) !== undefined) {
    actions.push({ id: 'end', label: t('endSupport'), ...GRANT_ACTIONS.end });
  }
  return (
    <tr className="border-t border-border-subtle align-middle">
      <th scope="row" className="px-5 py-4 text-start font-normal">
        <PersonCell
          name={member.name}
          email={member.email}
          noName={t('noName')}
          badge={member.you ? <Badge variant="brandSubtle">{t('you')}</Badge> : null}
        />
      </th>
      <td className="px-5 py-4">
        {member.supportEndsAt === null ? (
          <span className="flex flex-col items-start gap-1">
            <span className="text-body-default text-text-primary">
              {shell('role', { role: member.role })}
            </span>
            {member.managesPractice ? <Badge variant="info">{shell('management')}</Badge> : null}
          </span>
        ) : (
          <span className="flex flex-col items-start gap-1">
            <Badge variant="warning">{shell('support')}</Badge>
            {support === undefined ? null : (
              <span className="text-body-small whitespace-nowrap text-text-secondary">
                {t('until', {
                  until: practiceFormat(locale, support).moment(member.supportEndsAt),
                })}
              </span>
            )}
          </span>
        )}
      </td>
      <td className="px-5 py-4 text-body-default text-text-primary">
        {member.doctor !== null ? (
          <bdi>{member.doctor.name}</bdi>
        ) : (
          <span className="text-text-secondary">
            {member.role === 'DOCTOR' ? t('notLinked') : t('none')}
          </span>
        )}
      </td>
      <td className="px-5 py-4">
        <Badge variant={member.secondFactor ? 'success' : 'neutral'}>
          {member.secondFactor ? t('secondFactorOn') : t('secondFactorOff')}
        </Badge>
      </td>
      <td className="px-5 py-4">
        <Badge variant={member.active ? 'success' : 'neutral'}>
          {member.active ? t('active') : t('inactive')}
        </Badge>
      </td>
      <td className="px-3 py-4 text-end">
        {actions.length === 0 ? null : (
          <RowMenu
            label={t('actionsFor', { name: isolate(nameOf(member)) })}
            actions={actions}
            onAction={onAction}
          />
        )}
      </td>
    </tr>
  );
}

function MembersTable({
  members,
  support,
  onAction,
}: {
  readonly members: readonly TeamMemberDto[];
  readonly support: SupportAccessDto | undefined;
  readonly onAction: (member: TeamMemberDto, action: Chosen) => void;
}): ReactNode {
  const t = useTranslations('dashboard.team');
  if (members.length === 0) {
    return <p className="p-4 text-body-default text-text-secondary">{t('empty')}</p>;
  }
  return (
    <table className="w-full min-w-[60rem] text-start">
      <caption className="sr-only">{t('table')}</caption>
      <thead className="bg-bg-subtle">
        <tr>
          <th scope="col" className={HEADER}>
            {t('person')}
          </th>
          <th scope="col" className={HEADER}>
            {t('role')}
          </th>
          <th scope="col" className={HEADER}>
            {t('doctor')}
          </th>
          <th scope="col" className={HEADER}>
            {t('secondFactor')}
          </th>
          <th scope="col" className={HEADER}>
            {t('status')}
          </th>
          <th scope="col" className={HEADER}>
            <span className="sr-only">{t('actions')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {members.map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            support={support}
            onAction={(action) => {
              onAction(member, action);
            }}
          />
        ))}
      </tbody>
    </table>
  );
}

/**
 * The members of W15 (D17): who is on the team, in which role, which doctor an account is, whether
 * its second factor is set up; and, in the menu of each row, changing a role, deactivating and
 * reactivating, and resetting a lost authenticator app. Someone from support stands at the end.
 */
export function MembersPanel({
  members,
  team,
  support,
  onDone,
}: {
  /** The members in the order of the list. */
  readonly members: readonly TeamMemberDto[];
  readonly team: TeamDto;
  /** Undefined as long as nobody knows who was let in. */
  readonly support: SupportAccessDto | undefined;
  readonly onDone: (news: string) => void;
}): ReactNode {
  const t = useTranslations('dashboard.team');
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale);
  const [filter, setFilter] = useState<TeamFilter>('ALL');
  const [asked, setAsked] = useState<
    { readonly member: TeamMemberDto; readonly action: Chosen } | undefined
  >(undefined);
  const close = (): void => {
    setAsked(undefined);
  };
  const counts = countsOf(members);
  const nameOfFilter = (id: TeamFilter): string =>
    t('filter', { filter: id, count: number.format(counts[id]) });
  return (
    <div className="flex flex-col gap-6">
      <Select
        value={filter}
        onChange={(key) => {
          setFilter(filterOf(key));
        }}
        className="tablet:max-w-[17.5rem]"
      >
        <Label className={LABEL}>{t('filters')}</Label>
        <SelectTrigger className="mt-2" />
        <SelectContent>
          {TEAM_FILTERS.map((id) => (
            <SelectItem key={id} id={id} textValue={nameOfFilter(id)}>
              {nameOfFilter(id)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <section
        aria-label={t('table')}
        className="relative overflow-x-auto rounded-lg border border-border-subtle bg-bg-surface"
      >
        <MembersTable
          members={members.filter((member) => inView(filter, member))}
          support={support}
          onAction={(member, action) => {
            setAsked({ member, action });
          }}
        />
      </section>
      {asked === undefined ? null : (
        <AskedOf {...asked} team={team} support={support} onDone={onDone} onClose={close} />
      )}
    </div>
  );
}

/** The dialog of what was chosen in the menu of a row. */
function AskedOf({
  member,
  action,
  team,
  support,
  onDone,
  onClose,
}: {
  readonly member: TeamMemberDto;
  readonly action: Chosen;
  readonly team: TeamDto;
  readonly support: SupportAccessDto | undefined;
  readonly onDone: (news: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  if (action === 'role') {
    return <RoleDialog member={member} team={team} onDone={onDone} onClose={onClose} />;
  }
  if (action === 'end') {
    const grant = runningGrantOf(member, support);
    return grant === undefined ? null : (
      <GrantQuestion grant={grant} action="end" onDone={onDone} onClose={onClose} />
    );
  }
  return <ChangeQuestion member={member} action={action} onDone={onDone} onClose={onClose} />;
}
