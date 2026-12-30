import { describe, expect, it } from 'vitest';
import {
  cls,
  DOCTOR,
  LINA,
  MANAGER,
  newId,
  OMAR,
  picturesWorld,
  type PictureRow,
  PRACTICE,
  RECEPTION,
} from '../../../test/support/pictures-world.js';
import { PictureReading } from './picture-reading.js';

type Route = 'ofPage' | 'ofInstallation' | 'ofTeam';

function setUp() {
  const world = picturesWorld();
  const reading = new PictureReading(world.txHost, cls);
  const agree = (type: 'PHOTO' | 'PUBLIC_PROFILE', pictureId: string | null = null): void => {
    world.consents.push({
      id: newId(),
      staffMemberId: LINA,
      type,
      pictureId,
      textVersion: 'v',
      withdrawnAt: null,
    });
  };
  /** Whether a route answers a file, or NOT_FOUND as for one that never was. */
  const isRead = async (
    route: Route,
    { id }: Pick<PictureRow, 'id'>,
    {
      width = '96',
      staff = route === 'ofTeam' ? MANAGER : undefined,
    }: {
      width?: string;
      staff?: Parameters<typeof world.inPractice>[1];
    } = {},
  ): Promise<boolean> => {
    try {
      await world.inPractice(() => reading[route](id, width), staff);
      return true;
    } catch (error) {
      expect(error).toMatchObject({ code: 'NOT_FOUND' });
      return false;
    }
  };
  return { world, reading, agree, isRead };
}

describe('PictureReading', () => {
  it('names the file and whom it belongs to, and that a photo shows a person', async () => {
    const { world, reading, agree } = setUp();
    const logo = await world.existing({ kind: 'LOGO' });
    const photo = await world.existing({ kind: 'DOCTOR_PHOTO', staffMemberId: LINA });
    agree('PUBLIC_PROFILE');
    agree('PHOTO', photo.id);
    await expect(world.inPractice(() => reading.ofPage(logo.id, '512'))).resolves.toEqual({
      practiceId: PRACTICE,
      pictureId: logo.id,
      width: 512,
      ofPerson: false,
    });
    await expect(world.inPractice(() => reading.ofPage(photo.id, '96'))).resolves.toMatchObject({
      ofPerson: true,
    });
  });

  it.each(['97', '0', '096', '-96', '96.0', '96px', '999999', '', 'NaN'])(
    'knows no width %j of a picture that has 96 and 512',
    async (width) => {
      const { world, isRead } = setUp();
      const logo = await world.existing({ kind: 'LOGO' });
      for (const route of ['ofPage', 'ofInstallation', 'ofTeam'] as const) {
        await expect(isRead(route, logo, { width })).resolves.toBe(false);
      }
    },
  );

  it('knows no picture that is unknown, removed or not stored yet', async () => {
    const { world, isRead } = setUp();
    const removed = await world.existing({ kind: 'LOGO', removedAt: new Date() });
    const unfinished = await world.existing({ kind: 'LOGO', storedAt: null });
    for (const picture of [removed, unfinished, { id: newId() }, { id: 'no-id' }]) {
      for (const route of ['ofPage', 'ofInstallation', 'ofTeam'] as const) {
        await expect(isRead(route, picture)).resolves.toBe(false);
      }
    }
  });

  it('shows a picture of the page once it is described in the default language (BR-22)', async () => {
    const { world, isRead } = setUp();
    const described = await world.existing({ alt: { ar: 'المدخل' } });
    const inEnglish = await world.existing({ alt: { en: 'The entrance' } });
    await expect(isRead('ofPage', described)).resolves.toBe(true);
    await expect(isRead('ofPage', inEnglish)).resolves.toBe(false);
    // The team sees it to describe it.
    await expect(isRead('ofTeam', inEnglish, { staff: RECEPTION })).resolves.toBe(true);
  });

  it('gives the pages of the installation its logo and nothing else', async () => {
    const { world, isRead } = setUp();
    await expect(isRead('ofInstallation', await world.existing({ kind: 'LOGO' }))).resolves.toBe(
      true,
    );
    await expect(
      isRead('ofInstallation', await world.existing({ alt: { ar: 'المدخل' } })),
    ).resolves.toBe(false);
    const photo = await world.existing({ kind: 'DOCTOR_PHOTO', staffMemberId: LINA });
    await expect(isRead('ofInstallation', photo)).resolves.toBe(false);
  });

  it('shows a photo only while its doctor agrees to it and is listed (BR-24)', async () => {
    const { world, agree, isRead } = setUp();
    const photo = await world.existing({ kind: 'DOCTOR_PHOTO', staffMemberId: LINA });
    await expect(isRead('ofPage', photo)).resolves.toBe(false);
    agree('PHOTO', photo.id);
    // Agreed to the photo, but not to be on the page at all.
    await expect(isRead('ofPage', photo)).resolves.toBe(false);
    agree('PUBLIC_PROFILE');
    await expect(isRead('ofPage', photo)).resolves.toBe(true);
    world.page.showTeam = false;
    await expect(isRead('ofPage', photo)).resolves.toBe(false);
    world.page.showTeam = true;
    const [consent] = world.consents;
    if (consent !== undefined) consent.withdrawnAt = new Date();
    await expect(isRead('ofPage', photo)).resolves.toBe(false);
  });

  it('never shows a photo for a yes to another one, or one of nobody', async () => {
    const { world, agree, isRead } = setUp();
    agree('PUBLIC_PROFILE');
    agree('PHOTO', newId());
    const photo = await world.existing({ kind: 'DOCTOR_PHOTO', staffMemberId: LINA });
    const ofNobody = await world.existing({ kind: 'DOCTOR_PHOTO' });
    await expect(isRead('ofPage', photo)).resolves.toBe(false);
    await expect(isRead('ofPage', ofNobody)).resolves.toBe(false);
  });

  it('shows a photo that waits only to its doctor and to practice management', async () => {
    const { world, isRead } = setUp();
    const photo = await world.existing({ kind: 'DOCTOR_PHOTO', staffMemberId: LINA });
    const readers = {
      manager: MANAGER,
      doctor: DOCTOR,
      otherDoctor: { ...DOCTOR, providerId: OMAR },
      reception: RECEPTION,
    };
    const allowed = await Promise.all(
      Object.entries(readers).map(async ([name, staff]) => [
        name,
        await isRead('ofTeam', photo, { staff }),
      ]),
    );
    expect(Object.fromEntries(allowed)).toEqual({
      manager: true,
      doctor: true,
      otherDoctor: false,
      reception: false,
    });
  });
});
