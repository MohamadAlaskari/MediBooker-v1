/**
 * Invitations to the team against real databases (M03 part 2, E09, D17): practice management
 * invites, the practice's outbox sends the e-mail with its link, and the person accepts signed in
 * with the invited address, which that confirms. Every failure of an acceptance is the same 404.
 * Synthetic accounts only.
 */
import { randomUUID } from 'node:crypto';
import { PRIVACY_NOTICE_VERSION } from '@medibooker/i18n';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ProvisionedPractice } from '@medibooker/db-migrate/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PlatformPrismaService } from '../../src/common/database/platform-prisma.service.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import { type Email, EmailSender } from '../../src/modules/notifications/email-sender.js';
import { PracticeOutbox } from '../../src/modules/notifications/practice-outbox.js';
import { StaffRoles } from '../../src/modules/staff/staff-roles.js';
import { createTestApp } from '../support/create-test-app.js';
import { usePracticeDatabases } from '../support/practices.js';
import { withClient } from './support/sql.js';

const API = '/api/v1';
const NOW = Temporal.Instant.from('2026-11-15T07:00:00Z');
const PASSWORD = 'synthetic correct horse battery';
const SLUG = 'invitation-practice';
const LINK = /#practice=([0-9a-f-]{36})&token=([A-Za-z0-9_-]+)/;

interface Person {
  readonly userId: string;
  readonly email: string;
  readonly token: string;
}

interface Invitation {
  readonly id: string;
  readonly email: string;
  readonly role: string;
  readonly expired: boolean;
  readonly canResend: boolean;
}

describe('invitations to the team on real databases (M03 part 2, E09)', () => {
  const databases = usePracticeDatabases({ practices: 'none' });
  const clock = new FixedClock(NOW);
  const sent: Email[] = [];
  const sender = {
    send: (email: Email): Promise<void> => {
      sent.push(email);
      return Promise.resolve();
    },
  };
  let app: NestExpressApplication;
  let practice: ProvisionedPractice;
  let people = 0;
  let clients = 0;
  let client = '';

  const server = (): ReturnType<NestExpressApplication['getHttpServer']> => app.getHttpServer();
  const platform = (): PlatformPrismaService => app.get(PlatformPrismaService);
  const inPractice = async <T>(sql: string, values: unknown[] = []): Promise<T[]> => {
    const owner = await practice.connectAsOwner();
    try {
      return (await owner.query(sql, values)).rows as T[];
    } finally {
      await owner.end();
    }
  };
  const as = (test: request.Test, token: string): request.Test =>
    test.set('X-Forwarded-For', client).set('Authorization', `Bearer ${token}`);
  const codeOf = (body: unknown): string | undefined => (body as { code?: string }).code;
  const tokenOf = (response: request.Response): string =>
    (response.body as { tokens: { accessToken: string } }).tokens.accessToken;
  const login = (email: string): request.Test =>
    request(server())
      .post(`${API}/auth/login`)
      .set('X-Forwarded-For', client)
      .send({ email, password: PASSWORD, delivery: 'body' });
  const nextEmail = (): string => {
    people += 1;
    return `invited-${String(people)}@example.test`;
  };

  /** An account that signed up and signed in with its password, its address not confirmed. */
  const person = async (email = nextEmail()): Promise<Person> => {
    await request(server())
      .post(`${API}/auth/register`)
      .set('X-Forwarded-For', client)
      .send({
        email,
        password: PASSWORD,
        locale: 'en',
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      })
      .expect(202);
    const { id } = await platform().user.findUniqueOrThrow({
      where: { email },
      select: { id: true },
    });
    return { userId: id, email, token: tokenOf(await login(email).expect(200)) };
  };

  /** Practice management: a confirmed account with the role and its app set up. */
  const manager = async (): Promise<Person> => {
    const email = nextEmail();
    const { userId } = await person(email);
    await platform().user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date(NOW.epochMilliseconds) },
    });
    await app.get(StaffRoles).setRole(email, 'STAFF', 'local:test', { managesPractice: true });
    const password = tokenOf(await login(email).expect(200));
    const start = await as(request(server()).post(`${API}/me/mfa/totp`), password).expect(200);
    const { secret } = start.body as { secret: string };
    const confirmed = await as(request(server()).post(`${API}/me/mfa/totp/confirm`), password)
      .send({ code: hotp(base32Decode(secret), stepOf(clock.now())) })
      .expect(200);
    return { userId, email, token: tokenOf(confirmed) };
  };

  const invitations = (rest = ''): string =>
    `${API}/practices/${practice.practiceId}/staff-invitations${rest}`;
  const invite = (by: Person, body: object): request.Test =>
    as(request(server()).post(invitations()), by.token).send(body);
  const accept = (
    who: Person,
    token: string,
    practiceId = practice.practiceId,
    password = PASSWORD,
  ): request.Test =>
    as(
      request(server()).post(`${API}/practices/${practiceId}/staff-invitations/accept`),
      who.token,
    ).send({ token, password });
  /** The token of the newest E09 to this address, after the outbox has run. */
  const linkTo = async (to: string): Promise<{ practiceId: string; token: string }> => {
    await app.get(PracticeOutbox).processDue(practice.practiceId);
    const email = sent.filter((one) => one.to === to).at(-1);
    const match = LINK.exec(email?.text ?? '');
    return { practiceId: match?.[1] ?? '', token: match?.[2] ?? '' };
  };
  const newDoctor = async (lastName: string): Promise<string> => {
    const [row] = await inPractice<{ id: string }>(
      `INSERT INTO staff_members (first_name, last_name, is_provider)
       VALUES ('Synthetic', $1, true) RETURNING id`,
      [lastName],
    );
    return row?.id ?? '';
  };
  const auditCount = async (action: string, subjectId: string): Promise<number> => {
    const [row] = await inPractice<{ count: string }>(
      'SELECT count(*) FROM audit_events WHERE action = $1 AND subject_id = $2',
      [action, subjectId],
    );
    return Number(row?.count ?? 0);
  };

  beforeAll(async () => {
    practice = await databases.provision({ market: 'SA', timeZone: 'Asia/Riyadh' });
    await withClient(databases.platformOwnerUrl, async (owner) => {
      await owner.query('INSERT INTO practice_slugs (slug, practice_id) VALUES ($1, $2)', [
        SLUG,
        practice.practiceId,
      ]);
      await owner.query('UPDATE practices SET name = $2, published_at = now() WHERE id = $1', [
        practice.practiceId,
        { en: 'Synthetic Invitation Practice', ar: 'عيادة الدعوات التجريبية' },
      ]);
    });
    app = await createTestApp({
      env: { ...databases.apiEnv, TRUST_PROXY_HOPS: '1', PRACTICE_SLUG: SLUG },
      clock,
      overrides: [{ provide: EmailSender, useValue: sender }],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    clients += 1;
    client = `203.0.113.${String(clients)}`;
  });

  afterEach(() => {
    clock.set(NOW);
  });

  it('is for practice management only', async () => {
    const management = await manager();
    const reception = await person();
    await app.get(StaffRoles).setRole(reception.email, 'STAFF', 'local:test');
    for (const path of ['', `/${randomUUID()}/resend`]) {
      const refused =
        path === ''
          ? await as(request(server()).get(invitations()), reception.token)
          : await as(request(server()).post(invitations(path)), reception.token);
      // A sign-in with the password only: the second factor before anything else.
      expect(codeOf(refused.body)).toBe('MFA_REQUIRED');
    }
    await as(request(server()).get(invitations()), management.token).expect(200);
  });

  it('sends E09 with a working link; the person accepts signed in with that address, joins with the role and the doctor, and the address is confirmed', async () => {
    const management = await manager();
    const doctorId = await newDoctor('Invited');
    const email = nextEmail();
    const created = await invite(management, {
      email: email.toUpperCase(),
      role: 'DOCTOR',
      managesPractice: false,
      providerId: doctorId,
      locale: 'ar',
    }).expect(201);
    const invitation = created.body as Invitation;
    expect(invitation).toMatchObject({ email, role: 'DOCTOR', expired: false, canResend: true });
    const listed = (await as(request(server()).get(invitations()), management.token).expect(200))
      .body as { invitations: Invitation[] };
    expect(listed.invitations.map(({ id }) => id)).toContain(invitation.id);
    expect(await auditCount('staff.invitation.create', invitation.id)).toBe(1);

    const link = await linkTo(email);
    expect(link.practiceId).toBe(practice.practiceId);
    expect(sent.filter((one) => one.to === email).at(-1)?.subject).toContain(
      'عيادة الدعوات التجريبية',
    );
    // Nothing but the hash of the token is in the database.
    const [stored] = await inPractice<{ token_hash: string }>(
      'SELECT token_hash FROM staff_invitations WHERE id = $1',
      [invitation.id],
    );
    expect(stored?.token_hash).not.toContain(link.token);

    const invited = await person(email);
    const joined = await accept(invited, link.token).expect(200);
    expect(joined.body).toEqual({
      role: 'DOCTOR',
      managesPractice: false,
      providerId: doctorId,
      capabilities: ['MEMBER', 'TEAM'],
      support: null,
    });
    const account = await platform().user.findUniqueOrThrow({
      where: { id: invited.userId },
      select: { emailVerifiedAt: true },
    });
    expect(account.emailVerifiedAt).not.toBeNull();
    const [membership] = await inPractice<{ id: string; status: string }>(
      'SELECT id, status FROM memberships WHERE user_id = $1',
      [invited.userId],
    );
    expect(membership?.status).toBe('ACTIVE');
    expect(await auditCount('staff.join', membership?.id ?? '')).toBe(1);
    expect(await auditCount('staff.invitation.accept', invitation.id)).toBe(1);
    const index = await platform().practiceAccess.findMany({
      where: { userId: invited.userId, practiceId: practice.practiceId },
      select: { capacity: true, active: true },
    });
    expect(index).toEqual([{ capacity: 'STAFF', active: true }]);
    // A sign-in with the password: the team's pages ask for the second factor, which it may set up.
    const membershipAnswer = await as(
      request(server()).get(`${API}/practices/${practice.practiceId}/me/membership`),
      invited.token,
    ).expect(403);
    expect(codeOf(membershipAnswer.body)).toBe('MFA_REQUIRED');
    await as(request(server()).post(`${API}/me/mfa/totp`), invited.token).expect(200);
    // Accepted, it is in the team now, not among the invitations; its link is used up.
    const after = (await as(request(server()).get(invitations()), management.token).expect(200))
      .body as { invitations: Invitation[] };
    expect(after.invitations.map(({ id }) => id)).not.toContain(invitation.id);
    expect(codeOf((await accept(invited, link.token).expect(404)).body)).toBe('NOT_FOUND');
  });

  it('answers the same 404 for every failure: a token nobody has, another address, another practice, run out, withdrawn', async () => {
    const management = await manager();
    const email = nextEmail();
    const { id } = (
      await invite(management, {
        email,
        role: 'STAFF',
        managesPractice: false,
        locale: 'en',
      }).expect(201)
    ).body as Invitation;
    const { token } = await linkTo(email);
    const stranger = await person();
    const invited = await person(email);
    const refusals = [
      await accept(invited, 'a-token-nobody-has'),
      await accept(stranger, token),
      await accept(invited, token, randomUUID()),
    ];
    // Seven days on, the access token is over too: a new sign-in, then the link has run out.
    clock.set(NOW.add({ hours: 7 * 24 }));
    const later = { ...invited, token: tokenOf(await login(invited.email).expect(200)) };
    refusals.push(await accept(later, token));
    clock.set(NOW);
    await as(request(server()).post(invitations(`/${id}/revoke`)), management.token).expect(204);
    refusals.push(await accept(invited, token));
    for (const refusal of refusals) {
      expect(refusal.status).toBe(404);
      expect(codeOf(refusal.body)).toBe('NOT_FOUND');
    }
    // Nothing joined, and nobody's address was confirmed by a failure.
    expect(
      await inPractice('SELECT id FROM memberships WHERE user_id = $1', [invited.userId]),
    ).toEqual([]);
    const account = await platform().user.findUniqueOrThrow({
      where: { id: invited.userId },
      select: { emailVerifiedAt: true },
    });
    expect(account.emailVerifiedAt).toBeNull();
  });

  it('gives a new link with every resend, and the older one stops working; at most five sends', async () => {
    const management = await manager();
    const email = nextEmail();
    const { id } = (
      await invite(management, {
        email,
        role: 'STAFF',
        managesPractice: true,
        locale: 'en',
      }).expect(201)
    ).body as Invitation;
    const first = await linkTo(email);
    await as(request(server()).post(invitations(`/${id}/resend`)), management.token).expect(200);
    const second = await linkTo(email);
    expect(second.token).not.toBe(first.token);
    const invited = await person(email);
    await accept(invited, first.token).expect(404);
    const joined = await accept(invited, second.token).expect(200);
    expect(joined.body).toMatchObject({ role: 'STAFF', managesPractice: true });
    const other = nextEmail();
    const { id: otherId } = (
      await invite(management, {
        email: other,
        role: 'STAFF',
        managesPractice: false,
        locale: 'en',
      }).expect(201)
    ).body as Invitation;
    for (let send = 2; send <= 5; send += 1) {
      await as(request(server()).post(invitations(`/${otherId}/resend`)), management.token).expect(
        200,
      );
    }
    const capped = await as(
      request(server()).post(invitations(`/${otherId}/resend`)),
      management.token,
    ).expect(409);
    expect(codeOf(capped.body)).toBe('INVITATION_LIMIT_REACHED');
  });

  it('refuses a member of the team and a second open invitation of one address', async () => {
    const management = await manager();
    const member = await manager();
    const taken = await invite(management, {
      email: member.email,
      role: 'STAFF',
      managesPractice: false,
      locale: 'en',
    }).expect(409);
    expect(codeOf(taken.body)).toBe('ALREADY_A_MEMBER');
    const email = nextEmail();
    await invite(management, { email, role: 'STAFF', managesPractice: false, locale: 'en' }).expect(
      201,
    );
    const again = await invite(management, {
      email,
      role: 'DOCTOR',
      managesPractice: false,
      locale: 'en',
    }).expect(409);
    expect(codeOf(again.body)).toBe('ALREADY_INVITED');
  });

  it('is accepted at a practice without a publication: the team works before the page is public', async () => {
    const management = await manager();
    const email = nextEmail();
    await invite(management, { email, role: 'STAFF', managesPractice: false, locale: 'en' }).expect(
      201,
    );
    const { token } = await linkTo(email);
    const invited = await person(email);
    await withClient(databases.platformOwnerUrl, (owner) =>
      owner.query('UPDATE practices SET published_at = NULL WHERE id = $1', [practice.practiceId]),
    );
    try {
      const joined = await accept(invited, token).expect(200);
      expect(joined.body).toMatchObject({ role: 'STAFF', managesPractice: false });
    } finally {
      await withClient(databases.platformOwnerUrl, (owner) =>
        owner.query('UPDATE practices SET published_at = now() WHERE id = $1', [
          practice.practiceId,
        ]),
      );
    }
  });

  it('asks for the password of the account: a wrong one is INVALID_CREDENTIALS and confirms nothing (the security review of M03 part 2a)', async () => {
    const management = await manager();
    const email = nextEmail();
    await invite(management, { email, role: 'STAFF', managesPractice: false, locale: 'en' }).expect(
      201,
    );
    const { token } = await linkTo(email);
    const invited = await person(email);
    const wrong = await accept(invited, token, practice.practiceId, 'not the password').expect(401);
    expect(codeOf(wrong.body)).toBe('INVALID_CREDENTIALS');
    const account = await platform().user.findUniqueOrThrow({
      where: { id: invited.userId },
      select: { emailVerifiedAt: true },
    });
    expect(account.emailVerifiedAt).toBeNull();
    expect(
      await inPractice('SELECT id FROM memberships WHERE user_id = $1', [invited.userId]),
    ).toEqual([]);
    const joined = await accept(invited, token).expect(200);
    expect(joined.body).toMatchObject({ role: 'STAFF' });
  });

  it('ends the other sign-ins of the account when it confirms the address', async () => {
    const management = await manager();
    const email = nextEmail();
    await invite(management, { email, role: 'STAFF', managesPractice: false, locale: 'en' }).expect(
      201,
    );
    const { token } = await linkTo(email);
    const invited = await person(email);
    // A second sign-in of the same account, as someone who signed up with this address would hold.
    const elsewhere = tokenOf(await login(email).expect(200));
    await as(request(server()).get(`${API}/me`), elsewhere).expect(200);
    await accept(invited, token).expect(200);
    const ended = await as(request(server()).get(`${API}/me`), elsewhere).expect(401);
    expect(codeOf(ended.body)).toBe('UNAUTHENTICATED');
    // The sign-in that accepted stays.
    await as(request(server()).get(`${API}/me`), invited.token).expect(200);
  });

  it('dies with the management of the person who sent it', async () => {
    const management = await manager();
    const email = nextEmail();
    await invite(management, { email, role: 'STAFF', managesPractice: true, locale: 'en' }).expect(
      201,
    );
    const { token } = await linkTo(email);
    const invited = await person(email);
    // Another manager is there (manager() of the other tests): the sender can lose management.
    await expect(
      app
        .get(StaffRoles)
        .setRole(management.email, 'STAFF', 'local:test', { managesPractice: false }),
    ).resolves.toMatchObject({ result: 'SET', managesPractice: false });
    const refused = await accept(invited, token).expect(404);
    expect(codeOf(refused.body)).toBe('NOT_FOUND');
  });

  it('keeps to five e-mails a day to one address, also over withdrawn invitations', async () => {
    const management = await manager();
    const email = nextEmail();
    for (let send = 1; send <= 5; send += 1) {
      const { id } = (
        await invite(management, {
          email,
          role: 'STAFF',
          managesPractice: false,
          locale: 'en',
        }).expect(201)
      ).body as Invitation;
      await as(request(server()).post(invitations(`/${id}/revoke`)), management.token).expect(204);
    }
    const sixth = await invite(management, {
      email,
      role: 'STAFF',
      managesPractice: false,
      locale: 'en',
    }).expect(409);
    expect(codeOf(sixth.body)).toBe('INVITATION_LIMIT_REACHED');
  });
});
