/**
 * The doctors' profiles and each person's own consent to the listing on the practice's page, against
 * real databases (M03 part 2b, BR-24): practice management keeps the profiles and can hide one;
 * only the doctor's own account gives or withdraws the consent, effective at once; what is taken
 * back lands in the platform's revocation journal (ADR 0005 §8). Synthetic accounts only.
 */
import { PRIVACY_NOTICE_VERSION, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import type { ProvisionedPractice } from '@medibooker/db-migrate/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PlatformPrismaService } from '../../src/common/database/platform-prisma.service.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import { MAX_DOCTOR_PROFILES } from '../../src/modules/staff/domain/doctor-profile.rules.js';
import { StaffRoles } from '../../src/modules/staff/staff-roles.js';
import { createTestApp } from '../support/create-test-app.js';
import { usePracticeDatabases } from '../support/practices.js';
import { withClient } from './support/sql.js';

const API = '/api/v1';
const NOW = Temporal.Instant.from('2026-11-29T07:00:00Z');
const PASSWORD = 'synthetic correct horse battery';
const SLUG = 'profile-practice';

interface Person {
  readonly userId: string;
  readonly email: string;
  readonly token: string;
}

interface Profile {
  readonly id: string;
  readonly title: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly specialty: Record<string, string>;
  readonly languages: string[];
  readonly hidden: boolean;
  readonly consent: boolean;
  readonly membershipId: string | null;
}

describe('doctor profiles and the public-profile consent on real databases (M03 part 2b)', () => {
  const databases = usePracticeDatabases({ practices: 'none' });
  const clock = new FixedClock(NOW);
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

  /** A confirmed account with its place in the team; with `app`, its authenticator app set up. */
  const member = async (
    role: 'STAFF' | 'DOCTOR',
    {
      manages = false,
      doctorId,
      app: withApp = true,
    }: { readonly manages?: boolean; readonly doctorId?: string; readonly app?: boolean } = {},
  ): Promise<Person> => {
    people += 1;
    const email = `profile-${String(people)}@example.test`;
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
    const { id: userId } = await platform().user.update({
      where: { email },
      data: { emailVerifiedAt: new Date(NOW.epochMilliseconds) },
      select: { id: true },
    });
    await app.get(StaffRoles).setRole(email, role, 'local:test', {
      managesPractice: manages,
      ...(doctorId === undefined ? {} : { providerId: doctorId }),
    });
    const password = tokenOf(await login(email).expect(200));
    if (!withApp) return { userId, email, token: password };
    const start = await as(request(server()).post(`${API}/me/mfa/totp`), password).expect(200);
    const { secret } = start.body as { secret: string };
    const confirmed = await as(request(server()).post(`${API}/me/mfa/totp/confirm`), password)
      .send({ code: hotp(base32Decode(secret), stepOf(clock.now())) })
      .expect(200);
    return { userId, email, token: tokenOf(confirmed) };
  };

  const doctors = (rest = ''): string =>
    `${API}/practices/${practice.practiceId}/staff/doctors${rest}`;
  const mine = (): string => `${API}/practices/${practice.practiceId}/me/public-profile`;
  const addDoctor = async (by: Person, lastName: string): Promise<Profile> =>
    (
      await as(request(server()).post(doctors()), by.token)
        .send({
          title: 'Dr.',
          firstName: 'Synthetic',
          lastName,
          specialty: { en: 'General practice', ar: 'طب عام' },
          languages: ['ar', 'en'],
        })
        .expect(201)
    ).body as Profile;
  /** A decision on the profile the person saw: the doctor it names. */
  const decide = (who: Person, doctorId: string, body: object): request.Test =>
    as(request(server()).patch(mine()), who.token).send({ ...body, doctorId });
  const agree = (who: Person, doctorId: string, pageRevision = 0): request.Test =>
    decide(who, doctorId, {
      consent: true,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      pageRevision,
    });
  const membershipOf = async (who: Person): Promise<string> => {
    const [row] = await inPractice<{ id: string }>(
      'SELECT id FROM memberships WHERE user_id = $1',
      [who.userId],
    );
    return row?.id ?? '';
  };
  /** The ids of the team on the public page, as anybody reads it now. */
  const onThePage = async (): Promise<string[]> => {
    const page = await request(server())
      .get(`${API}/public/practices/${SLUG}`)
      .set('X-Forwarded-For', client)
      .expect(200);
    return (page.body as { team: { id: string }[] }).team.map(({ id }) => id);
  };
  const auditCount = async (action: string, subjectId: string): Promise<number> => {
    const [row] = await inPractice<{ count: string }>(
      'SELECT count(*) FROM audit_events WHERE action = $1 AND subject_id = $2',
      [action, subjectId],
    );
    return Number(row?.count ?? 0);
  };
  const journal = (subjectId: string) =>
    platform().revocationJournal.findMany({
      where: { practiceId: practice.practiceId, subjectId },
      select: { kind: true, occurredAt: true },
    });

  beforeAll(async () => {
    practice = await databases.provision({ market: 'SA', timeZone: 'Asia/Riyadh' });
    await withClient(databases.platformOwnerUrl, async (owner) => {
      await owner.query('INSERT INTO practice_slugs (slug, practice_id) VALUES ($1, $2)', [
        SLUG,
        practice.practiceId,
      ]);
      await owner.query('UPDATE practices SET name = $2, published_at = now() WHERE id = $1', [
        practice.practiceId,
        { en: 'Synthetic Profile Practice', ar: 'عيادة الملفات التجريبية' },
      ]);
    });
    app = await createTestApp({
      env: { ...databases.apiEnv, TRUST_PROXY_HOPS: '1', PRACTICE_SLUG: SLUG },
      clock,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    clients += 1;
    client = `203.0.113.${String(clients)}`;
  });

  it('keeps the profiles for practice management, and one’s own for that doctor only', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Access');
    const passwordOnly = await member('STAFF', { app: false });
    expect(codeOf((await as(request(server()).get(doctors()), passwordOnly.token)).body)).toBe(
      'MFA_REQUIRED',
    );
    const doctor = await member('DOCTOR', { doctorId: lina.id });
    await as(request(server()).get(doctors()), doctor.token).expect(403);
    await as(request(server()).patch(doctors(`/${lina.id}`)), doctor.token)
      .send({ hidden: true })
      .expect(403);
    // A member who is no doctor has no profile to see or decide.
    await as(request(server()).get(mine()), management.token).expect(404);
    await decide(management, lina.id, { consent: false }).expect(404);
    const listed = (await as(request(server()).get(doctors()), management.token).expect(200))
      .body as { doctors: Profile[]; locales: string[] };
    expect(listed.locales).toEqual(['ar', 'en']);
    expect(listed.doctors.find(({ id }) => id === lina.id)).toMatchObject({
      consent: false,
      hidden: false,
      membershipId: expect.any(String) as string,
    });
  });

  it('lists a profile only after the person’s own consent, and no longer at once after its withdrawal', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Consent');
    expect(lina).toMatchObject({
      title: 'Dr.',
      specialty: { en: 'General practice', ar: 'طب عام' },
      languages: ['ar', 'en'],
      consent: false,
    });
    expect(await auditCount('staff.profile.create', lina.id)).toBe(1);
    expect(await onThePage()).not.toContain(lina.id);

    const doctor = await member('DOCTOR', { doctorId: lina.id });
    const before = (await as(request(server()).get(mine()), doctor.token).expect(200)).body as {
      consent: unknown;
      textVersion: string;
      teamShown: boolean;
    };
    expect(before).toMatchObject({
      consent: null,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      teamShown: true,
    });

    // Only the current text: an outdated one, or none, is refused.
    await decide(doctor, lina.id, {
      consent: true,
      textVersion: '2020-01',
      pageRevision: 0,
    }).expect(400);
    await decide(doctor, lina.id, { consent: true, pageRevision: 0 }).expect(400);
    // Nor without the revision of the page about oneself that one read.
    await decide(doctor, lina.id, {
      consent: true,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
    }).expect(400);
    // A decision on a profile the person did not see: never about this one.
    const other = await addDoctor(management, 'Unseen');
    const unseen = await agree(doctor, other.id).expect(409);
    expect(codeOf(unseen.body)).toBe('CONFLICT');
    const given = (await agree(doctor, lina.id).expect(200)).body as {
      consent: { textVersion: string };
    };
    expect(given.consent.textVersion).toBe(PUBLIC_PROFILE_CONSENT_VERSION);
    expect(await onThePage()).toContain(lina.id);
    // Agreeing again changes nothing.
    await agree(doctor, lina.id).expect(200);
    expect(await auditCount('staff.consent.give', lina.id)).toBe(1);

    const withdrawn = (await decide(doctor, lina.id, { consent: false }).expect(200)).body as {
      consent: unknown;
    };
    expect(withdrawn.consent).toBeNull();
    // The very next request: the page is never cached (D2).
    expect(await onThePage()).not.toContain(lina.id);
    expect(await auditCount('staff.consent.withdraw', lina.id)).toBe(1);
    const rows = await inPractice<{ text_version: string; withdrawn: boolean; given_by: string }>(
      `SELECT text_version, withdrawn_at IS NOT NULL AS withdrawn,
         given_by_membership_id AS given_by FROM staff_consents
       WHERE staff_member_id = $1 AND type = 'PUBLIC_PROFILE'`,
      [lina.id],
    );
    // Who agreed, as proof (GDPR Art. 7(1)).
    expect(rows).toEqual([
      {
        text_version: PUBLIC_PROFILE_CONSENT_VERSION,
        withdrawn: true,
        given_by: await membershipOf(doctor),
      },
    ]);
    // For a restore from before now (ADR 0005 §8): the doctor, by id only.
    expect(await journal(lina.id)).toEqual([
      { kind: 'CONSENT_WITHDRAWN', occurredAt: new Date(NOW.epochMilliseconds) },
    ]);
  });

  it('BR-24 publishes the page about a doctor only as the doctor agreed to it', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Page');
    const doctor = await member('DOCTOR', { doctorId: lina.id });
    const colleague = await member('STAFF');
    const pageOf = doctors(`/${lina.id}/page`);
    const write = (who: Person, path: string, body: object): request.Test =>
      as(request(server()).put(path), who.token).send(body);
    const publicPage = (): request.Test =>
      request(server())
        .get(`${API}/public/practices/${SLUG}/team/${lina.id}`)
        .set('X-Forwarded-For', client)
        .set('Accept-Language', 'en');
    const text = (revision: number, about: string): object => ({
      revision,
      about: { en: about },
      focusAreas: [{ ar: 'متابعة السكري', en: 'Diabetes care' }],
      career: [{ period: '2019 –', title: { ar: 'طبيبة أسرة', en: 'Family doctor' } }],
    });

    expect((await as(request(server()).get(pageOf), management.token).expect(200)).body).toEqual({
      about: {},
      focusAreas: [],
      career: [],
      revision: 0,
      state: 'NONE',
    });
    // Only practice management writes about others, and only a doctor has a page of one's own.
    await as(request(server()).get(pageOf), doctor.token).expect(403);
    await write(doctor, pageOf, text(0, 'Not mine to write here')).expect(403);
    await write(colleague, `${mine()}/page`, text(0, 'I am no doctor')).expect(404);

    // Management writes it: nothing is public, also not with a consent to an older revision.
    await agree(doctor, lina.id).expect(200);
    const written = await write(management, pageOf, text(0, 'Written by management')).expect(200);
    expect(written.body).toMatchObject({ revision: 1, state: 'WAITING' });
    await publicPage().expect(404);
    // Two people at once: the second one sees the first one's words before writing over them.
    expect(codeOf((await write(management, pageOf, text(0, 'Unseen')).expect(409)).body)).toBe(
      'CONFLICT',
    );
    expect(codeOf((await agree(doctor, lina.id, 0).expect(409)).body)).toBe('CONFLICT');

    await agree(doctor, lina.id, 1).expect(200);
    expect(await auditCount('staff.page.agree', lina.id)).toBe(1);
    expect((await publicPage().expect(200)).body).toMatchObject({
      about: 'Written by management',
      focusAreas: ['Diabetes care'],
      career: [{ period: '2019 –', title: 'Family doctor' }],
    });

    // Changed again without the doctor: gone until the doctor agrees; the listing stays.
    await write(management, pageOf, text(1, 'Changed by management')).expect(200);
    await publicPage().expect(404);
    expect(await onThePage()).toContain(lina.id);

    // A correction by the doctor is no yes to the rest of it, which somebody else wrote.
    const corrected = await write(doctor, `${mine()}/page`, text(2, 'Corrected')).expect(200);
    expect(corrected.body).toMatchObject({ revision: 3, state: 'WAITING' });
    await publicPage().expect(404);
    await agree(doctor, lina.id, 3).expect(200);
    expect((await publicPage().expect(200)).body).toMatchObject({ about: 'Corrected' });

    // From then on the doctor's own words are public at once.
    const own = await write(doctor, `${mine()}/page`, text(3, 'My own words')).expect(200);
    expect(own.body).toMatchObject({ revision: 4, state: 'AGREED' });
    expect((await publicPage().expect(200)).body).toMatchObject({ about: 'My own words' });
    expect(await auditCount('staff.page.update', lina.id)).toBe(4);

    // The yes to the page goes with the consent, and comes back only with a new one.
    const withdrawn = await decide(doctor, lina.id, { consent: false }).expect(200);
    expect(withdrawn.body).toMatchObject({ consent: null, page: { state: 'WAITING' } });
    await publicPage().expect(404);
    await agree(doctor, lina.id, 4).expect(200);
    await publicPage().expect(200);
    expect(await auditCount('staff.page.agree', lina.id)).toBe(3);

    // Without a word there is no page, and nothing to agree to.
    const emptied = await write(doctor, `${mine()}/page`, {
      revision: 4,
      about: {},
      focusAreas: [],
      career: [],
    }).expect(200);
    expect(emptied.body).toMatchObject({ revision: 5, state: 'NONE' });
    await publicPage().expect(404);
    expect(await onThePage()).toContain(lina.id);
  });

  it('BR-24 takes no yes from a page still open under the name before', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Before');
    const doctor = await member('DOCTOR', { doctorId: lina.id });
    const profile = (body: object): request.Test =>
      as(request(server()).patch(doctors(`/${lina.id}`)), management.token).send(body);
    await profile({ lastName: 'After' }).expect(200);
    expect(codeOf((await agree(doctor, lina.id, 0).expect(409)).body)).toBe('CONFLICT');
    expect(await onThePage()).not.toContain(lina.id);
    await agree(doctor, lina.id, 1).expect(200);
    expect(await onThePage()).toContain(lina.id);
    // Specialty and languages are practice management's to keep, which the consent says: the
    // listing stays.
    await profile({ specialty: { en: 'Family medicine' }, languages: ['en'] }).expect(200);
    expect(await onThePage()).toContain(lina.id);
  });

  it('lets nobody consent for someone else', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Nobody');
    const refused = await as(request(server()).patch(doctors(`/${lina.id}`)), management.token)
      .send({ consent: true })
      .expect(400);
    expect(codeOf(refused.body)).toBe('VALIDATION_FAILED');
    const [count] = await inPractice<{ count: string }>(
      'SELECT count(*) FROM staff_consents WHERE staff_member_id = $1',
      [lina.id],
    );
    expect(Number(count?.count)).toBe(0);
  });

  it('hides a consented profile at once, journaled, and shows it again to the person’s consent', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Hidden');
    const doctor = await member('DOCTOR', { doctorId: lina.id });
    await agree(doctor, lina.id).expect(200);
    expect(await onThePage()).toContain(lina.id);

    const hidden = (
      await as(request(server()).patch(doctors(`/${lina.id}`)), management.token)
        .send({ hidden: true })
        .expect(200)
    ).body as Profile;
    expect(hidden).toMatchObject({ hidden: true, consent: true });
    expect(await onThePage()).not.toContain(lina.id);
    expect(await auditCount('staff.profile.hide', lina.id)).toBe(1);
    expect(await journal(lina.id)).toEqual([
      { kind: 'PROFILE_HIDDEN', occurredAt: new Date(NOW.epochMilliseconds) },
    ]);
    const seen = (await as(request(server()).get(mine()), doctor.token).expect(200)).body as {
      hidden: boolean;
    };
    expect(seen.hidden).toBe(true);

    await as(request(server()).patch(doctors(`/${lina.id}`)), management.token)
      .send({ hidden: false })
      .expect(200);
    expect(await onThePage()).toContain(lina.id);
    expect(await auditCount('staff.profile.show', lina.id)).toBe(1);
    expect(await journal(lina.id)).toHaveLength(1);
  });

  it('corrects a profile, and refuses what is no language code or no language of the practice', async () => {
    const management = await member('STAFF', { manages: true });
    const lina = await addDoctor(management, 'Correct');
    const changed = (
      await as(request(server()).patch(doctors(`/${lina.id}`)), management.token)
        .send({ title: null, lastName: ' Corrected ', languages: ['en', 'fr'] })
        .expect(200)
    ).body as Profile;
    expect(changed).toMatchObject({ title: null, lastName: 'Corrected', languages: ['en', 'fr'] });
    expect(await auditCount('staff.profile.update', lina.id)).toBe(1);
    for (const body of [
      { languages: ['EN'] },
      { languages: ['en', 'en'] },
      { specialty: { de: 'Allgemeinmedizin' } },
      { firstName: ' ' },
      // Only the title may be null: anything else is refused, not taken as left out.
      { firstName: null },
      { languages: null },
      { hidden: null },
    ]) {
      const refused = await as(request(server()).patch(doctors(`/${lina.id}`)), management.token)
        .send(body)
        .expect(400);
      expect(codeOf(refused.body)).toBe('VALIDATION_FAILED');
    }
    await as(
      request(server()).patch(doctors('/00000000-0000-4000-8000-000000000000')),
      management.token,
    )
      .send({ hidden: true })
      .expect(404);
  });

  it('journals the end of a membership, by the team page and by the operator’s command', async () => {
    const management = await member('STAFF', { manages: true });
    const reception = await member('STAFF');
    const [row] = await inPractice<{ id: string }>(
      'SELECT id FROM memberships WHERE user_id = $1',
      [reception.userId],
    );
    const membershipId = row?.id ?? '';
    await as(
      request(server()).post(
        `${API}/practices/${practice.practiceId}/staff/${membershipId}/deactivate`,
      ),
      management.token,
    ).expect(200);
    expect(await journal(membershipId)).toEqual([
      { kind: 'MEMBERSHIP_REMOVED', occurredAt: new Date(NOW.epochMilliseconds) },
    ]);

    const leaving = await member('STAFF', { app: false });
    const [left] = await inPractice<{ id: string }>(
      'SELECT id FROM memberships WHERE user_id = $1',
      [leaving.userId],
    );
    await expect(app.get(StaffRoles).setRole(leaving.email, null, 'local:test')).resolves.toEqual({
      result: 'REMOVED',
    });
    expect(await journal(left?.id ?? '')).toEqual([
      { kind: 'MEMBERSHIP_REMOVED', occurredAt: new Date(NOW.epochMilliseconds) },
    ]);
  });

  it('ends a consent when the account stops being the doctor, or management renames it (BR-24)', async () => {
    const management = await member('STAFF', { manages: true });
    const managementId = await membershipOf(management);
    /** A doctor of its own account, listed by its own consent. */
    const listed = async (lastName: string): Promise<{ id: string; doctor: Person }> => {
      const { id } = await addDoctor(management, lastName);
      const doctor = await member('DOCTOR', { doctorId: id });
      await agree(doctor, id).expect(200);
      expect(await onThePage()).toContain(id);
      return { id, doctor };
    };
    const offThePage = async (id: string, action: string): Promise<void> => {
      expect(await onThePage()).not.toContain(id);
      expect(await auditCount(action, id)).toBe(1);
      expect(await journal(id)).toEqual([
        { kind: 'CONSENT_WITHDRAWN', occurredAt: new Date(NOW.epochMilliseconds) },
      ]);
    };
    const team = (rest: string): string => `${API}/practices/${practice.practiceId}/staff/${rest}`;

    // The doctor leaves: deactivated on the team page.
    const leaving = await listed('Leaving');
    await as(
      request(server()).post(team(`${await membershipOf(leaving.doctor)}/deactivate`)),
      management.token,
    ).expect(200);
    await offThePage(leaving.id, 'staff.consent.end.link');

    // Another doctor or none: a role change takes the link away.
    const moved = await listed('Moved');
    await as(
      request(server()).put(team(`${await membershipOf(moved.doctor)}/role`)),
      management.token,
    )
      .send({ role: 'STAFF', managesPractice: false })
      .expect(200);
    await offThePage(moved.id, 'staff.consent.end.link');

    // The operator's NONE.
    const removed = await listed('Removed');
    await app.get(StaffRoles).setRole(removed.doctor.email, null, 'local:test');
    await offThePage(removed.id, 'staff.consent.end.link');

    // Management renames the profile the person agreed to be listed under.
    const renamed = await listed('Renamed');
    const changed = (
      await as(request(server()).patch(doctors(`/${renamed.id}`)), management.token)
        .send({ lastName: 'Someone Else' })
        .expect(200)
    ).body as Profile;
    expect(changed.consent).toBe(false);
    await offThePage(renamed.id, 'staff.consent.end.name');

    // Management cannot list a doctor through its own account: linked, agreed, linked back.
    const { id: borrowed } = await addDoctor(management, 'Borrowed');
    const role = (body: object): request.Test =>
      as(request(server()).put(team(`${managementId}/role`)), management.token).send(body);
    await role({ role: 'DOCTOR', managesPractice: true, providerId: borrowed }).expect(200);
    await agree(management, borrowed).expect(200);
    const [given] = await inPractice<{ given_by: string }>(
      `SELECT given_by_membership_id AS given_by FROM staff_consents
       WHERE staff_member_id = $1 AND withdrawn_at IS NULL`,
      [borrowed],
    );
    // Its account agreed, and the consent says so.
    expect(given?.given_by).toBe(managementId);
    await role({ role: 'STAFF', managesPractice: true }).expect(200);
    await offThePage(borrowed, 'staff.consent.end.link');
  });

  it('keeps the journal append-only for the app', async () => {
    await expect(platform().$executeRaw`DELETE FROM revocation_journal`).rejects.toThrow();
    await expect(
      platform().$executeRaw`UPDATE revocation_journal SET kind = 'PROFILE_HIDDEN'`,
    ).rejects.toThrow();
  });

  it('adds no doctor past the cap', async () => {
    const management = await member('STAFF', { manages: true });
    const [row] = await inPractice<{ count: string }>(
      'SELECT count(*) FROM staff_members WHERE is_provider',
    );
    const missing = MAX_DOCTOR_PROFILES - Number(row?.count ?? 0);
    await inPractice(
      `INSERT INTO staff_members (first_name, last_name, is_provider)
       SELECT 'Synthetic', 'Filler ' || n, true FROM generate_series(1, $1::int) AS n`,
      [missing],
    );
    const refused = await as(request(server()).post(doctors()), management.token)
      .send({ firstName: 'Synthetic', lastName: 'One too many' })
      .expect(409);
    expect(codeOf(refused.body)).toBe('DOCTOR_LIMIT_REACHED');
  });
});
