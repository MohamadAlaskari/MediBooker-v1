import type {
  ChangeTeamRoleDto,
  CreateStaffInvitationDto,
  TeamDoctorDto,
  TeamDto,
  TeamMemberDto,
} from '@medibooker/api-client';
import { DEFAULT_LOCALE, isLocale } from '@medibooker/i18n';

/** What the list of the members shows (W15): everyone, by place, and the deactivated on their own. */
export const TEAM_FILTERS = ['ALL', 'DOCTORS', 'STAFF', 'MANAGEMENT', 'INACTIVE'] as const;
export type TeamFilter = (typeof TEAM_FILTERS)[number];

/** A choice of "Show" as a view; anything else is everyone. */
export function filterOf(key: unknown): TeamFilter {
  return TEAM_FILTERS.find((filter) => filter === key) ?? 'ALL';
}

/** Someone from support, let in for a time (M03 part 3b): in the list, and not a part of the team. */
function isSupport({ supportEndsAt }: Pick<TeamMemberDto, 'supportEndsAt'>): boolean {
  return supportEndsAt !== null;
}

/**
 * Whom a view shows: the views by place show the active members, who can work in that place. Who is
 * from support has no place of the team, and is seen with everyone.
 */
export function inView(filter: TeamFilter, member: TeamMemberDto): boolean {
  if (isSupport(member)) return filter === 'ALL';
  switch (filter) {
    case 'ALL':
      return true;
    case 'DOCTORS':
      return member.active && member.role === 'DOCTOR';
    case 'STAFF':
      return member.active && member.role === 'STAFF';
    case 'MANAGEMENT':
      return member.active && member.managesPractice;
    case 'INACTIVE':
      return !member.active;
  }
}

/** How many of the team each view shows: the people from support count under their own tab. */
export function countsOf(members: readonly TeamMemberDto[]): Readonly<Record<TeamFilter, number>> {
  const count = (filter: TeamFilter): number =>
    members.filter((member) => !isSupport(member) && inView(filter, member)).length;
  return {
    ALL: count('ALL'),
    DOCTORS: count('DOCTORS'),
    STAFF: count('STAFF'),
    MANAGEMENT: count('MANAGEMENT'),
    INACTIVE: count('INACTIVE'),
  };
}

/** What names a member on the page: the name of the account, else its e-mail address. */
export function nameOf(member: Pick<TeamMemberDto, 'name' | 'email'>): string {
  return member.name ?? member.email;
}

/** The active members first, support last, each part in the alphabet of the page's language. */
export function sortedTeam(members: readonly TeamMemberDto[], locale: string): TeamMemberDto[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  return members.toSorted(
    (a, b) =>
      Number(isSupport(a)) - Number(isSupport(b)) ||
      Number(b.active) - Number(a.active) ||
      collator.compare(nameOf(a), nameOf(b)),
  );
}

/** What can be done with a member, in the order of the menu of its row. */
export type MemberAction = 'role' | 'reset' | 'deactivate' | 'reactivate';

/**
 * The menu of a member's row (D17): on one's own account only the role, where the API refuses the
 * rest, and for someone from support none of it, because only the end of the access is changed.
 */
export function actionsOf(
  member: Pick<TeamMemberDto, 'active' | 'secondFactor' | 'supportEndsAt' | 'you'>,
): readonly MemberAction[] {
  if (isSupport(member)) return [];
  if (!member.active) return ['reactivate'];
  if (member.you) return ['role'];
  return member.secondFactor ? ['role', 'reset', 'deactivate'] : ['role', 'deactivate'];
}

/** A doctor of the practice in the role form: one account each, so another's is not offered. */
export interface DoctorChoice {
  readonly id: string;
  readonly name: string;
  /** Another account is this doctor (M04): the API would answer DOCTOR_ALREADY_LINKED. */
  readonly taken: boolean;
}

export function doctorChoicesOf(
  team: Pick<TeamDto, 'doctors'>,
  member: Pick<TeamMemberDto, 'id'>,
): DoctorChoice[] {
  return team.doctors.map(({ id, name, membershipId }: TeamDoctorDto) => ({
    id,
    name,
    taken: membershipId !== null && membershipId !== member.id,
  }));
}

/** What the role form chose: a base role, practice management, and for a doctor its link. */
export interface RoleChoice {
  readonly role: 'STAFF' | 'DOCTOR';
  readonly managesPractice: boolean;
  /** Null: not linked to a doctor (yet). */
  readonly doctorId: string | null;
}

/**
 * The change as the API takes it: a doctor always names its link, so that what the form shows is
 * what is saved; the practice team names none, and the API takes the link away.
 */
export function roleChangeOf(choice: RoleChoice): ChangeTeamRoleDto {
  return choice.role === 'DOCTOR'
    ? { role: 'DOCTOR', managesPractice: choice.managesPractice, providerId: choice.doctorId }
    : { role: 'STAFF', managesPractice: choice.managesPractice };
}

/**
 * The tabs of W15: the members, the open invitations (M03 part 2a), the doctors' profiles (part 2b)
 * and the support accesses (part 3b).
 */
export const TEAM_TABS = ['MEMBERS', 'INVITATIONS', 'PROFILES', 'SUPPORT'] as const;
export type TeamTab = (typeof TEAM_TABS)[number];

/** A tab's key as a tab; anything else is the members. */
export function tabOf(key: unknown): TeamTab {
  return TEAM_TABS.find((tab) => tab === key) ?? 'MEMBERS';
}

/** The doctors an invitation may name: one account each (M04), so a linked one is not offered. */
export function freeDoctorsOf(team: Pick<TeamDto, 'doctors'>): DoctorChoice[] {
  return team.doctors.map(({ id, name, membershipId }: TeamDoctorDto) => ({
    id,
    name,
    taken: membershipId !== null,
  }));
}

/** What the invitation form (W16) chose. */
export interface InviteChoice {
  readonly email: string;
  readonly role: 'STAFF' | 'DOCTOR';
  readonly managesPractice: boolean;
  /** Null: the doctor is linked later, or the practice team. */
  readonly doctorId: string | null;
  readonly locale: CreateStaffInvitationDto['locale'];
}

/** The invitation as the API takes it: a doctor only for a doctor, the address without spaces. */
export function invitationOf(choice: InviteChoice): CreateStaffInvitationDto {
  const invitation = {
    email: choice.email.trim(),
    role: choice.role,
    managesPractice: choice.managesPractice,
    locale: choice.locale,
  };
  return choice.role === 'DOCTOR' && choice.doctorId !== null
    ? { ...invitation, providerId: choice.doctorId }
    : invitation;
}

/**
 * The language an invitation's e-mail starts with: the page's, when the practice writes it, else the
 * practice's first, else the page's.
 */
export function inviteLocaleOf(
  locales: readonly string[],
  pageLocale: string,
): CreateStaffInvitationDto['locale'] {
  const offered = locales.filter(isLocale);
  const page = offered.find((locale) => locale === pageLocale);
  return page ?? offered[0] ?? (isLocale(pageLocale) ? pageLocale : DEFAULT_LOCALE);
}
