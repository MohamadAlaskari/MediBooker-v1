/**
 * Temporary access for support against real databases (M03 part 3b, ADR 0005 §9.4): practice
 * management lets someone in for a time, with a reason and for the areas it names; the person accepts
 * with the link of E16, works with a second factor, and all of it is marked in the practice's audit
 * log. The access ends by itself, also where the index still knows it, and at once when management
 * ends it. Synthetic accounts only.
 */
import { randomUUID } from 'node:crypto';
import { PRIVACY_NOTICE_VERSION } from '@medibooker/i18n';
import type { ProvisionedPractice } from '@medibooker/db-migrate/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PlatformPrismaService } from '../../src/common/database/platform-prisma.service.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import { type Email, EmailSender } from '../../src/modules/notifications/email-sender.js';
import { PracticeOutbox } from '../../src/modules/notifications/practice-outbox.js';
import { StaffRoles } from '../../src/modules/staff/staff-roles.js';
import { SupportAccessSweepJob } from '../../src/modules/staff/support-access-sweep.job.js';
import { createTestApp } from '../support/create-test-app.js';
import { usePracticeDatabases } from '../support/practices.js';
import { withClient } from './support/sql.js';

const API = '/api/v1';
const NOW = Temporal.Instant.from('2026-12-02T09:15:00Z');
const PASSWORD = 'synthetic correct horse battery';
const SLUG = 'support-practice';
const REASON = 'The free times on Friday look wrong';
const LINK = /#practice=[0-9a-f-]{36}&token=([A-Za-z0-9_-]+)&kind=support/;

interface Person {
  readonly userId: string;
  readonly email: string;
  /** A sign-in with the password only. */
  readonly token: string;
}

/** Someone with an authenticator app: signs in with both factors. */
interface WithApp extends Person {
  readonly secret: string;
}

interface Grant {
  readonly id: string;
  readonly state: string;
  readonly membershipId: string | null;
  readonly endsAt: string;
  readonly endedAt: string | null;
  readonly endedBy: string | null;
  readonly reason: string | null;
}

interface AuditRow {
  readonly action: string;
  readonly support: boolean;
}

describe('temporary access for support on real databases (M03 part 3b, ADR 0005 §9.4)', () => {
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

  type Method = 'get' | 'post' | 'put' | 'patch';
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
  /** A request below the practice's path. */
  const call = (token: string, method: Method, path: string, body?: object): request.Test => {
    const asked = as(
      request(app.getHttpServer())[method](`${API}/practices/${practice.practiceId}${path}`),
      token,
    );
    return body === undefined ? asked : asked.send(body);
  };
  const login = (fields: { readonly email: string; readonly code?: string }): request.Test =>
    request(app.getHttpServer())
      .post(`${API}/auth/login`)
      .set('X-Forwarded-For', client)
      .send({ password: PASSWORD, delivery: 'body', ...fields });
  const nextEmail = (): string => {
    people += 1;
    return `support-${String(people)}@example.test`;
  };

  /** An account that signed up and signed in with its password, its address not confirmed. */
  const person = async (email = nextEmail()): Promise<Person> => {
    await request(app.getHttpServer())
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
    return { userId: id, email, token: tokenOf(await login({ email }).expect(200)) };
  };

  /** Sets up the authenticator app of someone with a place in the practice. */
  const withApp = async (who: Person): Promise<WithApp> => {
    const server = app.getHttpServer();
    const start = await as(request(server).post(`${API}/me/mfa/totp`), who.token).expect(200);
    const { secret } = start.body as { secret: string };
    const confirmed = await as(request(server).post(`${API}/me/mfa/totp/confirm`), who.token)
      .send({ code: hotp(base32Decode(secret), stepOf(clock.now())) })
      .expect(200);
    return { ...who, secret, token: tokenOf(confirmed) };
  };

  /** A new sign-in with both factors, at a later time than the last. */
  const signInAgain = async (who: WithApp): Promise<WithApp> => {
    const code = hotp(base32Decode(who.secret), stepOf(clock.now()));
    return { ...who, token: tokenOf(await login({ email: who.email, code }).expect(200)) };
  };

  const manager = async (): Promise<WithApp> => {
    const who = await person();
    await platform().user.update({
      where: { id: who.userId },
      data: { emailVerifiedAt: new Date(NOW.epochMilliseconds) },
    });
    await app.get(StaffRoles).setRole(who.email, 'STAFF', 'local:test', { managesPractice: true });
    return withApp({ ...who, token: tokenOf(await login({ email: who.email }).expect(200)) });
  };

  const grant = (by: Person, fields: object): request.Test =>
    call(by.token, 'post', '/support-access', {
      reason: REASON,
      areas: ['SETTINGS'],
      hours: 24,
      locale: 'en',
      ...fields,
    });
  const grantsSeenBy = async (who: Person): Promise<Grant[]> =>
    (
      (await call(who.token, 'get', '/support-access').expect(200)).body as {
        grants: Grant[];
      }
    ).grants;
  /** The newest E16 to this address, after the outbox has run. */
  const emailTo = async (to: string): Promise<Email | undefined> => {
    await app.get(PracticeOutbox).processDue(practice.practiceId);
    return sent.filter((one) => one.to === to).at(-1);
  };
  const tokenTo = async (to: string): Promise<string> =>
    LINK.exec((await emailTo(to))?.text ?? '')?.[1] ?? '';
  const accept = (who: Person, token: string): request.Test =>
    call(who.token, 'post', '/staff-invitations/accept', { token, password: PASSWORD });

  /** Someone management let in, who accepted and set up an authenticator app. */
  const letIn = async (
    by: Person,
    fields: object = {},
    email = nextEmail(),
  ): Promise<{ readonly who: WithApp; readonly grantId: string }> => {
    const { id } = (await grant(by, { email, ...fields }).expect(201)).body as Grant;
    const who = await person(email);
    await accept(who, await tokenTo(email)).expect(200);
    return { who: await withApp(who), grantId: id };
  };
  /** One app at a time: a second one in this process would take over the first one's transactions. */
  const start = (enabled: 'true' | 'false'): Promise<NestExpressApplication> =>
    createTestApp({
      env: {
        ...databases.apiEnv,
        TRUST_PROXY_HOPS: '1',
        PRACTICE_SLUG: SLUG,
        SUPPORT_ACCESS_ENABLED: enabled,
      },
      clock,
      overrides: [{ provide: EmailSender, useValue: sender }],
    });
  const rowsOf = (who: Person): Promise<AuditRow[]> =>
    inPractice<AuditRow>(
      'SELECT action, support FROM audit_events WHERE actor = $1 ORDER BY at, action',
      [`user:${who.userId}`],
    );

  beforeAll(async () => {
    practice = await databases.provision({ market: 'SA', timeZone: 'Asia/Riyadh' });
    await withClient(databases.platformOwnerUrl, async (owner) => {
      await owner.query('INSERT INTO practice_slugs (slug, practice_id) VALUES ($1, $2)', [
        SLUG,
        practice.practiceId,
      ]);
      await owner.query('UPDATE practices SET name = $2, published_at = now() WHERE id = $1', [
        practice.practiceId,
        { en: 'Synthetic Support Practice', ar: 'عيادة الدعم التجريبية' },
      ]);
    });
    app = await start('true');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    clients += 1;
    client = `203.0.113.${String(clients)}`;
    clock.set(NOW);
  });

  it('lets someone into the settings only, with both factors, and marks all they do', async () => {
    const management = await manager();
    const email = nextEmail();
    const granted = (await grant(management, { email }).expect(201)).body as Grant;
    expect(granted).toMatchObject({
      email,
      state: 'INVITED',
      reason: REASON,
      endsAt: '2026-12-03T09:15:00Z',
    });
    // The reason is for practice management: sealed in the database, and not in the e-mail.
    const [stored] = await inPractice<{ sealed: string }>(
      'SELECT reason_encrypted AS sealed FROM staff_invitations WHERE id = $1',
      [granted.id],
    );
    expect(stored?.sealed).not.toContain('Friday');
    const mail = await emailTo(email);
    expect(mail?.subject).toContain('Support access to');
    expect(mail?.text).toContain('Thursday, December 3, 2026 at 12:15 at the latest');
    expect(mail?.text).not.toContain('Friday');

    const invited = await person(email);
    const accepted = await accept(invited, await tokenTo(email)).expect(200);
    expect(accepted.body).toMatchObject({
      role: 'STAFF',
      managesPractice: false,
      capabilities: ['MEMBER', 'HOURS', 'SETTINGS'],
      support: { endsAt: granted.endsAt, areas: ['SETTINGS'], timeZone: 'Asia/Riyadh' },
    });
    // A password alone opens nothing.
    const withPassword = await call(invited.token, 'get', '/me/membership').expect(403);
    expect(codeOf(withPassword.body)).toBe('MFA_REQUIRED');

    // A minute on: two rows of one moment have no order in the log.
    clock.advance({ minutes: 1 });
    const { token } = await withApp(invited);
    expect((await call(token, 'get', '/me/membership').expect(200)).body).toEqual(accepted.body);
    await call(token, 'get', '/settings').expect(200);
    await call(token, 'patch', '/settings', { cancellationDeadlineHours: 12 }).expect(200);
    for (const [method, path, body] of [
      ['get', '/desk/catalog', undefined],
      ['post', '/desk/patients/search', { query: 'a' }],
      ['get', '/staff', undefined],
      ['get', '/support-access', undefined],
      ['get', '/staff-invitations', undefined],
      ['post', '/audit-events/search', {}],
      ['post', '/audit-events/summary', {}],
      ['post', '/audit-events/export', {}],
      ['put', '/settings/publication', { published: false }],
    ] as const) {
      const refused = await call(token, method, path, body);
      expect([path, refused.status, codeOf(refused.body)]).toEqual([path, 403, 'FORBIDDEN']);
    }
    expect(await rowsOf(invited)).toEqual([
      { action: 'staff.support.accept', support: true },
      { action: 'settings.update', support: true },
    ]);

    // The team list names them with the end, and the audit log what they did.
    const team = (await call(management.token, 'get', '/staff').expect(200)).body as {
      members: { id: string; email: string; supportEndsAt: string | null }[];
    };
    const member = team.members.find((each) => each.email === email);
    expect(member).toMatchObject({ supportEndsAt: granted.endsAt });
    const running = (await grantsSeenBy(management)).find(({ id }) => id === granted.id);
    expect([granted.membershipId, running?.membershipId]).toEqual([null, member?.id]);
    const log = (
      await call(management.token, 'post', '/audit-events/search', { support: true }).expect(200)
    ).body as { items: { action: string; actor: { kind: string; email: string } }[] };
    expect(log.items.filter(({ actor }) => actor.email === email)).toMatchObject([
      { action: 'settings.update', actor: { kind: 'SUPPORT' } },
      { action: 'staff.support.accept', actor: { kind: 'SUPPORT' } },
    ]);
    expect(log.items.map(({ action }) => action)).not.toContain('staff.support.grant');
  });

  it('lets someone work at the desk as the practice team does, and marks each patient they open', async () => {
    const management = await manager();
    const { who } = await letIn(management, { areas: ['DESK'] });
    const looked = { firstName: 'Synthetic', lastName: 'Looked at', dateOfBirth: '1990-01-01' };
    const [patient] = await inPractice<{ id: string }>(
      `INSERT INTO patients (first_name, last_name, date_of_birth, insurance_type)
       VALUES ('Synthetic', 'Looked at', '1990-01-01', 'PUBLIC') RETURNING id`,
    );
    await call(who.token, 'get', `/desk/patients/${patient?.id ?? ''}`).expect(200);
    await call(who.token, 'get', '/desk/catalog').expect(200);
    await call(who.token, 'patch', '/settings', { cancellationDeadlineHours: 12 }).expect(403);
    await call(who.token, 'get', `/desk/patients/${patient?.id ?? ''}/export`).expect(403);
    expect(await rowsOf(who)).toContainEqual({ action: 'patient.read', support: true });
    // Trying out whether somebody is a patient here is a read of them as well.
    const match = await call(who.token, 'post', '/desk/patients', {
      ...looked,
      insuranceType: 'SELF_PAY',
    }).expect(409);
    expect(codeOf(match.body)).toBe('PATIENT_MAY_EXIST');
    expect(
      await inPractice<AuditRow>(
        "SELECT action, support FROM audit_events WHERE subject_id = $1 AND action = 'patient.match'",
        [patient?.id],
      ),
    ).toEqual([{ action: 'patient.match', support: true }]);
    expect((await rowsOf(management)).filter(({ support }) => support)).toEqual([
      { action: 'staff.support.grant', support: true },
    ]);
  });

  it('ends by itself, also where the index still knows it, and can be granted anew', async () => {
    const management = await manager();
    const { who, grantId } = await letIn(management, { hours: 1 });
    clock.set(NOW.add({ minutes: 59 }));
    const late = await signInAgain(who);
    await call(late.token, 'get', '/me/membership').expect(200);
    const practicesOf = async (token: string): Promise<unknown[]> =>
      (await as(request(app.getHttpServer()).get(`${API}/me/practices`), token).expect(200))
        .body as unknown[];
    const before = JSON.stringify(await practicesOf(late.token));
    expect(before).toContain(practice.practiceId);

    clock.set(NOW.add({ hours: 1 }));
    await call(late.token, 'get', '/me/membership').expect(404);
    expect(JSON.stringify(await practicesOf(late.token))).not.toContain(practice.practiceId);
    // A stale index row opens nothing: the practice database decides.
    await platform().practiceAccess.updateMany({
      where: { userId: who.userId },
      data: { expiresAt: null },
    });
    await call(late.token, 'get', '/me/membership').expect(404);

    const again = await signInAgain(management);
    const over = (await grantsSeenBy(again)).find(({ id }) => id === grantId);
    expect(over).toMatchObject({ state: 'ENDED', endedAt: '2026-12-02T10:15:00Z', endedBy: null });
    await grant(again, { email: who.email, areas: ['DESK'], hours: 2 }).expect(201);
    const accepted = await accept(late, await tokenTo(who.email)).expect(200);
    expect(accepted.body).toMatchObject({
      capabilities: ['MEMBER', 'TEAM', 'PLANNING', 'HOURS'],
      support: { areas: ['DESK'], endsAt: '2026-12-02T12:15:00Z' },
    });
    expect(
      await inPractice('SELECT id FROM memberships WHERE user_id = $1', [who.userId]),
    ).toHaveLength(1);
  });

  it('is closed in both databases by the hourly job once it ran out, and keeps its history', async () => {
    const management = await manager();
    const { who, grantId } = await letIn(management, { hours: 1 });
    const { who: other } = await letIn(management, { hours: 2 });
    const placeOf = async ({ userId }: Person): Promise<unknown[]> => [
      ...(await inPractice('SELECT status FROM memberships WHERE user_id = $1', [userId])),
      ...(await platform().practiceAccess.findMany({
        where: { userId, capacity: 'STAFF' },
        select: { active: true },
      })),
    ];
    clock.set(NOW.add({ hours: 1 }));
    await expect(app.get(SupportAccessSweepJob).run()).resolves.toMatchObject({ failed: 0 });
    await expect(placeOf(who)).resolves.toEqual([{ status: 'DISABLED' }, { active: false }]);
    await expect(placeOf(other)).resolves.toEqual([{ status: 'ACTIVE' }, { active: true }]);
    const again = await signInAgain(management);
    const over = (await grantsSeenBy(again)).find(({ id }) => id === grantId);
    expect(over).toMatchObject({ state: 'ENDED', endedAt: '2026-12-02T10:15:00Z', endedBy: null });
    await grant(again, { email: who.email }).expect(201);
    await accept(await signInAgain(who), await tokenTo(who.email)).expect(200);
    await expect(placeOf(who)).resolves.toEqual([{ status: 'ACTIVE' }, { active: true }]);
  });

  it('leaves someone who is a patient here too with what a patient may do (403)', async () => {
    const { who } = await letIn(await manager(), { areas: ['DESK'], hours: 1 });
    await platform().practiceAccess.create({
      data: {
        userId: who.userId,
        practiceId: practice.practiceId,
        capacity: 'PATIENT',
        active: true,
        sourceVersion: 1n,
      },
    });
    clock.set(NOW.add({ hours: 1 }));
    const late = await signInAgain(who);
    for (const path of ['/me/membership', '/desk/catalog']) {
      const refused = await call(late.token, 'get', path).expect(403);
      expect(codeOf(refused.body)).toBe('FORBIDDEN');
    }
  });

  it('ends at once when practice management ends it, with every sign-in', async () => {
    const management = await manager();
    const { who, grantId } = await letIn(management);
    await call(who.token, 'get', '/me/membership').expect(200);
    const end = (): request.Test =>
      call(management.token, 'post', `/support-access/${grantId}/end`).expect(200);
    expect((await end()).body).toMatchObject({ state: 'ENDED', endedBy: management.email });
    await call(who.token, 'get', '/me/membership').expect(401);
    clock.advance({ minutes: 1 });
    const back = await signInAgain(who);
    await call(back.token, 'get', '/me/membership').expect(404);
    await end();
    const rows = await inPractice<{ count: string }>(
      "SELECT count(*) FROM audit_events WHERE action = 'staff.support.end' AND support AND subject_id = $1",
      [grantId],
    );
    expect(rows).toEqual([{ count: '1' }]);
  });

  it('is for someone from outside, once at a time, and its link dies with it', async () => {
    const management = await manager();
    const toMember = await grant(management, { email: management.email }).expect(409);
    expect(codeOf(toMember.body)).toBe('ALREADY_A_MEMBER');
    const email = nextEmail();
    // At the same moment: one access, and the others are told that it exists.
    const answers = await Promise.all(
      Array.from({ length: 4 }, () => grant(management, { email })),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409]);
    const { id } = answers.find(({ status }) => status === 201)?.body as Grant;
    const first = await tokenTo(email);
    await call(management.token, 'post', `/support-access/${id}/resend`).expect(200);
    const second = await tokenTo(email);
    const invited = await person(email);
    await accept(invited, first).expect(404);
    await call(management.token, 'post', `/support-access/${id}/end`).expect(200);
    await accept(invited, second).expect(404);
    // Withdrawn, the address can be let in anew; run out, its link is dead too.
    await grant(management, { email, hours: 1 }).expect(201);
    const third = await tokenTo(email);
    clock.set(NOW.add({ hours: 1 }));
    const later = { ...invited, token: tokenOf(await login({ email }).expect(200)) };
    await accept(later, third).expect(404);
    await grant(await signInAgain(management), { email }).expect(201);
  });

  it('is accepted once, also when its link is used twice at the same moment', async () => {
    const email = nextEmail();
    await grant(await manager(), { email }).expect(201);
    const invited = await person(email);
    const token = await tokenTo(email);
    const answers = await Promise.all([accept(invited, token), accept(invited, token)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 404]);
    expect(await rowsOf(invited)).toEqual([{ action: 'staff.support.accept', support: true }]);
    expect(
      await inPractice('SELECT status FROM memberships WHERE user_id = $1', [invited.userId]),
    ).toEqual([{ status: 'ACTIVE' }]);
  });

  it('can be seen and ended also when its reason cannot be opened any more', async () => {
    const management = await manager();
    const { who, grantId } = await letIn(management);
    await inPractice('UPDATE staff_invitations SET reason_encrypted = $2 WHERE id = $1', [
      grantId,
      'sealed.with.another.key',
    ]);
    const shown = (await grantsSeenBy(management)).find(({ id }) => id === grantId);
    expect(shown).toMatchObject({ state: 'ACTIVE', reason: null });
    const ended = await call(management.token, 'post', `/support-access/${grantId}/end`).expect(
      200,
    );
    expect(ended.body).toMatchObject({ state: 'ENDED', reason: null });
    await call(who.token, 'get', '/me/membership').expect(401);
  });

  it('refuses more hours than the installation allows, no area and a reason it cannot keep', async () => {
    const management = await manager();
    const refusals = [
      await grant(management, { email: nextEmail(), hours: 73 }),
      await grant(management, { email: nextEmail(), areas: [] }),
      await grant(management, { email: nextEmail(), areas: ['DESK', 'DESK'] }),
      await grant(management, { email: nextEmail(), areas: ['MANAGEMENT'] }),
      await grant(management, { email: nextEmail(), reason: ' ' }),
      await grant(management, { email: nextEmail(), reason: 'x'.repeat(301) }),
    ];
    expect(
      refusals.map(({ status, body }) => [
        status,
        (body as { errors?: { field: string }[] }).errors?.[0]?.field.replace(/\[\d\]$/, ''),
      ]),
    ).toEqual([
      [400, 'hours'],
      [400, 'areas'],
      [400, 'areas'],
      [400, 'areas'],
      [400, 'reason'],
      [400, 'reason'],
    ]);
  });

  it('works nowhere where the installation allows no support access, and can still be ended', async () => {
    const management = await manager();
    const { who, grantId } = await letIn(management);
    const open = nextEmail();
    await grant(management, { email: open }).expect(201);
    const invited = await person(open);
    const link = await tokenTo(open);
    await app.close();
    app = await start('false');
    try {
      await call(who.token, 'get', '/me/membership').expect(404);
      await accept(invited, link).expect(404);
      const refused = await grant(management, { email: nextEmail() }).expect(409);
      expect(codeOf(refused.body)).toBe('SUPPORT_ACCESS_DISABLED');
      expect((await grantsSeenBy(management)).map(({ id }) => id)).toContain(grantId);
      const ended = await call(management.token, 'post', `/support-access/${grantId}/end`);
      expect([ended.status, (ended.body as Grant).state]).toEqual([200, 'ENDED']);
    } finally {
      await app.close();
      app = await start('true');
    }
  });

  it('is ended by the operator’s command, which makes no member of it while someone manages', async () => {
    const management = await manager();
    const { who, grantId } = await letIn(management);
    const command = (role: 'STAFF' | null): Promise<unknown> =>
      app.get(StaffRoles).setRole(who.email, role, 'local:test');
    // It would lift the end and the areas: into the team leads an invitation of management.
    await expect(command('STAFF')).resolves.toEqual({ result: 'SUPPORT_NEEDS_INVITATION' });
    const own = await call(who.token, 'get', '/me/membership').expect(200);
    expect(own.body).toMatchObject({ support: { areas: ['SETTINGS'] } });
    await expect(command(null)).resolves.toEqual({ result: 'REMOVED' });
    await expect(command('STAFF')).resolves.toEqual({ result: 'SUPPORT_NEEDS_INVITATION' });
    const over = (await grantsSeenBy(management)).find(({ id }) => id === grantId);
    expect(over).toMatchObject({ state: 'ENDED', endedBy: null });
    expect(
      await inPractice<AuditRow>(
        "SELECT action, support FROM audit_events WHERE actor = 'operator:local:test' AND subject_id = $1",
        [grantId],
      ),
    ).toEqual([{ action: 'staff.support.end', support: true }]);
    // Nobody is left who could invite: then the command gives a place, as to anybody else.
    await inPractice("UPDATE memberships SET status = 'DISABLED' WHERE manages_practice");
    await expect(command('STAFF')).resolves.toMatchObject({ result: 'SET' });
    expect(
      await inPractice('SELECT kind, expires_at FROM memberships WHERE user_id = $1', [who.userId]),
    ).toEqual([{ kind: 'MEMBER', expires_at: null }]);
  });

  it('keeps its bounds in the database: an end within 72 hours, and never management', async () => {
    const outcome = async (sql: string): Promise<string> => {
      try {
        await inPractice(sql, [randomUUID()]);
        return 'accepted';
      } catch (error) {
        const { constraint, message } = error as { constraint?: string; message: string };
        return constraint ?? message;
      }
    };
    const member = (columns: string, values: string): string =>
      `INSERT INTO memberships (user_id, role, updated_at, ${columns}) VALUES ($1, 'STAFF', now(), ${values})`;
    const invitation = (expires: string): string =>
      `INSERT INTO staff_invitations (email, role, manages_practice, locale, token_hash, invited_by_id,
         created_at, expires_at, kind, reason_encrypted, support_areas)
       VALUES ('bounds@example.test', 'STAFF', false, 'en', md5($1::uuid::text), $1::uuid, now(),
         now() + ${expires}, 'SUPPORT', 'sealed', ARRAY['DESK']::support_area[])`;
    // One after another: the owner of a practice's database has few connections.
    const outcomes: string[] = [];
    for (const sql of [
      member('kind, support_areas', "'SUPPORT', ARRAY['DESK']::support_area[]"),
      member(
        'kind, support_areas, expires_at, manages_practice',
        "'SUPPORT', ARRAY['DESK']::support_area[], now(), true",
      ),
      member('kind, expires_at', "'SUPPORT', now()"),
      member('expires_at', 'now()'),
      invitation("INTERVAL '73 hours'"),
      invitation("INTERVAL '72 hours'"),
    ]) {
      outcomes.push(await outcome(sql));
    }
    expect(outcomes).toEqual([
      'memberships_support_check',
      'memberships_support_check',
      'memberships_support_check',
      'memberships_support_check',
      'staff_invitations_support_check',
      'accepted',
    ]);
  });
});
