/**
 * Invitations to the team (W16, E09, M03 part 2) as the API answers them, in memory per manager, so
 * that tests in parallel do not meet. A token stands for the e-mail's link; `/__invitations` gives a
 * test the newest one of an address, as the inbox would. The rules a screen shows are the API's:
 * practice management only, no invitation of a member, one open invitation per address, five sends,
 * and an acceptance only by the invited address, every failure the same 404
 * (`staff-invitations.int-spec.ts` proves them on real databases).
 */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AcceptStaffInvitationDto,
  CreateStaffInvitationDto,
  StaffInvitationDto,
} from '@medibooker/api-client';
import { bodyOf, problem, respond } from './answers.ts';
import {
  hasCsrfHeader,
  isOnTheTeam,
  joinTeam,
  membershipOf,
  ownerOf,
  passwordMatches,
} from './auth-stub.ts';
import { can, NOW, SETTINGS, type DeskAccess } from './desk-stub.ts';
import { acceptGrant, grantOf } from './support-access-stub.ts';

const LIST = /^\/api\/v1\/practices\/[^/]+\/staff-invitations$/;
const ACTION = /^\/api\/v1\/practices\/[^/]+\/staff-invitations\/([^/]+)\/(resend|revoke)$/;
const ACCEPT = /^\/api\/v1\/practices\/[^/]+\/staff-invitations\/accept$/;
const MAX_SENDS = 5;
/** The manager of the invitations a test makes through /__invite. */
const STUB_MANAGER = 'stub-manager@example.test';
const DOCTORS = new Map([
  ['70000000-0000-4000-8000-000000000001', 'Dr. Lina Example'],
  ['70000000-0000-4000-8000-000000000002', 'Dr. Omar Example'],
]);
/** Addresses of the stub team of every manager (team-stub.ts). */
const TEAM_ADDRESSES = new Set([
  'lina.example@example.test',
  'sara.example@example.test',
  'nadia.example@example.test',
]);

interface Row {
  invitation: StaffInvitationDto;
  sends: number;
  token: string;
}

/** The open invitations of each manager. */
const lists = new Map<string, Row[]>();
/** Every link's token, and what accepting it does. */
const tokens = new Map<string, { readonly manager: string; readonly id: string }>();
/** The newest token of each address: what its inbox holds. */
const newest = new Map<string, string>();

function listOf(manager: string): Row[] {
  const known = lists.get(manager);
  if (known !== undefined) return known;
  const fresh: Row[] = [];
  lists.set(manager, fresh);
  return fresh;
}

function issue(manager: string, row: Row): void {
  tokens.delete(row.token);
  row.token = `stub-invitation-${randomUUID()}`;
  tokens.set(row.token, { manager, id: row.invitation.id });
  newest.set(row.invitation.email, row.token);
}

async function create(manager: string, request: IncomingMessage, response: ServerResponse) {
  const input = await bodyOf<CreateStaffInvitationDto>(request);
  const email = input.email.trim().toLowerCase();
  const rows = listOf(manager);
  if (email === manager || TEAM_ADDRESSES.has(email) || isOnTheTeam(email)) {
    problem(response, 'ALREADY_A_MEMBER');
  } else if (rows.some((row) => row.invitation.email === email)) {
    problem(response, 'ALREADY_INVITED');
  } else {
    const doctorName = input.providerId === undefined ? undefined : DOCTORS.get(input.providerId);
    const row: Row = {
      invitation: {
        id: randomUUID(),
        email,
        role: input.role,
        managesPractice: input.managesPractice,
        doctor:
          input.providerId === undefined || doctorName === undefined
            ? null
            : { id: input.providerId, name: doctorName, membershipId: null },
        locale: input.locale,
        createdAt: NOW,
        expiresAt: '2026-11-15T07:00:00Z',
        expired: false,
        canResend: true,
      },
      sends: 1,
      token: '',
    };
    issue(manager, row);
    rows.unshift(row);
    respond(response, 201, row.invitation);
  }
}

/** Takes the requests about invitations, and answers whether it did. */
export function handleInvitations(
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
  access: () => DeskAccess,
): boolean {
  if (pathname === '/__invitations') {
    const email = new URL(request.url ?? '', 'http://stub').searchParams.get('email') ?? '';
    respond(response, 200, { token: newest.get(email.toLowerCase()) });
    return true;
  }
  // A test's invitation without a manager's page: what practice management would have sent.
  if (pathname === '/__invite') {
    const query = new URL(request.url ?? '', 'http://stub').searchParams;
    const row: Row = {
      invitation: {
        id: randomUUID(),
        email: (query.get('email') ?? '').toLowerCase(),
        role: query.get('role') === 'DOCTOR' ? 'DOCTOR' : 'STAFF',
        managesPractice: query.get('manages') === 'true',
        doctor: null,
        locale: 'en',
        createdAt: NOW,
        expiresAt: '2026-11-15T07:00:00Z',
        expired: false,
        canResend: true,
      },
      sends: 1,
      token: '',
    };
    issue(STUB_MANAGER, row);
    listOf(STUB_MANAGER).unshift(row);
    respond(response, 200, { token: row.token });
    return true;
  }
  if (ACCEPT.test(pathname)) {
    void accept(request, response);
    return true;
  }
  const action = ACTION.exec(pathname);
  if (!LIST.test(pathname) && action === null) return false;
  const who = access();
  if ('refusal' in who) {
    problem(response, who.refusal);
    return true;
  }
  if (!can(who, 'MANAGEMENT')) {
    problem(response, 'FORBIDDEN');
    return true;
  }
  const rows = listOf(who.email);
  if (action === null) {
    if (request.method === 'GET') {
      respond(response, 200, {
        invitations: rows.map(({ invitation }) => invitation),
        ...SETTINGS,
        locales: ['ar', 'en'],
      });
    } else if (request.method === 'POST') void create(who.email, request, response);
    else problem(response, 'NOT_FOUND');
    return true;
  }
  const [, invitationId, verb] = action;
  const row = rows.find(({ invitation }) => invitation.id === invitationId);
  if (row === undefined || request.method !== 'POST') problem(response, 'NOT_FOUND');
  else if (verb === 'revoke') {
    rows.splice(rows.indexOf(row), 1);
    tokens.delete(row.token);
    respond(response, 204);
  } else if (row.sends >= MAX_SENDS) problem(response, 'INVITATION_LIMIT_REACHED');
  else {
    row.sends += 1;
    row.invitation = { ...row.invitation, canResend: row.sends < MAX_SENDS };
    issue(who.email, row);
    respond(response, 200, row.invitation);
  }
  return true;
}

/**
 * POST …/staff-invitations/accept: signed in, with the invited address, or the same 404; then the
 * account's password, or INVALID_CREDENTIALS.
 */
async function accept(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const owner = ownerOf(request);
  if (request.method !== 'POST') {
    problem(response, 'NOT_FOUND');
    return;
  }
  if (owner === undefined) {
    problem(response, 'UNAUTHENTICATED');
    return;
  }
  if (!hasCsrfHeader(request)) {
    problem(response, 'FORBIDDEN');
    return;
  }
  const { token, password } = await bodyOf<AcceptStaffInvitationDto>(request);
  const link = tokens.get(token);
  const rows = link === undefined ? [] : listOf(link.manager);
  const row = rows.find(({ invitation }) => invitation.id === link?.id);
  const invitation = row?.token === token ? row.invitation : undefined;
  // The link of a support access is accepted on the same way (M03 part 3b).
  const grant = grantOf(token);
  if ((invitation ?? grant)?.email !== owner.toLowerCase()) {
    problem(response, 'NOT_FOUND');
    return;
  }
  // The link proves the mailbox, the password who signed up (the security review of M03 part 2a).
  if (!passwordMatches(owner, password)) {
    problem(response, 'INVALID_CREDENTIALS');
    return;
  }
  const place = {
    role: invitation?.role ?? ('STAFF' as const),
    managesPractice: invitation?.managesPractice ?? false,
    providerId: invitation?.doctor?.id ?? null,
    support: grant === undefined ? null : { areas: grant.areas, endsAt: grant.endsAt },
  };
  joinTeam(owner, place);
  if (row !== undefined) rows.splice(rows.indexOf(row), 1);
  tokens.delete(token);
  acceptGrant(token);
  respond(response, 200, membershipOf(place));
}
