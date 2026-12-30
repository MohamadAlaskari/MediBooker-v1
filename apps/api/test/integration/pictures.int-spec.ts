/**
 * The pictures of a practice's page, its logo and the photos of its doctors on real databases, with
 * the real encoder and a storage in memory (08 M01 part 3, BR-22 to BR-24, ADR 0018): who may change
 * and who may read them, what a file still knows of its upload, the limits, the doctor's own yes,
 * and that nothing is left of a picture that is gone. Drawn pictures and synthetic accounts only.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { DOCTOR_PHOTO_CONSENT_VERSION, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import sharp from 'sharp';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { base32Decode, hotp, stepOf } from '../../src/modules/auth/domain/totp.js';
import {
  MAX_GALLERY_PICTURES,
  MAX_UPLOAD_BYTES,
} from '../../src/modules/pictures/domain/picture.rules.js';
import { PictureSweepJob } from '../../src/modules/pictures/picture-sweep.job.js';
import { StaffRoles } from '../../src/modules/staff/staff-roles.js';
import { ObjectKey } from '../../src/modules/storage/object-key.js';
import { ObjectStorage, ObjectStorageError } from '../../src/modules/storage/object-storage.js';
import { InMemoryObjectStorage } from '../support/in-memory-object-storage.js';
import {
  pngClaiming,
  SAMPLE_CAMERA,
  sampleLogo,
  samplePhoto,
  sampleRoom,
} from '../support/sample-pictures.js';
import {
  API,
  type Fixture,
  NOW,
  type Person,
  useBookingWorld,
} from './appointments/booking-world.js';

interface Picture {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly widths: readonly number[];
}

interface Photo {
  readonly state: string;
  readonly picture: Picture | null;
}

/** What the public page says, as far as pictures go. */
interface Page {
  readonly pictures: readonly (Picture & { readonly alt: string })[];
  readonly theme: { readonly logo: Picture | null };
  readonly team: readonly { readonly id: string; readonly photo: Picture | null }[];
}

describe('pictures on real databases (08 M01 part 3)', () => {
  let storage: InMemoryObjectStorage;
  const world = useBookingWorld({ PRACTICE_SLUG: 'al-noor' }, (clock) => {
    storage = new InMemoryObjectStorage(clock);
    return [{ provide: ObjectStorage, useValue: storage }];
  });
  let manager: Person;
  let reception: Person;
  /** The account of the doctor whom the page lists. */
  let doctor: Person;
  let photo: Buffer;
  let logo: Buffer;

  const practiceId = (fixture: Fixture = world.alNoor()): string => fixture.practice.practiceId;
  const inPractice = (rest: string, fixture?: Fixture): string =>
    `${API}/practices/${practiceId(fixture)}${rest}`;
  const send = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    who: Person | undefined,
  ): request.Test => world.send(request(world.server())[method](path), who);
  const upload = (
    method: 'post' | 'put',
    path: string,
    file: Buffer,
    { who = manager, type = 'image/jpeg' }: { who?: Person; type?: string } = {},
  ): request.Test => send(method, path, who).type(type).send(file);

  const PICTURES = '/settings/pictures';
  const LOGO = '/settings/logo';
  const MINE = '/me/public-profile/photo';
  const photoOf = (doctorId: string): string => `/staff/doctors/${doctorId}/photo`;
  const publicFile = ({ id }: Pick<Picture, 'id'>, width: number, slug = 'al-noor'): string =>
    `${API}/public/practices/${slug}/pictures/${id}/${String(width)}`;
  const logoFile = ({ id }: Pick<Picture, 'id'>, width: number): string =>
    `${API}/public/installation/logo/${id}/${String(width)}`;
  const teamFile = ({ id }: Pick<Picture, 'id'>, width: number, fixture?: Fixture): string =>
    inPractice(`/pictures/${id}/${String(width)}`, fixture);

  const page = async (): Promise<Page> =>
    (
      await send('get', `${API}/public/practices/al-noor`, undefined)
        .set('Accept-Language', 'en')
        .expect(200)
    ).body as Page;
  const codeOf = (body: unknown): string | undefined => (body as { code?: string }).code;

  const rows = <T>(sql: string, values: unknown[] = []): Promise<T[]> =>
    world.asOwner(world.alNoor(), async (owner) => (await owner.query(sql, values)).rows as T[]);
  const auditCount = async (action: string): Promise<number> => {
    const [row] = await rows<{ count: string }>(
      'SELECT count(*) FROM audit_events WHERE action = $1',
      [action],
    );
    return Number(row?.count);
  };
  /** The files of these pictures that the storage still has. */
  const filesOf = async (...pictures: readonly Picture[]): Promise<number> => {
    let found = 0;
    for (const { id, widths } of pictures) {
      for (const width of widths) {
        const key = ObjectKey.of(practiceId(), `pictures/${id}/${String(width)}`);
        if ((await storage.head(key)) !== undefined) found += 1;
      }
    }
    return found;
  };
  const journaled = (subjectId: string) =>
    world.platform().revocationJournal.findMany({
      where: { practiceId: practiceId(), subjectId, kind: 'PHOTO_WITHDRAWN' },
      select: { occurredAt: true },
    });

  /** A confirmed account with its place in the team and its authenticator app. */
  const member = async (
    role: 'STAFF' | 'DOCTOR',
    { manages = false, providerId }: { manages?: boolean; providerId?: string } = {},
  ): Promise<Person> => {
    const who = await world.person();
    await world
      .app()
      .get(StaffRoles)
      .setRole(who.email, role, 'local:test', {
        managesPractice: manages,
        ...(providerId === undefined ? {} : { providerId }),
      });
    const start = await send('post', `${API}/me/mfa/totp`, who).expect(200);
    const { secret } = start.body as { secret: string };
    const confirmed = await send('post', `${API}/me/mfa/totp/confirm`, who)
      .send({ code: hotp(base32Decode(secret), stepOf(world.clock.now())) })
      .expect(200);
    const { tokens } = confirmed.body as { tokens: { accessToken: string } };
    return { ...who, token: tokens.accessToken };
  };

  const addPicture = async (file: Buffer = photo): Promise<Picture> =>
    (await upload('post', inPractice(PICTURES), file).expect(201)).body as Picture;
  const describePicture = ({ id }: Picture, alt: object): request.Test =>
    send('patch', inPractice(`${PICTURES}/${id}`), manager).send({ alt });
  const agree = (who: Person, { id }: Picture): request.Test =>
    send('patch', inPractice(MINE), who).send({
      pictureId: id,
      textVersion: DOCTOR_PHOTO_CONSENT_VERSION,
    });
  /** A photo that waits for the doctor, uploaded by practice management. */
  const waitingPhoto = async (doctorId: string): Promise<Picture> => {
    const answer = await upload('put', inPractice(photoOf(doctorId)), photo).expect(200);
    const { state, picture } = answer.body as Photo;
    expect(state).toBe('WAITING');
    if (picture === null) throw new Error('a photo that waits has a picture');
    return picture;
  };

  beforeAll(async () => {
    [photo, logo] = await Promise.all([samplePhoto(), sampleLogo()]);
    manager = await member('STAFF', { manages: true });
    reception = await member('STAFF');
    doctor = await member('DOCTOR', { providerId: world.alNoor().providerId });
    // The seed's consent ended when the account was linked (BR-24): the person's own yes counts.
    const mine = await send('get', inPractice('/me/public-profile'), doctor).expect(200);
    await send('patch', inPractice('/me/public-profile'), doctor)
      .send({
        consent: true,
        textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
        pageRevision: (mine.body as { page: { revision: number } }).page.revision,
        doctorId: world.alNoor().providerId,
      })
      .expect(200);
  });

  beforeEach(async () => {
    await storage.deleteAllOf(practiceId());
    await rows('DELETE FROM pictures');
    await rows("UPDATE staff_consents SET withdrawn_at = now() WHERE type = 'PHOTO'");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the pictures of the page (BR-22)', () => {
    it('are public once they are described, as files that know nothing of their camera or place', async () => {
      const picture = await addPicture();
      expect(picture).toMatchObject({
        width: 1200,
        height: 900,
        widths: [480, 960, 1200],
        alt: {},
      });
      expect((await page()).pictures).toEqual([]);
      await send('get', publicFile(picture, 480), undefined).expect(404);
      await send('get', teamFile(picture, 480), reception).expect(200);

      // In another language than the default one it is not described yet.
      await describePicture(picture, { en: 'The waiting room' }).expect(200);
      expect((await page()).pictures).toEqual([]);
      const alt = { ar: 'غرفة الانتظار', en: 'The waiting room' };
      expect((await describePicture(picture, alt).expect(200)).body).toMatchObject({ alt });
      const { id, width, height, widths } = picture;
      expect((await page()).pictures).toEqual([
        { id, width, height, widths, alt: 'The waiting room' },
      ]);

      // The upload names its camera and its place, or the next lines would prove nothing.
      expect((await sharp(photo).metadata()).exif?.includes(SAMPLE_CAMERA)).toBe(true);
      for (const each of widths) {
        const file = await send('get', publicFile(picture, each), undefined).expect(200);
        expect(file.headers).toMatchObject({
          'content-type': 'image/webp',
          'cache-control': 'private, no-cache',
          etag: `"${id}-${String(each)}"`,
          'x-content-type-options': 'nosniff',
        });
        expect(file.headers).not.toHaveProperty('x-robots-tag');
        const bytes = file.body as Buffer;
        const metadata = await sharp(bytes).metadata();
        expect(metadata).toMatchObject({ format: 'webp', width: each });
        expect(metadata).not.toHaveProperty('exif');
        expect(metadata).not.toHaveProperty('xmp');
        expect(bytes.includes(SAMPLE_CAMERA)).toBe(false);
      }
    });

    it('are asked for again at every look, and gone at once when they are removed', async () => {
      const picture = await addPicture();
      await describePicture(picture, { ar: 'المدخل' }).expect(200);
      const known = (): request.Test =>
        send('get', publicFile(picture, 480), undefined).set(
          'If-None-Match',
          `"${picture.id}-480"`,
        );
      const read = vi.spyOn(storage, 'get');
      const unchanged = await known().expect(304);
      expect(unchanged.headers.etag).toBe(`"${picture.id}-480"`);
      expect(unchanged.headers['cache-control']).toBe('private, no-cache');
      expect(read).not.toHaveBeenCalled();

      await send('delete', inPractice(`${PICTURES}/${picture.id}`), manager).expect(204);
      expect((await page()).pictures).toEqual([]);
      const gone = await known().expect(404);
      expect(gone.headers['cache-control']).toBe('no-store');
      expect(gone.headers).not.toHaveProperty('etag');
      expect(await filesOf(picture)).toBe(0);
      expect(await rows('SELECT id FROM pictures')).toEqual([]);
      await send('delete', inPractice(`${PICTURES}/${picture.id}`), manager).expect(404);
    });

    it('stand in the order practice management gives them, each change audited', async () => {
      const small = await sampleRoom({ width: 320, height: 240 }).png().toBuffer();
      const before = await auditCount('practice_page.picture.order');
      const added = [await addPicture(small), await addPicture(small), await addPicture(small)];
      const ids = added.map(({ id }) => id);
      const order = (pictureIds: readonly string[]): request.Test =>
        send('put', inPractice(`${PICTURES}/order`), manager).send({ pictureIds });
      const list = async (): Promise<string[]> => {
        const answer = await send('get', inPractice(PICTURES), reception).expect(200);
        return (answer.body as { pictures: Picture[] }).pictures.map(({ id }) => id);
      };
      expect(await list()).toEqual(ids);
      const turned = ids.toReversed();
      await order(turned).expect(200);
      expect(await list()).toEqual(turned);
      // Made before a picture came, or went: the one who made it has not seen the page of now.
      for (const stale of [ids.slice(1), [...ids, randomUUID()], [ids[0], ids[0], ids[1]]]) {
        const refused = await order(stale as string[]).expect(409);
        expect(codeOf(refused.body)).toBe('CONFLICT');
      }
      expect(await list()).toEqual(turned);
      expect(await auditCount('practice_page.picture.order')).toBe(before + 1);
    });

    it('are never more than twelve, also with three uploads at once', async () => {
      // Two people: one account has two places for uploads.
      const colleague = await member('STAFF', { manages: true });
      await rows(
        `INSERT INTO pictures (kind, sort_order, width, height, widths, created_at, stored_at)
         SELECT 'GALLERY', n, 480, 360, '{480}', now(), now() FROM generate_series(1, $1::int) AS n`,
        [MAX_GALLERY_PICTURES - 1],
      );
      const put = vi.spyOn(storage, 'put');
      const answers = await Promise.all(
        [manager, manager, colleague].map((who) =>
          upload('post', inPractice(PICTURES), photo, { who }),
        ),
      );
      expect(answers.map(({ status }) => status).toSorted()).toEqual([201, 409, 409]);
      const refused = answers.filter(({ status }) => status === 409);
      expect(refused.map(({ body }) => codeOf(body))).toEqual(
        refused.map(() => 'PICTURE_LIMIT_REACHED'),
      );
      const kept = answers.find(({ status }) => status === 201)?.body as Picture;
      const left = await rows<{ id: string }>('SELECT id FROM pictures WHERE sort_order > 11');
      expect(left).toEqual([{ id: kept.id }]);
      expect(await rows('SELECT id FROM pictures WHERE stored_at IS NULL')).toEqual([]);
      // Of every file that was stored, only the ones of the picture that stayed are left.
      const stored = await Promise.all(put.mock.calls.map(([key]) => storage.head(key)));
      expect(stored.filter((file) => file !== undefined)).toHaveLength(kept.widths.length);
      const full = await upload('post', inPractice(PICTURES), photo).expect(409);
      expect(full.body).toMatchObject({ params: { max: MAX_GALLERY_PICTURES } });
    });
  });

  describe('the logo (BR-23)', () => {
    it('stands beside the name on every page at once, in place of the one before', async () => {
      const replace = async (file: Buffer): Promise<Picture> => {
        const answer = await upload('put', inPractice(LOGO), file, { type: 'image/png' });
        expect(answer.status).toBe(200);
        return (answer.body as { picture: Picture }).picture;
      };
      const frame = async (): Promise<Picture | null> => {
        const answer = await send('get', `${API}/public/installation`, undefined).expect(200);
        return (answer.body as { theme: { logo: Picture | null } }).theme.logo;
      };
      const first = await replace(logo);
      // Cut to what can be seen: the canvas around the mark is gone.
      expect(first).toMatchObject({ width: 400, height: 100, widths: [400] });
      expect(await frame()).toEqual(first);
      expect((await page()).theme.logo).toEqual(first);
      const file = await send('get', logoFile(first, 400), undefined).expect(200);
      expect(await sharp(file.body as Buffer).metadata()).toMatchObject({ hasAlpha: true });
      await send('get', publicFile(first, 400), undefined).expect(200);

      const second = await replace(logo);
      expect(second.id).not.toBe(first.id);
      expect(await frame()).toEqual(second);
      await send('get', logoFile(first, 400), undefined).expect(404);
      expect([await filesOf(first), await filesOf(second)]).toEqual([0, 1]);

      const removed = await send('delete', inPractice(LOGO), manager).expect(200);
      expect(removed.body).toEqual({ picture: null, uploads: true });
      expect(await frame()).toBeNull();
      await send('get', logoFile(second, 400), undefined).expect(404);
      expect(await filesOf(second)).toBe(0);
    });

    it('is on the sign-in page of a practice whose page is not public, and nothing else is', async () => {
      const uploaded = await upload('put', inPractice(LOGO), logo, { type: 'image/png' });
      const { picture } = uploaded.body as { picture: Picture };
      const room = await addPicture();
      await describePicture(room, { ar: 'المدخل' }).expect(200);
      const publish = (published: boolean): Promise<unknown> =>
        send('put', inPractice('/settings/publication'), manager).send({ published }).expect(200);
      await rows("UPDATE practice_pages SET privacy_policy_url = 'https://al-noor.example/p'");
      await publish(false);
      try {
        await send('get', logoFile(picture, 400), undefined).expect(200);
        await send('get', logoFile(room, 480), undefined).expect(404);
        await send('get', publicFile(picture, 400), undefined).expect(404);
        await send('get', publicFile(room, 480), undefined).expect(404);
        await send('get', teamFile(room, 480), reception).expect(200);
      } finally {
        await publish(true);
      }
      expect((await page()).pictures).toHaveLength(1);
      await send('get', publicFile(room, 480), undefined).expect(200);
    });

    it('is refused when nobody could see it on the light plate it stands on', async () => {
      const white = await sampleLogo(undefined, undefined, { r: 255, g: 255, b: 255 });
      const refused = await upload('put', inPractice(LOGO), white, { type: 'image/png' });
      expect(refused.status).toBe(415);
      expect(refused.body).toMatchObject({
        code: 'PICTURE_NOT_SUPPORTED',
        params: { reason: 'NOT_VISIBLE' },
      });
    });
  });

  describe('the photo of a doctor (BR-24)', () => {
    it('is shown only while the doctor agrees to exactly this one', async () => {
      const doctorId = world.alNoor().providerId;
      const onPage = async (): Promise<Picture | null | undefined> =>
        (await page()).team.find(({ id }) => id === doctorId)?.photo;
      const first = await waitingPhoto(doctorId);
      expect(first).toMatchObject({ width: 512, height: 512, widths: [96, 256, 512] });
      expect(await onPage()).toBeNull();
      await send('get', publicFile(first, 256), undefined).expect(404);
      await send('get', teamFile(first, 256), manager).expect(200);
      await send('get', teamFile(first, 256), doctor).expect(200);
      await send('get', teamFile(first, 256), reception).expect(404);

      // Nobody else can agree, and nobody agrees to what they did not see or read.
      await agree(manager, first).expect(404);
      await agree(reception, first).expect(404);
      await agree(doctor, { ...first, id: randomUUID() }).expect(409);
      await send('patch', inPractice(MINE), doctor)
        .send({ pictureId: first.id, textVersion: '2020-01' })
        .expect(400);
      expect(await onPage()).toBeNull();

      expect((await agree(doctor, first).expect(200)).body).toEqual({
        state: 'AGREED',
        picture: first,
      });
      expect(await onPage()).toEqual(first);
      const file = await send('get', publicFile(first, 256), undefined).expect(200);
      expect(file.headers['x-robots-tag']).toBe('noindex');
      await send('get', teamFile(first, 256), reception).expect(200);
      const [consent] = await rows(
        `SELECT c.picture_id, c.text_version, m.user_id FROM staff_consents c
         JOIN memberships m ON m.id = c.given_by_membership_id
         WHERE c.type = 'PHOTO' AND c.withdrawn_at IS NULL`,
      );
      // Who agreed, to what and to which text, as proof (GDPR Art. 7(1)).
      expect(consent).toEqual({
        picture_id: first.id,
        text_version: DOCTOR_PHOTO_CONSENT_VERSION,
        user_id: doctor.userId,
      });

      // Another photo needs a new yes, and the one before is gone with its own.
      const journal = (await journaled(doctorId)).length;
      const second = await waitingPhoto(doctorId);
      expect(await onPage()).toBeNull();
      await send('get', publicFile(first, 256), undefined)
        .set('If-None-Match', `"${first.id}-256"`)
        .expect(404);
      expect(await filesOf(first)).toBe(0);
      expect(await journaled(doctorId)).toHaveLength(journal + 1);

      await agree(doctor, second).expect(200);
      expect(await onPage()).toEqual(second);
      const withdrawn = await send('delete', inPractice(MINE), doctor).expect(200);
      expect(withdrawn.body).toEqual({ state: 'NONE', picture: null });
      // The listing itself is another consent, and stays.
      expect(await onPage()).toBeNull();
      await send('get', publicFile(second, 256), undefined).expect(404);
      expect(await filesOf(second)).toBe(0);
      expect(await journaled(doctorId)).toHaveLength(journal + 2);
      expect(await rows("SELECT id FROM pictures WHERE kind = 'DOCTOR_PHOTO'")).toEqual([]);
    });

    it('waits also when the doctor uploads it: choosing a file is no consent', async () => {
      const mine = await upload('put', inPractice(MINE), photo, { who: doctor }).expect(200);
      expect(mine.body).toMatchObject({ state: 'WAITING' });
      const { picture } = mine.body as { picture: Picture };
      await send('get', publicFile(picture, 96), undefined).expect(404);
      // A member who is no doctor has no photo, and practice management can always remove one.
      await upload('put', inPractice(MINE), photo, { who: reception }).expect(404);
      const path = inPractice(photoOf(world.alNoor().providerId));
      const removed = await send('delete', path, manager).expect(200);
      expect(removed.body).toEqual({ state: 'NONE', picture: null });
      expect(await filesOf(picture)).toBe(0);
    });

    it('is never agreed to when it is replaced in the same moment', async () => {
      const doctorId = world.alNoor().providerId;
      for (let round = 0; round < 4; round += 1) {
        const seen = await waitingPhoto(doctorId);
        const [agreed, replaced] = await Promise.all([
          agree(doctor, seen),
          upload('put', inPractice(photoOf(doctorId)), photo),
        ]);
        expect([200, 409]).toContain(agreed.status);
        expect(replaced.status).toBe(200);
        const mine = await send('get', inPractice('/me/public-profile'), doctor).expect(200);
        const { state, picture } = (mine.body as { photo: Photo }).photo;
        expect(state).toBe('WAITING');
        expect(picture?.id).not.toBe(seen.id);
        expect((await page()).team.find(({ id }) => id === doctorId)?.photo).toBeNull();
        await send('get', publicFile(seen, 96), undefined).expect(404);
      }
    });

    it('ends when the account stops being the doctor, and needs an account in the first place', async () => {
      const doctorId = world.alNoor().otherProviderId;
      const path = inPractice(photoOf(doctorId));
      const nobody = await upload('put', path, photo).expect(409);
      expect(codeOf(nobody.body)).toBe('DOCTOR_WITHOUT_ACCOUNT');
      const leaving = await member('DOCTOR', { providerId: doctorId });
      const picture = await waitingPhoto(doctorId);
      await agree(leaving, picture).expect(200);
      await world.app().get(StaffRoles).setRole(leaving.email, null, 'local:test');
      // Nobody reads it from the commit on, also not practice management; its files go in the hour.
      await send('get', teamFile(picture, 96), manager).expect(404);
      await world.app().get(PictureSweepJob).run();
      expect(await filesOf(picture)).toBe(0);
      expect(await rows('SELECT id FROM pictures')).toEqual([]);
      expect(await journaled(doctorId)).toEqual([{ occurredAt: new Date(NOW.epochMilliseconds) }]);
      expect(await auditCount('staff.photo.end.link')).toBe(1);
      // The operator's NONE signs the account out everywhere, too.
      await agree(leaving, picture).expect(401);
    });
  });

  describe('who may do what', () => {
    const CHANGES = [
      ['post', PICTURES],
      ['put', `${PICTURES}/order`],
      ['patch', `${PICTURES}/${randomUUID()}`],
      ['delete', `${PICTURES}/${randomUUID()}`],
      ['put', LOGO],
      ['delete', LOGO],
      ['put', photoOf(randomUUID())],
      ['delete', photoOf(randomUUID())],
    ] as const;
    const READS = [PICTURES, LOGO, `/pictures/${randomUUID()}/480`];
    /** With a body the route takes: its type is checked before anyone is asked who they are. */
    const change = (
      [method, rest]: (typeof CHANGES)[number],
      who: Person | undefined,
      fixture?: Fixture,
    ): request.Test => {
      const asked = send(method, inPractice(rest, fixture), who);
      if (method === 'delete') return asked;
      const takesPicture = rest === PICTURES || rest === LOGO || rest.endsWith('/photo');
      if (takesPicture) return asked.type('image/jpeg').send(photo);
      return asked.send(method === 'put' ? { pictureIds: [] } : { alt: {} });
    };

    it('lets only practice management change them, and nobody without a sign-in read a team route', async () => {
      const patient = await world.patient(world.alNoor());
      const encodedOrStored = vi.spyOn(storage, 'put');
      for (const each of CHANGES) {
        await change(each, undefined).expect(401);
        for (const who of [reception, doctor]) await change(each, who).expect(403);
        expect(codeOf((await change(each, patient).expect(403)).body)).toBe('MFA_REQUIRED');
        await change(each, manager, world.lindenhof()).expect(404);
      }
      for (const rest of READS) {
        await send('get', inPractice(rest), undefined).expect(401);
        await send('get', inPractice(rest), patient).expect(403);
        await send('get', inPractice(rest, world.lindenhof()), manager).expect(404);
      }
      expect(encodedOrStored).not.toHaveBeenCalled();
    });

    it('never gives a picture of one practice to another', async () => {
      const uploaded = await upload('put', inPractice(LOGO), logo, { type: 'image/png' });
      const { picture } = uploaded.body as { picture: Picture };
      const at = async (path: string, who?: Person): Promise<number> =>
        (await send('get', path, who)).status;
      expect(await at(publicFile(picture, 400))).toBe(200);
      expect(await at(publicFile(picture, 400, 'lindenhof'))).toBe(404);
      expect(await at(teamFile(picture, 400, world.lindenhof()), manager)).toBe(404);
    });

    it('knows no file by a guess', async () => {
      const picture = await addPicture();
      await describePicture(picture, { ar: 'المدخل' }).expect(200);
      const files = `${API}/public/practices/al-noor/pictures`;
      const widths = ['481', '0', '-480', '480.0', '0480', '1e3', '%2e%2e', 'x'];
      const ids = [randomUUID(), 'no-id', '%2e%2e%2f'];
      for (const path of [
        ...widths.map((width) => `${picture.id}/${width}`),
        ...ids.map((id) => `${id}/480`),
      ]) {
        expect([path, (await send('get', `${files}/${path}`, undefined)).status]).toEqual([
          path,
          404,
        ]);
      }
    });
  });

  describe('what is no picture', () => {
    it('is refused by its own bytes, and nothing of it is kept', async () => {
      const put = vi.spyOn(storage, 'put');
      const refused = async (
        file: Buffer,
        type: string,
        status: number,
        body: object,
      ): Promise<void> => {
        const answer = await upload('post', inPractice(PICTURES), file, { type });
        expect(answer.status).toBe(status);
        expect(answer.body).toMatchObject(body);
      };
      const notSupported = { code: 'PICTURE_NOT_SUPPORTED' };
      await refused(Buffer.from('%PDF-1.7\nsynthetic'), 'image/png', 415, notSupported);
      await refused(Buffer.from('<svg onload="x()"/>'), 'image/webp', 415, notSupported);
      await refused(photo.subarray(0, 2000), 'image/jpeg', 415, notSupported);
      await refused(Buffer.from('{}'), 'application/json', 415, { code: 'UNSUPPORTED_MEDIA_TYPE' });
      await refused(photo, 'image/svg+xml', 415, { code: 'UNSUPPORTED_MEDIA_TYPE' });
      await refused(pngClaiming({ width: 30_000, height: 30_000 }), 'image/png', 413, {
        code: 'PICTURE_TOO_LARGE',
        params: { reason: 'PIXELS' },
      });
      expect(put).not.toHaveBeenCalled();
      expect(await rows('SELECT id FROM pictures')).toEqual([]);
    });

    it('is refused above ten megabytes, whether the body says how long it is or not', async () => {
      const app = world.app().getHttpAdapter().getInstance() as Parameters<typeof createServer>[1];
      const server = createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      try {
        const { port } = server.address() as AddressInfo;
        const megabyte = new Uint8Array(1024 * 1024);
        const bodies = [
          new Uint8Array(MAX_UPLOAD_BYTES + 1),
          Readable.toWeb(Readable.from(Array.from({ length: 12 }, () => megabyte))),
        ];
        for (const body of bodies) {
          // A connection that stays open, as a browser's and a proxy's do: the answer arrives while
          // the rest of the body is still on its way.
          const answer = await fetch(`http://127.0.0.1:${String(port)}${inPractice(PICTURES)}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${manager.token}`, 'Content-Type': 'image/png' },
            body: body as NonNullable<RequestInit['body']>,
            // Node's fetch needs it for a body that is a stream; the DOM types do not know it.
            ...{ duplex: 'half' },
          });
          expect(answer.status).toBe(413);
          expect(await answer.json()).toMatchObject({
            code: 'PICTURE_TOO_LARGE',
            params: { reason: 'BYTES' },
          });
        }
      } finally {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
    });
  });

  describe('a storage that fails', () => {
    it('is a 503, and leaves nothing of the picture', async () => {
      const put = vi.spyOn(storage, 'put');
      // One of three files does not arrive.
      put.mockImplementationOnce(() => Promise.reject(new ObjectStorageError('UNAVAILABLE')));
      const failed = await upload('post', inPractice(PICTURES), photo).expect(503);
      expect(codeOf(failed.body)).toBe('SERVICE_UNAVAILABLE');
      const left = await Promise.all(put.mock.calls.map(([key]) => storage.head(key)));
      expect(left).toEqual([undefined, undefined, undefined]);
      expect(await rows('SELECT id FROM pictures')).toEqual([]);
    });

    it('cuts a file off that stops in the middle, which no browser then keeps', async () => {
      const picture = await addPicture();
      await describePicture(picture, { ar: 'المدخل' }).expect(200);
      vi.spyOn(storage, 'get').mockResolvedValueOnce({
        size: 1000,
        contentType: 'image/webp',
        copied: false,
        body: Readable.from(
          (function* () {
            yield Buffer.alloc(10);
            throw new ObjectStorageError('UNAVAILABLE');
          })(),
          { objectMode: false },
        ),
      });
      await expect(send('get', publicFile(picture, 480), undefined)).rejects.toThrow();
      await send('get', publicFile(picture, 480), undefined).expect(200);
    });
  });

  describe('the hourly sweep', () => {
    it('deletes a photo nobody agreed to after 30 days, and what an upload or a removal left', async () => {
      const stored = await addPicture();
      const waiting = await waitingPhoto(world.alNoor().providerId);
      const left = { id: randomUUID(), width: 480, height: 360, widths: [480] };
      const removed = { ...left, id: randomUUID() };
      for (const { id } of [left, removed]) {
        await storage.put(
          ObjectKey.of(practiceId(), `pictures/${id}/480`),
          Buffer.from('x'),
          'image/webp',
        );
      }
      await rows(
        `INSERT INTO pictures (id, kind, width, height, widths, created_at, stored_at, removed_at)
         VALUES ($1, 'GALLERY', 480, 360, '{480}', $3, NULL, NULL),
                ($2, 'GALLERY', 480, 360, '{480}', $3, $3, $3)`,
        [left.id, removed.id, NOW.toString()],
      );
      const sweep = world.app().get(PictureSweepJob);
      const sweepAt = async (hours: number): Promise<number[]> => {
        world.clock.set(NOW.add({ hours }));
        // Both practices of this world, though only one has a picture.
        await expect(sweep.run()).resolves.toMatchObject({ failed: 0 });
        return Promise.all([stored, waiting, left, removed].map((each) => filesOf(each)));
      };
      expect(await sweepAt(0.5 * 2)).toEqual([3, 3, 1, 0]);
      expect(await sweepAt(2)).toEqual([3, 3, 0, 0]);
      expect(await sweepAt(30 * 24)).toEqual([3, 3, 0, 0]);
      expect(await sweepAt(30 * 24 + 1)).toEqual([3, 0, 0, 0]);
      expect(await rows('SELECT id FROM pictures')).toEqual([{ id: stored.id }]);
    });
  });
});
