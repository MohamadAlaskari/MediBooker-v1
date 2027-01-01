/**
 * Support access (M03 part 3b, ADR 0005 §9.4) as the API answers it, in memory per manager, so that
 * tests in parallel do not meet: the accesses with their state, granting one, sending its e-mail
 * again, and ending it. `/__support-access` switches it off for a manager or adds an access that is
 * there already, `/__support-invite` gives the token of an e-mail. The rules are the API's
 * (`support-access.int-spec.ts` proves them on real databases).
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  GrantSupportAccessDto,
  SupportArea,
  SupportGrantDto,
  TeamMemberDto,
} from '@medibooker/api-client';
import { bodyOf, problem, respond } from './answers.ts';
import { can, NOW, SETTINGS, type DeskAccess } from './desk-stub.ts';

const LIST = /^\/api\/v1\/practices\/[^/]+\/support-access$/;
const ACTION = /^\/api\/v1\/practices\/[^/]+\/support-access\/([^/]+)\/(resend|end)$/;
const MAX_HOURS = 72;
const HOUR_MS = 3_600_000;
/** Someone of the stub team of every manager (team-stub.ts). */
const MEMBER_ADDRESS = 'sara.example@example.test';
/** The person from support of `/__support-access`. */
export const SUPPORT_PERSON = { name: 'Anna Example', email: 'anna.example@support.test' };
export const SUPPORT_MEMBERSHIP_ID = '80000000-0000-4000-8000-00000000000a';

interface Access {
  enabled: boolean;
  /** Newest first. */
  grants: SupportGrantDto[];
}

const accesses = new Map<string, Access>();
/** What the links of the e-mails open. */
const tokens = new Map<string, SupportGrantDto>();

function accessOf(manager: string): Access {
  const known = accesses.get(manager);
  if (known !== undefined) return known;
  const fresh: Access = { enabled: true, grants: [] };
  accesses.set(manager, fresh);
  return fresh;
}

function newGrant(overrides: Partial<SupportGrantDto>): SupportGrantDto {
  return {
    id: randomUUID(),
    email: SUPPORT_PERSON.email,
    name: null,
    reason: 'The opening hours on Friday look wrong.',
    areas: ['SETTINGS', 'DESK'],
    state: 'INVITED',
    grantedBy: 'Rana Example',
    createdAt: NOW,
    acceptedAt: null,
    membershipId: null,
    endsAt: '2026-11-09T07:00:00Z',
    endedAt: null,
    endedBy: null,
    canResend: true,
    ...overrides,
  };
}

const IN_STATE: Readonly<Record<SupportGrantDto['state'], Partial<SupportGrantDto>>> = {
  INVITED: {},
  ACTIVE: {
    name: SUPPORT_PERSON.name,
    state: 'ACTIVE',
    acceptedAt: '2026-11-08T07:10:00Z',
    membershipId: SUPPORT_MEMBERSHIP_ID,
    canResend: false,
  },
  ENDED: {
    name: SUPPORT_PERSON.name,
    state: 'ENDED',
    reason: 'A service was missing on the practice page.',
    areas: ['SETTINGS'],
    createdAt: '2026-10-12T08:00:00Z',
    acceptedAt: '2026-10-12T08:20:00Z',
    endsAt: '2026-10-13T08:00:00Z',
    endedAt: '2026-10-12T11:30:00Z',
    endedBy: 'Rana Example',
    canResend: false,
  },
};

/** Whom the list of the team shows while their access runs. */
export function supportMembersOf(manager: string): TeamMemberDto[] {
  return accessOf(manager).grants.flatMap(({ email, name, membershipId, endsAt }) =>
    membershipId === null
      ? []
      : [
          {
            id: membershipId,
            name,
            email,
            role: 'STAFF' as const,
            managesPractice: false,
            active: true,
            secondFactor: true,
            doctor: null,
            supportEndsAt: endsAt,
            you: false,
          },
        ],
  );
}

/** What a link of an e-mail opens, and undefined for any other token. */
export function grantOf(token: string): SupportGrantDto | undefined {
  return tokens.get(token);
}

export function acceptGrant(token: string): void {
  tokens.delete(token);
}

async function grant(
  access: Access,
  manager: string,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const input = await bodyOf<GrantSupportAccessDto>(request);
  const email = input.email.toLowerCase();
  if (!access.enabled) problem(response, 'SUPPORT_ACCESS_DISABLED');
  else if (email === manager || email === MEMBER_ADDRESS) problem(response, 'ALREADY_A_MEMBER');
  else if (access.grants.some((one) => one.email === email && one.state !== 'ENDED')) {
    problem(response, 'ALREADY_INVITED');
  } else {
    const row = newGrant({
      email,
      reason: input.reason,
      areas: input.areas,
      grantedBy: manager,
      endsAt: new Date(Date.parse(NOW) + input.hours * HOUR_MS).toISOString(),
    });
    access.grants.unshift(row);
    respond(response, 201, row);
  }
}

/** The hooks of the tests: what is there before a page opens. */
function handleHook(
  pathname: string,
  searchParams: URLSearchParams,
  response: ServerResponse,
): boolean {
  const email = (searchParams.get('email') ?? '').toLowerCase();
  if (pathname === '/__support-access') {
    const access = accessOf(email);
    if (searchParams.get('enabled') === 'false') access.enabled = false;
    const state = searchParams.get('state');
    if (state === 'INVITED' || state === 'ACTIVE' || state === 'ENDED') {
      const isUnreadable = searchParams.get('reason') === 'unreadable';
      access.grants.push(
        newGrant({ ...IN_STATE[state], ...(isUnreadable ? { reason: null } : {}) }),
      );
      access.grants.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    respond(response, 204);
    return true;
  }
  if (pathname === '/__support-invite') {
    const token = `stub-support-${randomUUID()}`;
    const areas = (searchParams.get('areas') ?? 'SETTINGS').split(',') as SupportArea[];
    tokens.set(token, newGrant({ email, areas }));
    respond(response, 200, { token });
    return true;
  }
  return false;
}

/** Takes the requests about support access, and answers whether it did. */
export function handleSupportAccess(
  pathname: string,
  searchParams: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
  asker: () => DeskAccess,
): boolean {
  if (handleHook(pathname, searchParams, response)) return true;
  const action = ACTION.exec(pathname);
  if (!LIST.test(pathname) && action === null) return false;
  const who = asker();
  if ('refusal' in who) {
    problem(response, who.refusal);
    return true;
  }
  if (!can(who, 'MANAGEMENT')) {
    problem(response, 'FORBIDDEN');
    return true;
  }
  const access = accessOf(who.email);
  if (action === null) {
    if (request.method === 'GET') {
      respond(response, 200, {
        enabled: access.enabled,
        maxHours: MAX_HOURS,
        grants: access.grants,
        locales: ['ar', 'en'],
        ...SETTINGS,
      });
    } else if (request.method === 'POST') void grant(access, who.email, request, response);
    else problem(response, 'NOT_FOUND');
    return true;
  }
  const [, grantId, verb] = action;
  const index = access.grants.findIndex(({ id }) => id === grantId);
  const old = access.grants[index];
  if (old === undefined || request.method !== 'POST') {
    problem(response, 'NOT_FOUND');
    return true;
  }
  if (verb === 'resend') {
    if (!access.enabled) problem(response, 'SUPPORT_ACCESS_DISABLED');
    else if (old.state === 'INVITED') respond(response, 200, old);
    else problem(response, 'NOT_FOUND');
    return true;
  }
  const over: SupportGrantDto =
    old.state === 'ENDED'
      ? old
      : {
          ...old,
          state: 'ENDED',
          membershipId: null,
          endedAt: '2026-11-08T07:30:00Z',
          endedBy: who.email,
          canResend: false,
        };
  access.grants[index] = over;
  respond(response, 200, over);
  return true;
}
