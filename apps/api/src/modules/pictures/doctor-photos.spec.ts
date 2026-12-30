import { DOCTOR_PHOTO_CONSENT_VERSION } from '@medibooker/i18n';
import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  cls,
  DOCTOR,
  LINA,
  MANAGER,
  newId,
  NOW,
  OMAR,
  picturesWorld,
  type PictureRow,
  RECEPTION,
  uploadOf,
} from '../../../test/support/pictures-world.js';
import { ACTOR } from '../../../test/support/practice-settings-world.js';
import { PHOTO_END_AUDIT } from '../staff/consent-end.js';
import { DoctorPhotos, PHOTO_AUDIT } from './doctor-photos.js';

const TEXT = DOCTOR_PHOTO_CONSENT_VERSION;
const AT = new Date(NOW.epochMilliseconds);

function setUp() {
  const world = picturesWorld();
  const photos = new DoctorPhotos(
    world.txHost,
    cls,
    world.intake,
    world.store,
    world.asRelay,
    world.asAudit,
    world.clock,
  );
  /** A photo of Dr. Lina that is there already, agreed to or not. */
  const photoOfLina = async ({ agreed = false } = {}): Promise<PictureRow> => {
    const photo = await world.existing({ kind: 'DOCTOR_PHOTO', staffMemberId: LINA });
    if (agreed) {
      world.consents.push({
        id: newId(),
        staffMemberId: LINA,
        type: 'PHOTO',
        pictureId: photo.id,
        textVersion: TEXT,
        withdrawnAt: null,
      });
    }
    return photo;
  };
  const asManager = <T>(work: () => Promise<T>) => world.inPractice(work, MANAGER);
  const asLina = <T>(work: () => Promise<T>) => world.inPractice(work, DOCTOR);
  return { world, photos, photoOfLina, asManager, asLina };
}

describe('DoctorPhotos (W15, W23, BR-24)', () => {
  it('waits for the doctor, whoever uploads it: practice management or the doctor', async () => {
    const { world, photos, asManager, asLina } = setUp();
    const byManager = await asManager(() => photos.replaceOf(ACTOR, LINA, uploadOf(), undefined));
    expect(byManager).toMatchObject({ state: 'WAITING', picture: { width: 512, height: 512 } });
    const byDoctor = await asLina(() => photos.replaceMine(ACTOR, uploadOf(), undefined));
    expect(byDoctor.state).toBe('WAITING');
    expect(byDoctor.picture?.id).not.toBe(byManager.picture?.id);
    // One photo at a time, and the files of the one before are gone.
    expect(world.pictures.map(({ id }) => id)).toEqual([byDoctor.picture?.id]);
    await expect(world.filesOf(byManager.picture ?? { id: newId(), widths: [] })).resolves.toEqual(
      [],
    );
    expect(world.consents).toEqual([]);
    expect(world.actions()).toEqual([
      PHOTO_AUDIT.upload,
      PHOTO_END_AUDIT.replace,
      PHOTO_AUDIT.upload,
    ]);
    // Nobody saw it on a page: nothing for the journal of what was taken back.
    expect(world.relay.recordRevocation).not.toHaveBeenCalled();
  });

  it('locks the memberships before the doctor, as every change of a consent does', async () => {
    const { world, photos, asManager, asLina } = setUp();
    await asManager(() => photos.replaceOf(ACTOR, LINA, uploadOf(), undefined));
    expect(world.order).toEqual(['begin', 'lock memberships', 'lock staff_members', 'commit']);
    world.order.splice(0);
    await asLina(() => photos.removeMine(ACTOR, undefined));
    expect(world.order).toEqual(['begin', 'lock memberships', 'lock staff_members', 'commit']);
  });

  it('is agreed to only by the doctor, with the photo they saw and the text they read', async () => {
    const { world, photos, photoOfLina, asLina } = setUp();
    const photo = await photoOfLina();
    const agreed = await asLina(() =>
      photos.agree(ACTOR, { pictureId: photo.id.toUpperCase(), textVersion: TEXT }, undefined),
    );
    expect(agreed).toMatchObject({ state: 'AGREED', picture: { id: photo.id } });
    expect(world.consents).toEqual([
      {
        id: expect.any(String) as string,
        staffMemberId: LINA,
        type: 'PHOTO',
        pictureId: photo.id,
        textVersion: TEXT,
        givenAt: AT,
        givenById: DOCTOR.membershipId,
        withdrawnAt: null,
      },
    ]);
    // A second click is no second consent.
    await asLina(() => photos.agree(ACTOR, { pictureId: photo.id, textVersion: TEXT }, undefined));
    expect(world.consents).toHaveLength(1);
    expect(world.actions()).toEqual([PHOTO_AUDIT.agree]);
  });

  it('renews a yes to an older text, and keeps the one before as proof', async () => {
    const { world, photos, photoOfLina, asLina } = setUp();
    const photo = await photoOfLina({ agreed: true });
    const [before] = world.consents;
    if (before === undefined) throw new Error('no consent');
    before.textVersion = '2020-01';
    await asLina(() => photos.agree(ACTOR, { pictureId: photo.id, textVersion: TEXT }, undefined));
    expect(
      world.consents.map(({ textVersion, withdrawnAt }) => [textVersion, withdrawnAt]),
    ).toEqual([
      ['2020-01', AT],
      [TEXT, null],
    ]);
  });

  it('takes no yes to another photo than the one there is', async () => {
    const { world, photos, photoOfLina, asLina } = setUp();
    const agreeTo = (pictureId: string) =>
      asLina(() => photos.agree(ACTOR, { pictureId, textVersion: TEXT }, undefined));
    await expect(agreeTo(newId())).rejects.toMatchObject({ code: 'CONFLICT' });
    await photoOfLina();
    await expect(agreeTo(newId())).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(world.consents).toEqual([]);
    expect(world.actions()).toEqual([]);
  });

  it('needs a new yes for another photo: the one before ends with its photo, journaled', async () => {
    const { world, photos, photoOfLina, asManager } = setUp();
    const before = await photoOfLina({ agreed: true });
    const after = await asManager(() => photos.replaceOf(ACTOR, LINA, uploadOf(), undefined));
    expect(after.state).toBe('WAITING');
    expect(world.consents[0]).toMatchObject({ pictureId: before.id, withdrawnAt: AT });
    const taken = { kind: 'PHOTO_WITHDRAWN', subjectId: LINA, occurredAt: NOW.toString() };
    expect(world.relay.recordRevocation).toHaveBeenCalledExactlyOnceWith(taken);
    expect(world.relay.journalNow).toHaveBeenCalledExactlyOnceWith(
      expect.any(String) as string,
      9n,
      taken,
    );
    expect(world.order.slice(-2)).toEqual(['commit', 'journal']);
    expect(world.actions()).toEqual([PHOTO_END_AUDIT.replace, PHOTO_AUDIT.upload]);
  });

  it.each([
    ['takes back the yes to an agreed one', true, PHOTO_END_AUDIT.withdraw],
    ['only removes one that waits', false, PHOTO_END_AUDIT.remove],
  ])('the doctor %s, and its files are gone', async (_, agreed, action) => {
    const { world, photos, photoOfLina, asLina } = setUp();
    const photo = await photoOfLina({ agreed });
    await expect(asLina(() => photos.removeMine(ACTOR, undefined))).resolves.toEqual({
      state: 'NONE',
      picture: null,
    });
    expect(world.actions()).toEqual([action]);
    expect(world.pictures).toEqual([]);
    await expect(world.filesOf(photo)).resolves.toEqual([]);
    expect(world.relay.journalNow).toHaveBeenCalledTimes(agreed ? 1 : 0);
    // Without a photo there is nothing to take back.
    await asLina(() => photos.removeMine(ACTOR, undefined));
    expect(world.actions()).toEqual([action]);
  });

  it('practice management removes an agreed one too, and it is no withdrawal of the doctor', async () => {
    const { world, photos, photoOfLina, asManager } = setUp();
    await photoOfLina({ agreed: true });
    await expect(asManager(() => photos.removeOf(ACTOR, LINA, undefined))).resolves.toMatchObject({
      state: 'NONE',
    });
    expect(world.actions()).toEqual([PHOTO_END_AUDIT.remove]);
    expect(world.consents[0]?.withdrawnAt).toEqual(AT);
    expect(world.relay.journalNow).toHaveBeenCalledOnce();
  });

  it('takes no photo of a doctor nobody could agree for, and removes one all the same', async () => {
    const { world, photos, photoOfLina, asManager } = setUp();
    const upload = uploadOf();
    await expect(
      asManager(() => photos.replaceOf(ACTOR, OMAR, upload, undefined)),
    ).rejects.toMatchObject({ code: 'DOCTOR_WITHOUT_ACCOUNT' });
    expect(upload.readableFlowing).toBeNull();
    // The account went while the file was on its way.
    const encoded = world.encode.getMockImplementation();
    world.encode.mockImplementationOnce((kind) => {
      world.members.linaStatus = 'DISABLED';
      return (encoded ?? world.encode)(kind);
    });
    await expect(
      asManager(() => photos.replaceOf(ACTOR, LINA, uploadOf(), undefined)),
    ).rejects.toMatchObject({ code: 'DOCTOR_WITHOUT_ACCOUNT' });
    expect(world.pictures).toEqual([]);
    await photoOfLina();
    await asManager(() => photos.removeOf(ACTOR, LINA, undefined));
    expect(world.pictures).toEqual([]);
  });

  it('answers NOT_FOUND for an unknown doctor, and to a member who is no doctor', async () => {
    const { world, photos, asManager } = setUp();
    for (const unknown of [newId(), 'no-id']) {
      await expect(
        asManager(() => photos.replaceOf(ACTOR, unknown, uploadOf(), undefined)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(
        asManager(() => photos.removeOf(ACTOR, unknown, undefined)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    for (const mine of [
      () => photos.replaceMine(ACTOR, uploadOf(), undefined),
      () => photos.agree(ACTOR, { pictureId: newId(), textVersion: TEXT }, undefined),
      () => photos.removeMine(ACTOR, undefined),
    ]) {
      await expect(world.inPractice(mine, RECEPTION)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
  });

  it.each([
    ['is another doctor by now', { doctor: OMAR }],
    ['is no doctor any more', { doctor: null }],
    ['was deactivated', { active: false }],
  ])('leaves a photo alone when the account %s', async (_, change) => {
    const { world, photos, photoOfLina, asLina } = setUp();
    const photo = await photoOfLina({ agreed: true });
    Object.assign(world.members, change);
    for (const mine of [
      () => photos.replaceMine(ACTOR, uploadOf(), undefined),
      () => photos.agree(ACTOR, { pictureId: photo.id, textVersion: TEXT }, undefined),
      () => photos.removeMine(ACTOR, undefined),
    ]) {
      await expect(asLina(mine)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect(world.live('DOCTOR_PHOTO').map(({ id }) => id)).toEqual([photo.id]);
    expect(world.consents[0]?.withdrawnAt).toBeNull();
  });

  it('lets no manager change one whose management ended after the request began', async () => {
    const { world, photos, photoOfLina, asManager } = setUp();
    const photo = await photoOfLina();
    world.members.managing = false;
    for (const change of [
      () => photos.replaceOf(ACTOR, LINA, uploadOf(), undefined),
      () => photos.removeOf(ACTOR, LINA, undefined),
    ]) {
      await expect(asManager(change)).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(world.pictures.map(({ id }) => id)).toEqual([photo.id]);
  });
});
