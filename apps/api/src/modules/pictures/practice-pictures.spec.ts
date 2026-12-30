import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  cls,
  MANAGER,
  newId,
  picturesWorld,
  PRACTICE,
  uploadOf,
} from '../../../test/support/pictures-world.js';
import { ACTOR } from '../../../test/support/practice-settings-world.js';
import { MAX_GALLERY_PICTURES } from './domain/picture.rules.js';
import { PICTURE_AUDIT, PracticePictures } from './practice-pictures.js';

function setUp() {
  const world = picturesWorld();
  const pictures = new PracticePictures(
    world.txHost,
    cls,
    world.intake,
    world.store,
    world.asAudit,
    world.clock,
  );
  return { world, pictures };
}

describe('PracticePictures (W20, BR-22)', () => {
  it('lists the pictures in their order, with the languages to describe them in', async () => {
    const { world, pictures } = setUp();
    const second = await world.existing({ sortOrder: 2, alt: { ar: 'المدخل' } });
    const first = await world.existing({ sortOrder: 1 });
    await world.existing({ removedAt: new Date() });
    await world.existing({ storedAt: null });
    await world.existing({ kind: 'LOGO' });
    const files = { width: 512, height: 256, widths: [96, 512] };
    await expect(world.inPractice(() => pictures.list())).resolves.toEqual({
      pictures: [
        { id: first.id, ...files, alt: {} },
        { id: second.id, ...files, alt: { ar: 'المدخل' } },
      ],
      max: MAX_GALLERY_PICTURES,
      uploads: true,
      locales: ['ar', 'en'],
      defaultLocale: 'ar',
    });
  });

  it('adds one at the end: its files first, then the row that makes it a picture, audited', async () => {
    const { world, pictures } = setUp();
    await world.existing({ sortOrder: 4 });
    const added = await world.inPractice(() => pictures.add(ACTOR, uploadOf(), '203.0.113.9'));
    expect(added).toEqual({ id: added.id, width: 512, height: 256, widths: [96, 512], alt: {} });
    expect(world.live('GALLERY').map(({ id, sortOrder }) => [id, sortOrder])).toContainEqual([
      added.id,
      5,
    ]);
    await expect(world.filesOf(added)).resolves.toEqual([96, 512]);
    expect(world.audit.record).toHaveBeenCalledExactlyOnceWith({
      userId: ACTOR.userId,
      action: PICTURE_AUDIT.add,
      subjectId: PRACTICE,
      ipHash: 'ip-hash',
    });
    // The page's row: neither the limit nor the order is passed by two at a time.
    expect(world.order).toEqual(['begin', 'lock memberships', 'lock practice_pages', 'commit']);
  });

  it('refuses one more than the page can have, before it reads the file', async () => {
    const { world, pictures } = setUp();
    for (let count = 0; count < MAX_GALLERY_PICTURES; count += 1) await world.existing();
    const upload = uploadOf();
    await expect(
      world.inPractice(() => pictures.add(ACTOR, upload, undefined)),
    ).rejects.toMatchObject({ code: 'PICTURE_LIMIT_REACHED', params: { max: 12 } });
    expect(upload.readableFlowing).toBeNull();
    expect(world.encode).not.toHaveBeenCalled();
  });

  it('leaves nothing of one that came too late, or from someone who no longer manages', async () => {
    const { world, pictures } = setUp();
    for (let count = 1; count < MAX_GALLERY_PICTURES; count += 1) await world.existing();
    const encoded = world.encode.getMockImplementation();
    world.encode.mockImplementationOnce(async (kind) => {
      await world.existing();
      return (encoded ?? world.encode)(kind);
    });
    await expect(
      world.inPractice(() => pictures.add(ACTOR, uploadOf(), undefined)),
    ).rejects.toMatchObject({ code: 'PICTURE_LIMIT_REACHED' });
    expect(world.pictures).toHaveLength(MAX_GALLERY_PICTURES);

    world.pictures.splice(0);
    world.members.managing = false;
    await expect(
      world.inPractice(() => pictures.add(ACTOR, uploadOf(), undefined)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(world.pictures).toEqual([]);
    expect(world.actions()).toEqual([]);
  });

  it('says what a picture shows, trimmed and per language, and nothing for an unknown one', async () => {
    const { world, pictures } = setUp();
    const { id } = await world.existing({ alt: { ar: 'قديم', en: 'Old' } });
    const described = await world.inPractice(() =>
      pictures.describe(ACTOR, id, { alt: { ar: ' غرفة الانتظار ', en: '' } }, undefined),
    );
    expect(described).toMatchObject({ id, alt: { ar: 'غرفة الانتظار' } });
    expect(world.actions()).toEqual([PICTURE_AUDIT.describe]);
    for (const unknown of [newId(), 'no-id']) {
      await expect(
        world.inPractice(() => pictures.describe(ACTOR, unknown, { alt: {} }, undefined)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect(world.actions()).toEqual([PICTURE_AUDIT.describe]);
  });

  it.each([
    ['more than one line', { en: 'The waiting\nroom' }],
    ['more than 160 characters', { en: 'x'.repeat(161) }],
    ['a language it does not have', { xx: 'The waiting room' }],
    ['no text', { en: 42 }],
  ])('refuses a description with %s', async (_, alt) => {
    const { world, pictures } = setUp();
    const { id } = await world.existing();
    await expect(
      world.inPractice(() => pictures.describe(ACTOR, id, { alt }, undefined)),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(world.pictures[0]?.alt).toEqual({});
  });

  it('puts them in a new order, and refuses one made before another came or went', async () => {
    const { world, pictures } = setUp();
    const [a, b, c] = [await world.existing(), await world.existing(), await world.existing()];
    const ordered = await world.inPractice(() =>
      pictures.order(ACTOR, { pictureIds: [c.id.toUpperCase(), a.id, b.id] }, undefined),
    );
    expect(ordered.pictures.map(({ id }) => id)).toEqual([c.id, a.id, b.id]);
    expect(world.actions()).toEqual([PICTURE_AUDIT.order]);
    for (const pictureIds of [[a.id, b.id], [a.id, b.id, newId()], [a.id, a.id, b.id], []]) {
      await expect(
        world.inPractice(() => pictures.order(ACTOR, { pictureIds }, undefined)),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
    }
    expect(world.actions()).toEqual([PICTURE_AUDIT.order]);
  });

  it('removes one with its files, and answers NOT_FOUND for one that is gone', async () => {
    const { world, pictures } = setUp();
    const gone = await world.existing({ alt: { ar: 'المدخل' } });
    const stays = await world.existing();
    await world.inPractice(() => pictures.remove(ACTOR, gone.id, undefined));
    expect(world.pictures.map(({ id }) => id)).toEqual([stays.id]);
    await expect(world.filesOf(gone)).resolves.toEqual([]);
    await expect(world.filesOf(stays)).resolves.toEqual([96, 512]);
    expect(world.actions()).toEqual([PICTURE_AUDIT.remove]);
    for (const unknown of [gone.id, 'no-id']) {
      await expect(
        world.inPractice(() => pictures.remove(ACTOR, unknown, undefined)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect(world.actions()).toEqual([PICTURE_AUDIT.remove]);
  });

  it('lets nobody change them whose management ended after the request began', async () => {
    const { world, pictures } = setUp();
    const { id } = await world.existing();
    world.members.managing = false;
    for (const change of [
      () => pictures.describe(ACTOR, id, { alt: {} }, undefined),
      () => pictures.order(ACTOR, { pictureIds: [id] }, undefined),
      () => pictures.remove(ACTOR, id, undefined),
    ]) {
      await expect(world.inPractice<unknown>(change, MANAGER)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }
    expect(world.live('GALLERY')).toHaveLength(1);
  });
});
