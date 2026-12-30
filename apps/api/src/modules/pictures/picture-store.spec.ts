import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { newId, picturesWorld, PRACTICE } from '../../../test/support/pictures-world.js';
import { ObjectStorageError } from '../storage/object-storage.js';
import { UnconfiguredObjectStorage } from '../storage/unconfigured-object-storage.js';

const ENCODED = {
  width: 960,
  height: 640,
  files: [480, 960].map((width) => ({ width, bytes: Buffer.from(String(width)) })),
};
const AWAY = { practiceId: PRACTICE, reasonCode: 'UNAVAILABLE' };

describe('PictureStore (ADR 0018)', () => {
  it('knows whether this installation can keep files', () => {
    expect(picturesWorld().store.ready).toBe(true);
    const storage = (clock: ConstructorParameters<typeof UnconfiguredObjectStorage>[0]) =>
      new UnconfiguredObjectStorage(clock);
    expect(picturesWorld({ storage }).store.ready).toBe(false);
  });

  it('is no picture before its files are stored and its transaction made it one', async () => {
    const world = picturesWorld();
    const kept = await world.store.add(PRACTICE, { kind: 'GALLERY' }, ENCODED, async (id) => {
      expect(world.pictures).toMatchObject([{ id, storedAt: null, widths: [480, 960] }]);
      await expect(world.filesOf({ id, widths: [480, 960] })).resolves.toEqual([480, 960]);
      await world.store.finish(id, { sortOrder: 3 });
      return id;
    });
    expect(world.live('GALLERY')).toMatchObject([{ id: kept, sortOrder: 3 }]);
  });

  it('leaves nothing of one whose transaction refused it', async () => {
    const world = picturesWorld();
    let refused = '';
    await expect(
      world.store.add(PRACTICE, { kind: 'LOGO' }, ENCODED, (id) => {
        refused = id;
        return Promise.reject(new Error('refused'));
      }),
    ).rejects.toThrow('refused');
    expect(world.pictures).toEqual([]);
    await expect(world.filesOf({ id: refused, widths: [480, 960] })).resolves.toEqual([]);
  });

  it('answers 503 and leaves nothing when the storage takes only a part of it', async () => {
    const world = picturesWorld();
    const accept = vi.fn();
    vi.spyOn(world.files, 'put').mockRejectedValueOnce(new ObjectStorageError('UNAVAILABLE'));
    await expect(
      world.store.add(PRACTICE, { kind: 'GALLERY' }, ENCODED, accept),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(accept).not.toHaveBeenCalled();
    expect(world.pictures).toEqual([]);
    expect(world.logged).toEqual([{ level: 'warn', fields: AWAY, message: 'file storage failed' }]);
  });

  it('never makes one of a row that was taken back meanwhile', async () => {
    const world = picturesWorld();
    const { id } = await world.existing({ storedAt: null, removedAt: new Date() });
    await expect(world.store.finish(id)).rejects.toThrow();
    expect(world.live('GALLERY')).toEqual([]);
  });

  it('keeps the row of a removed one until its files are gone, and never rejects', async () => {
    const world = picturesWorld();
    const removed = await world.existing({ removedAt: new Date() });
    const other = await world.existing({ removedAt: new Date() });
    vi.spyOn(world.files, 'delete').mockRejectedValueOnce(new ObjectStorageError('UNAVAILABLE'));
    await expect(world.store.clear(PRACTICE, [removed, other])).resolves.toBeUndefined();
    expect(world.pictures.map(({ id }) => id)).toEqual([removed.id]);
    expect(world.logged).toEqual([
      { level: 'warn', fields: AWAY, message: 'files of a picture not deleted yet' },
    ]);
    await world.store.clear(PRACTICE, [removed]);
    expect(world.pictures).toEqual([]);
  });

  it('leaves a row to the sweep that it could not even mark, and its files with it', async () => {
    const world = picturesWorld();
    world.db.picture.updateMany.mockRejectedValueOnce(new Error('database away'));
    await expect(
      world.store.add(PRACTICE, { kind: 'GALLERY' }, ENCODED, () =>
        Promise.reject(new Error('refused')),
      ),
    ).rejects.toThrow('refused');
    const [left] = world.pictures;
    expect(left).toMatchObject({ storedAt: null, removedAt: null });
    await expect(world.filesOf(left ?? { id: newId(), widths: [] })).resolves.toEqual([480, 960]);
    expect(world.logged).toMatchObject([
      { fields: { practiceId: PRACTICE }, message: 'refused picture not marked as removed' },
    ]);
  });

  it('opens a file, and tells a missing one from a storage that is away', async () => {
    const world = picturesWorld();
    const { id } = await world.existing();
    await expect(world.store.open(PRACTICE, id, 96)).resolves.toMatchObject({ size: 7 });
    await expect(world.store.open(PRACTICE, newId(), 96)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    vi.spyOn(world.files, 'get').mockRejectedValueOnce(new ObjectStorageError('UNAVAILABLE'));
    await expect(world.store.open(PRACTICE, id, 96)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    // Anything else is a fault of the code and stays one.
    vi.spyOn(world.files, 'get').mockRejectedValueOnce(new TypeError('a fault'));
    await expect(world.store.open(PRACTICE, id, 96)).rejects.toThrow(TypeError);
  });
});
