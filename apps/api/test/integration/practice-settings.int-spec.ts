/**
 * The practice's settings on real databases (08 M01): who may change them, what the pages show on
 * the next request, publishing with the legal pages, the colours, and the audit rows in both logs.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import { InstallationPractice } from '../../src/modules/notifications/installation-practice.js';
import { StaffRoles } from '../../src/modules/staff/staff-roles.js';
import { API, type Fixture, type Person, useBookingWorld } from './appointments/booking-world.js';
import { withClient } from './support/sql.js';
import { placeOf, type TeamRole } from './support/team-roles.js';

const PRIVACY = 'https://al-noor.example/privacy';

interface Frame {
  readonly id: string;
  readonly published: boolean;
  readonly name: string | null;
  readonly supportedLocales: string[];
  readonly defaultLocale: string;
  readonly theme: { preset: string; scale: string[]; adjusted: boolean; initials: string | null };
}

interface AuditRow {
  readonly id: string;
  readonly action: string;
}

describe('the settings of the practice, on real databases (08 M01)', () => {
  const world = useBookingWorld({ PRACTICE_SLUG: 'al-noor' });
  const team = new Map<TeamRole, Person>();

  const member = async (role: TeamRole): Promise<Person> => {
    const who = await world.person();
    const place = placeOf(role);
    await world
      .app()
      .get(StaffRoles)
      .setRole(who.email, place.role, 'local:test', { managesPractice: place.managesPractice });
    const start = await world
      .send(request(world.server()).post(`${API}/me/mfa/totp`), who)
      .expect(200);
    const { secret } = start.body as { secret: string };
    const confirmed = await world
      .send(request(world.server()).post(`${API}/me/mfa/totp/confirm`), who)
      .send({ code: hotp(base32Decode(secret), stepOf(world.clock.now())) })
      .expect(200);
    return {
      ...who,
      token: (confirmed.body as { tokens: { accessToken: string } }).tokens.accessToken,
    };
  };
  const as = (role: TeamRole): Person => {
    const person = team.get(role);
    if (person === undefined) throw new Error(`no ${role} in this world`);
    return person;
  };
  const path = (rest = '', fixture: Fixture = world.alNoor()): string =>
    `${API}/practices/${fixture.practice.practiceId}/settings${rest}`;
  const read = (rest = '', role: TeamRole = 'MANAGER'): request.Test =>
    world.send(request(world.server()).get(path(rest)), as(role));
  const change = (rest: string, body: object, role: TeamRole = 'MANAGER'): request.Test =>
    world.send(request(world.server()).patch(path(rest)), as(role)).send(body);
  const publish = (published: unknown, role: TeamRole = 'MANAGER'): request.Test =>
    world.send(request(world.server()).put(path('/publication')), as(role)).send({ published });
  const publicPage = (locale = 'en'): request.Test =>
    world
      .send(request(world.server()).get(`${API}/public/practices/al-noor`), undefined)
      .set('Accept-Language', locale);
  const frame = async (locale = 'en'): Promise<Frame> => {
    const answer = await world
      .send(request(world.server()).get(`${API}/public/installation`), undefined)
      .set('Accept-Language', locale)
      .expect(200);
    return answer.body as Frame;
  };
  const practiceRows = (): Promise<AuditRow[]> =>
    world.asOwner(world.alNoor(), async (owner) => {
      const { rows } = await owner.query<AuditRow>(
        "SELECT id, action FROM audit_events WHERE action ~ '^(settings|practice_page|theme)'",
      );
      return rows;
    });
  const platformRows = (): Promise<AuditRow[]> =>
    world.platform().platformAuditEvent.findMany({
      where: {
        practiceId: world.alNoor().practice.practiceId,
        action: { startsWith: 'practice.' },
      },
      select: { id: true, action: true },
    });
  /** What the work writes to both audit logs, sorted: the clock stands still, so rows share a time. */
  const written = async (
    work: () => Promise<unknown>,
  ): Promise<{ practice: string[]; platform: string[] }> => {
    const [practiceBefore, platformBefore] = [await practiceRows(), await platformRows()];
    await work();
    const added = (before: AuditRow[], after: AuditRow[]): string[] => {
      const known = new Set(before.map(({ id }) => id));
      return after
        .filter(({ id }) => !known.has(id))
        .map(({ action }) => action)
        .toSorted();
    };
    return {
      practice: added(practiceBefore, await practiceRows()),
      platform: added(platformBefore, await platformRows()),
    };
  };
  /** What the work writes while the registry takes no change of a practice, after all the rest. */
  const writtenWhileRefused = async (work: () => Promise<unknown>): ReturnType<typeof written> => {
    const registry = (sql: string): Promise<unknown> =>
      withClient(world.platformOwnerUrl(), (owner) => owner.query(sql));
    await registry('ALTER TABLE practices ADD CONSTRAINT refused CHECK (FALSE) NOT VALID');
    try {
      return await written(work);
    } finally {
      await registry('ALTER TABLE practices DROP CONSTRAINT refused');
    }
  };
  const fieldErrorsOf = (body: unknown): { field: string; code: string }[] =>
    (body as { errors: { field: string; code: string }[] }).errors.map(({ field, code }) => ({
      field,
      code,
    }));

  beforeAll(async () => {
    for (const role of ['STAFF', 'DOCTOR', 'MANAGER'] as const) team.set(role, await member(role));
  });

  // Each test starts from a public page of a practice with its name, languages and legal page.
  beforeEach(async () => {
    const { practiceId } = world.alNoor().practice;
    await world.asOwner(world.alNoor(), async (owner) => {
      await owner.query(
        `UPDATE practice_settings SET supported_locales = '{ar,en}', default_locale = 'ar'`,
      );
      await owner.query(
        `UPDATE practice_pages SET privacy_policy_url = $1, legal_notice_url = NULL,
           show_services = true, show_team = true, show_directions = true, tagline = '{}',
           highlights = '[]', visit_notes = '[]'`,
        [PRIVACY],
      );
      await owner.query(
        `UPDATE practice_themes SET preset = 'TEAL', custom_color = NULL, scale = '{}',
           adjusted = false, initials = NULL`,
      );
    });
    await world.platform().practice.updateMany({
      where: { id: practiceId },
      data: { name: { ar: 'مركز النور', en: 'Al Noor' }, publishedAt: new Date() },
    });
  });

  describe('who may do what', () => {
    it('lets the team read and only practice management change them', async () => {
      const log = await written(async () => {
        for (const role of ['STAFF', 'DOCTOR'] as const) {
          await read('', role).expect(200);
          await read('/practice-page', role).expect(200);
          await read('/practice-page/preview', role).expect(200);
          await read('/theme', role).expect(200);
          for (const [rest, body] of [
            ['', { weekStart: 1 }],
            ['/practice-page', { showTeam: false }],
            ['/theme', { preset: 'OCEAN' }],
          ] as const) {
            const refused = await change(rest, body, role).expect(403);
            expect(refused.body).toMatchObject({ code: 'FORBIDDEN' });
          }
          await publish(false, role).expect(403);
        }
      });
      expect(log).toEqual({ practice: [], platform: [] });
      expect((await frame()).published).toBe(true);
    });

    it('asks a patient for the second factor, and answers 404 in another practice', async () => {
      const patient = await world.patient(world.alNoor());
      const refused = await world.send(request(world.server()).get(path()), patient).expect(403);
      expect(refused.body).toMatchObject({ code: 'MFA_REQUIRED' });
      await world
        .send(request(world.server()).get(path('/practice-page/preview')), patient)
        .expect(403);
      const other = world.lindenhof();
      await world.send(request(world.server()).get(path('', other)), as('MANAGER')).expect(404);
      await world
        .send(request(world.server()).get(path('/practice-page/preview', other)), as('MANAGER'))
        .expect(404);
      for (const [rest, body] of [
        ['', { weekStart: 1 }],
        ['/practice-page', { showTeam: false }],
        ['/theme', { preset: 'OCEAN' }],
      ] as const) {
        await world
          .send(request(world.server()).patch(path(rest, other)), as('MANAGER'))
          .send(body)
          .expect(404);
      }
      await world
        .send(request(world.server()).put(path('/publication', other)), as('MANAGER'))
        .send({ published: false })
        .expect(404);
    });
  });

  describe('general', () => {
    it('changes what the page and the frame show on the next request, with both audit rows', async () => {
      const log = await written(async () => {
        const answer = await change('', {
          name: { ar: 'عيادة النور', en: 'Al Noor Clinic', de: 'Praxis Al Noor' },
          address: { ar: 'شارع العليا، الرياض', en: 'Olaya Street, Riyadh' },
          phone: '+966 11 111 1111',
          email: 'desk@al-noor.example',
          supportedLocales: ['de', 'ar', 'en'],
          defaultLocale: 'en',
          weekStart: 1,
          weekendDays: [6, 5],
          hourCycle: 'h12',
          numberingSystem: 'arab',
          maxHorizonDays: 60,
          minLeadTimeMinutes: 60,
          cancellationDeadlineHours: 48,
          maxFutureAppointmentsPerPatient: 3,
        }).expect(200);
        expect(answer.body).toMatchObject({
          supportedLocales: ['ar', 'de', 'en'],
          defaultLocale: 'en',
          weekendDays: [5, 6],
          timeZone: 'Asia/Riyadh',
        });
      });
      expect(log).toEqual({ practice: ['settings.update'], platform: ['practice.rename'] });
      const page = await publicPage('de-DE').expect(200);
      expect(page.body).toMatchObject({
        name: 'Praxis Al Noor',
        // Not written in German: the practice's default language.
        address: 'Olaya Street, Riyadh',
        phone: '+966 11 111 1111',
        email: 'desk@al-noor.example',
        locale: 'de',
        cancellationDeadlineHours: 48,
        hourCycle: 'h12',
      });
      expect(await frame('de')).toMatchObject({
        name: 'Praxis Al Noor',
        supportedLocales: ['ar', 'de', 'en'],
        defaultLocale: 'en',
        theme: { initials: 'PA' },
      });
    });

    it('keeps the texts of a language the practice stops offering, for when it comes back', async () => {
      await change('', {
        name: { ar: 'النور', en: 'Noor' },
        supportedLocales: ['ar'],
      }).expect(200);
      expect(await frame('en')).toMatchObject({ name: 'النور', supportedLocales: ['ar'] });
      const again = await change('', { supportedLocales: ['ar', 'en'] }).expect(200);
      expect(again.body).toMatchObject({ name: { ar: 'النور', en: 'Noor' } });
    });

    it('writes its e-mails in the languages it offers, also to an account in another one', async () => {
      const practice = world.app().get(InstallationPractice);
      expect(await practice.voiceFor('en')).toMatchObject({ locale: 'en', name: 'Al Noor' });
      await change('', { supportedLocales: ['ar'] }).expect(200);
      expect(await practice.voiceFor('en')).toMatchObject({ locale: 'ar', name: 'مركز النور' });
    });

    it('changes nothing, and logs nothing, when the registry does not take the name', async () => {
      const log = await writtenWhileRefused(() =>
        change('', { name: { ar: 'النور', en: 'Noor' }, supportedLocales: ['ar'] }).expect(500),
      );
      expect(log).toEqual({ practice: [], platform: [] });
      expect(await frame()).toMatchObject({ name: 'Al Noor', supportedLocales: ['ar', 'en'] });
    });

    it('never offers a language without a name when a new name meets a new language', async () => {
      for (let round = 0; round < 5; round += 1) {
        await change('', {
          name: { ar: 'النور', en: 'Noor', de: 'Praxis Noor' },
          supportedLocales: ['ar', 'en'],
        }).expect(200);
        await Promise.all([
          change('', { name: { ar: 'مركز النور', en: 'Al Noor' } }),
          change('', { supportedLocales: ['ar', 'en', 'de'] }),
        ]);
        const { name, supportedLocales } = (await read().expect(200)).body as {
          name: Record<string, string>;
          supportedLocales: string[];
        };
        expect(supportedLocales.filter((locale) => name[locale] === undefined)).toEqual([]);
      }
    });

    it('needs a name in a new language, and a default that is offered', async () => {
      const unnamed = await change('', { supportedLocales: ['ar', 'en', 'de'] }).expect(400);
      expect(fieldErrorsOf(unnamed.body)).toEqual([{ field: 'name.de', code: 'REQUIRED' }]);
      const noDefault = await change('', { supportedLocales: ['en'] }).expect(400);
      expect(fieldErrorsOf(noDefault.body)).toEqual([
        { field: 'defaultLocale', code: 'INVALID_VALUE' },
      ]);
      expect((await frame()).supportedLocales).toEqual(['ar', 'en']);
    });

    it.each([
      [{ email: 'desk@al-noor.example?bcc=x@evil.example' }, 'email', 'INVALID_FORMAT'],
      [{ phone: 'call us' }, 'phone', 'INVALID_FORMAT'],
      [{ supportedLocales: [] }, 'supportedLocales', 'TOO_SHORT'],
      [{ supportedLocales: ['fr'] }, 'supportedLocales', 'INVALID_VALUE'],
      [{ supportedLocales: null }, 'supportedLocales', 'INVALID_TYPE'],
      [{ weekStart: null }, 'weekStart', 'INVALID_TYPE'],
      [{ weekendDays: [0] }, 'weekendDays', 'TOO_SMALL'],
      [{ maxHorizonDays: 366 }, 'maxHorizonDays', 'TOO_LARGE'],
      [{ hourCycle: 'h11' }, 'hourCycle', 'INVALID_VALUE'],
      [{ timeZone: 'Europe/Berlin' }, 'timeZone', 'UNKNOWN_FIELD'],
      [{ slug: 'al-nour' }, 'slug', 'UNKNOWN_FIELD'],
    ])('refuses %j', async (body, field, code) => {
      const refused = await change('', body).expect(400);
      expect(fieldErrorsOf(refused.body)).toContainEqual({ field, code });
    });

    it('takes the phone number and the address away with null', async () => {
      await change('', { phone: null, email: null }).expect(200);
      expect((await publicPage().expect(200)).body).toMatchObject({ phone: null, email: null });
    });
  });

  describe('the practice page', () => {
    it('writes the texts and hides sections, which patients then cannot book from', async () => {
      const { serviceId, providerId } = world.alNoor();
      const patient = await world.patient(world.alNoor());
      const startsAt = await world.freshSlot(world.alNoor());
      const date = startsAt.toZonedDateTimeISO('Asia/Riyadh').toPlainDate().toString();
      await change('/practice-page', {
        about: { ar: 'أهلًا بكم', en: 'Welcome\nto us' },
        showTeam: false,
      }).expect(200);
      expect((await publicPage().expect(200)).body).toMatchObject({
        about: 'Welcome\nto us',
        team: [],
      });
      await world.freeTimes(patient, world.alNoor(), { serviceId, date }).expect(200);
      await world.freeTimes(patient, world.alNoor(), { serviceId, date, providerId }).expect(404);

      await change('/practice-page', { showServices: false }).expect(200);
      expect((await publicPage().expect(200)).body).toMatchObject({ services: [] });
      await world.freeTimes(patient, world.alNoor(), { serviceId, date }).expect(404);
      const refused = await world
        .book(patient, world.alNoor(), { serviceId, startsAt: startsAt.toString() })
        .expect(409);
      expect(refused.body).toMatchObject({ code: 'SERVICE_NOT_BOOKABLE' });
    });

    it('introduces the practice on the next request, each item in one language', async () => {
      const highlights = [
        {
          icon: 'users',
          title: { ar: 'للعائلة كلها', en: 'For the whole family' },
          text: { ar: 'للكبار والأطفال', en: ' Adults and children ' },
        },
        { icon: 'clock', title: { ar: 'وقت لأسئلتكم' }, text: { ar: 'نشرح كل خطوة' } },
      ];
      const saved = await change('/practice-page', {
        tagline: { ar: 'رعاية للعائلة', en: 'Care for the family', de: 'Für die Familie' },
        highlights,
        visitNotes: [{ icon: 'car', title: { ar: 'موقف', en: 'Parking' } }],
      }).expect(200);
      expect(saved.body).toMatchObject({
        // German is not offered now: its text stays for the day it is.
        tagline: { ar: 'رعاية للعائلة', en: 'Care for the family', de: 'Für die Familie' },
        visitNotes: [{ icon: 'car', title: { ar: 'موقف', en: 'Parking' }, text: {} }],
      });
      const page = (await publicPage().expect(200)).body as Record<string, unknown>;
      expect(page).toMatchObject({
        tagline: 'Care for the family',
        highlights: [
          { icon: 'users', title: 'For the whole family', text: 'Adults and children' },
          { icon: 'clock', title: 'وقت لأسئلتكم', text: 'نشرح كل خطوة' },
        ],
        visitNotes: [{ icon: 'car', title: 'Parking', text: null }],
        // Someone of this team works at the desk (D14): the page says so, and names nobody.
        receptionTeam: true,
      });
      await change('/practice-page', { showDirections: false, showTeam: false }).expect(200);
      expect((await publicPage().expect(200)).body).toMatchObject({
        visitNotes: [],
        receptionTeam: false,
      });
      // A list is replaced whole, and what a change does not name stays.
      const emptied = await change('/practice-page', { highlights: [] }).expect(200);
      expect(emptied.body).toMatchObject({
        highlights: [],
        visitNotes: [{ icon: 'car' }],
        tagline: { en: 'Care for the family' },
      });
    });

    it.each([
      [{ highlights: [{ icon: 'skull', title: { ar: 'عنوان' } }] }, 'INVALID_VALUE'],
      [{ highlights: [{ icon: 'users', title: 'Title' }] }, 'INVALID_TYPE'],
      [{ highlights: [{ icon: 'users', title: { ar: 'عنوان' }, link: 'x' }] }, 'UNKNOWN_FIELD'],
      [{ highlights: [{ icon: 'users', title: { en: 'Title' } }] }, 'REQUIRED'],
      [{ highlights: Array(5).fill({ icon: 'users', title: { ar: 'عنوان' } }) }, 'TOO_LONG'],
      [{ visitNotes: Array(7).fill({ icon: 'bus', title: { ar: 'عنوان' } }) }, 'TOO_LONG'],
      [{ visitNotes: null }, 'INVALID_TYPE'],
      [{ tagline: { ar: 'سطر\nآخر' } }, 'INVALID_FORMAT'],
      [{ about: { ar: 'x'.repeat(1201) } }, 'TOO_LONG'],
      [{ directions: { ar: 'x'.repeat(501) } }, 'TOO_LONG'],
    ])('refuses %j', async (body, code) => {
      const refused = await change('/practice-page', body).expect(400);
      expect(fieldErrorsOf(refused.body).map((error) => error.code)).toContain(code);
    });

    it('shows the team the page before it is public, as visitors will see it', async () => {
      await change('/practice-page', { tagline: { ar: 'رعاية', en: 'Care' } }).expect(200);
      const publicly = await publicPage().expect(200);
      const preview = (locale: string, role: TeamRole = 'STAFF'): request.Test =>
        read('/practice-page/preview', role).set('Accept-Language', locale);
      const before = await preview('en').expect(200);
      expect(before.body).toEqual(publicly.body);
      expect(before.headers['content-language']).toBe('en');

      await publish(false).expect(200);
      await publicPage().expect(404);
      expect((await preview('en').expect(200)).body).toEqual(publicly.body);
      expect((await preview('ar', 'DOCTOR').expect(200)).body).toMatchObject({
        tagline: 'رعاية',
        slug: 'al-noor',
        locale: 'ar',
      });
    });

    it('takes only https links, and keeps the privacy policy while the page is public', async () => {
      const refused = await change('/practice-page', {
        privacyPolicyUrl: 'javascript:alert(1)',
        legalNoticeUrl: 'http://al-noor.example/legal',
      }).expect(400);
      expect(fieldErrorsOf(refused.body)).toEqual([
        { field: 'privacyPolicyUrl', code: 'INVALID_FORMAT' },
        { field: 'legalNoticeUrl', code: 'INVALID_FORMAT' },
      ]);
      const cleared = await change('/practice-page', { privacyPolicyUrl: null }).expect(400);
      expect(fieldErrorsOf(cleared.body)).toEqual([
        { field: 'privacyPolicyUrl', code: 'REQUIRED' },
      ]);
      await change('/practice-page', {
        legalNoticeUrl: 'https://al-noor.example/legal',
      }).expect(200);
      expect((await publicPage().expect(200)).body).toMatchObject({
        privacyPolicyUrl: PRIVACY,
        legalNoticeUrl: 'https://al-noor.example/legal',
      });
    });
  });

  describe('publishing', () => {
    it('takes the page offline on the next request: nobody books, and appointments stay', async () => {
      const { serviceId } = world.alNoor();
      const patient = await world.patient(world.alNoor());
      const booked = await world
        .book(patient, world.alNoor(), {
          serviceId,
          startsAt: (await world.changeableSlot(world.alNoor())).toString(),
        })
        .expect(201);
      const { id } = booked.body as { id: string };
      const other = (await world.changeableSlot(world.alNoor())).toString();

      const offline = await written(async () => {
        const answer = await publish(false).expect(200);
        expect(answer.body).toMatchObject({ published: false });
      });
      expect(offline).toEqual({
        practice: ['practice_page.unpublish'],
        platform: ['practice.unpublish'],
      });
      await publicPage().expect(404);
      await world.book(patient, world.alNoor(), { serviceId, startsAt: other }).expect(404);
      await world.reschedule(patient, world.alNoor(), id, { startsAt: other }).expect(404);
      const stranger = await world.person();
      await world
        .send(
          request(world.server())
            .post(`${API}/practices/${world.alNoor().practice.practiceId}/me/patients`)
            .send({
              firstName: 'Sami',
              lastName: 'Beispiel',
              dateOfBirth: '1990-04-12',
              insuranceType: 'SELF_PAY',
            }),
          stranger,
        )
        .expect(404);
      // The frame, the team and the patient's own appointments go on.
      expect(await frame()).toMatchObject({ published: false, name: 'Al Noor' });
      await read().expect(200);
      await world.cancel(patient, world.alNoor(), id).expect(200);

      const online = await written(() => publish(true).expect(200));
      expect(online).toEqual({
        practice: ['practice_page.publish'],
        platform: ['practice.publish'],
      });
      await publicPage().expect(200);
      // A second time changes nothing and writes nothing.
      expect(await written(() => publish(true).expect(200))).toEqual({
        practice: [],
        platform: [],
      });
    });

    it('stays as it was, without a row in either log, when the registry does not take it', async () => {
      const log = await writtenWhileRefused(() => publish(false).expect(500));
      expect(log).toEqual({ practice: [], platform: [] });
      expect((await frame()).published).toBe(true);
      await publicPage().expect(200);
    });

    it('needs the legal pages of the market, and names those it misses', async () => {
      await publish(false).expect(200);
      await change('/practice-page', { privacyPolicyUrl: null }).expect(200);
      const refused = await publish(true).expect(409);
      expect(refused.body).toMatchObject({
        code: 'PRACTICE_PAGE_INCOMPLETE',
        params: { missingLinks: ['privacyPolicyUrl'] },
      });
      await publicPage().expect(404);
      expect(((await publish('yes').expect(400)).body as { code: string }).code).toBe(
        'VALIDATION_FAILED',
      );
    });

    it('never ends public without its privacy policy when both change at the same time', async () => {
      await publish(false).expect(200);
      await Promise.all([publish(true), change('/practice-page', { privacyPolicyUrl: null })]);
      const state = (await read('/practice-page').expect(200)).body as {
        published: boolean;
        privacyPolicyUrl: string | null;
      };
      expect(state.published && state.privacyPolicyUrl === null).toBe(false);
    });
  });

  describe('the colours', () => {
    it('makes an own colour readable and shows it on every page', async () => {
      const answer = await change('/theme', {
        preset: 'CUSTOM',
        customColor: '#A375E5',
        initials: 'AN',
      }).expect(200);
      expect(answer.body).toMatchObject({
        preset: 'CUSTOM',
        customColor: '#a375e5',
        adjusted: true,
        initials: 'AN',
      });
      const { theme } = await frame();
      expect(theme).toMatchObject({ preset: 'CUSTOM', adjusted: true, initials: 'AN' });
      expect(theme.scale).toHaveLength(11);
      expect(theme.scale[6]).toBe('#8c5ecc');
      const log = await written(async () => {
        const back = await change('/theme', { preset: 'VIOLET', initials: '' }).expect(200);
        expect(back.body).toEqual({
          preset: 'VIOLET',
          customColor: null,
          scale: [],
          adjusted: false,
          initials: null,
        });
      });
      expect(log).toEqual({ practice: ['theme.update'], platform: [] });
      expect((await frame('ar')).theme.initials).toBe('م');
    });

    it('refuses what is no colour, and an own colour without one', async () => {
      const wrong = await change('/theme', {
        preset: 'CUSTOM',
        customColor: 'red;}body{display:none',
      }).expect(400);
      expect(fieldErrorsOf(wrong.body)).toEqual([{ field: 'customColor', code: 'INVALID_FORMAT' }]);
      const none = await change('/theme', { preset: 'CUSTOM' }).expect(400);
      expect(fieldErrorsOf(none.body)).toEqual([{ field: 'customColor', code: 'REQUIRED' }]);
      expect((await frame()).theme.preset).toBe('TEAL');
    });
  });

  it('gives the audit log a group of its own for them', async () => {
    await change('/theme', { preset: 'OCEAN' }).expect(200);
    const today = world.clock.now().toZonedDateTimeISO('Asia/Riyadh').toPlainDate().toString();
    const answer = await world
      .send(
        request(world.server()).post(
          `${API}/practices/${world.alNoor().practice.practiceId}/audit-events/search`,
        ),
        as('MANAGER'),
      )
      .send({ category: 'SETTINGS', from: today, to: today })
      .expect(200);
    const { items } = answer.body as { items: { action: string; subject: { kind: string } }[] };
    expect(items).toContainEqual(
      expect.objectContaining({
        action: 'theme.update',
        subject: expect.objectContaining({ kind: 'PRACTICE' }) as unknown,
      }),
    );
    expect(items.map(({ action }) => action.split('.')[0])).not.toContain('appointment');
  });

  it('answers a booking twice with one key while the page is public (nothing else changed)', async () => {
    const { serviceId } = world.alNoor();
    const patient = await world.patient(world.alNoor());
    const startsAt = (await world.freshSlot(world.alNoor())).toString();
    const key = randomUUID();
    const first = await world
      .book(patient, world.alNoor(), { serviceId, startsAt }, key)
      .expect(201);
    const again = await world
      .book(patient, world.alNoor(), { serviceId, startsAt }, key)
      .expect(201);
    expect((again.body as { id: string }).id).toBe((first.body as { id: string }).id);
  });
});
