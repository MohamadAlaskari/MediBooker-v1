import type {
  GrantSupportAccessDto,
  SupportAccessDto,
  SupportArea,
  SupportGrantDto,
  TeamMemberDto,
} from '@medibooker/api-client';
import { noteToSend } from '../portal/appointment-view';

/** What practice management can open for support, in the order of the form (W25). */
export const SUPPORT_AREAS = ['SETTINGS', 'DESK'] as const satisfies readonly SupportArea[];

const HOURS_A_DAY = 24;
const HOUR_MS = 3_600_000;
/** The lengths offered, as far as the installation allows them: half a day, a day, up to three. */
const LENGTHS = [4, 8, 24, 48, 72] as const;

/** How long an access may be: the usual lengths, and the longest the installation allows. */
export function lengthsOf(maxHours: number): readonly number[] {
  return [...LENGTHS.filter((hours) => hours < maxHours), maxHours];
}

/** The length the form starts with: a day, or less where a day is too long. */
export function usualLengthOf(maxHours: number): number {
  return Math.min(HOURS_A_DAY, maxHours);
}

/** A length as people say it: whole days as days. */
export function lengthInWords(hours: number): {
  readonly unit: 'hours' | 'days';
  readonly count: number;
} {
  return hours % HOURS_A_DAY === 0
    ? { unit: 'days', count: hours / HOURS_A_DAY }
    : { unit: 'hours', count: hours };
}

/** When an access of this length would end. The API counts from the moment it takes the form. */
export function endOf(nowMs: number, hours: number): string {
  return new Date(nowMs + hours * HOUR_MS).toISOString();
}

/** What the form of W25 holds. */
export interface SupportChoice {
  readonly email: string;
  readonly reason: string;
  readonly areas: readonly SupportArea[];
  readonly hours: number;
  readonly locale: GrantSupportAccessDto['locale'];
}

/** The form as the API takes it; undefined as long as the reason or what to open is missing. */
export function grantToSend(choice: SupportChoice): GrantSupportAccessDto | undefined {
  const reason = noteToSend(choice.reason);
  if (reason === undefined || choice.areas.length === 0) return undefined;
  return {
    email: choice.email.trim(),
    reason,
    areas: SUPPORT_AREAS.filter((area) => choice.areas.includes(area)),
    hours: choice.hours,
    locale: choice.locale,
  };
}

/** Who a grant let in: the name of the account, else the address it went to. */
export function supportNameOf({ name, email }: Pick<SupportGrantDto, 'name' | 'email'>): string {
  return name ?? email;
}

/** The accesses that run or wait for the person: what the tab counts. */
export function openGrantsOf(grants: readonly SupportGrantDto[]): number {
  return grants.filter(({ state }) => state !== 'ENDED').length;
}

/** Whether W15 has the tab: where support may be let in, or once was. */
export function hasSupportTab({
  enabled,
  grants,
}: Pick<SupportAccessDto, 'enabled' | 'grants'>): boolean {
  return enabled || grants.length > 0;
}

/** The running access of someone from support in the list of the team. */
export function runningGrantOf(
  member: Pick<TeamMemberDto, 'id'>,
  support: Pick<SupportAccessDto, 'grants'> | undefined,
): SupportGrantDto | undefined {
  return support?.grants.find(({ membershipId }) => membershipId === member.id);
}

/** What can be done with a grant, in the order of the menu of its row; nothing once it is over. */
export type GrantAction = 'end' | 'resend' | 'withdraw';

export function grantActionsOf({
  state,
  canResend,
}: Pick<SupportGrantDto, 'state' | 'canResend'>): readonly GrantAction[] {
  if (state === 'ACTIVE') return ['end'];
  if (state === 'INVITED') return canResend ? ['resend', 'withdraw'] : ['withdraw'];
  return [];
}
