import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { picturesWorld, uploadOf } from '../../../test/support/pictures-world.js';
import { UnconfiguredObjectStorage } from '../storage/unconfigured-object-storage.js';

const LINA_ACCOUNT = { userId: 'lina' };
const OMAR_ACCOUNT = { userId: 'omar' };

describe('PictureIntake', () => {
  it('gives the encoded picture on, and answers what became of it', async () => {
    const { intake, encode } = picturesWorld();
    const keep = vi.fn(() => Promise.resolve('kept'));
    await expect(intake.take('LOGO', LINA_ACCOUNT, uploadOf('bytes'), keep)).resolves.toBe('kept');
    expect(encode).toHaveBeenCalledExactlyOnceWith('LOGO', Buffer.from('bytes'));
    expect(keep).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ width: 512 }));
  });

  it('answers 503 without a storage before it reads anything', async () => {
    const { intake, encode } = picturesWorld({
      storage: (clock) => new UnconfiguredObjectStorage(clock),
    });
    const upload = uploadOf();
    await expect(intake.take('GALLERY', LINA_ACCOUNT, upload, vi.fn())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(upload.readableFlowing).toBeNull();
    expect(encode).not.toHaveBeenCalled();
  });

  it('has four under way at a time, each with its file in memory, and refuses a fifth', async () => {
    const { intake } = picturesWorld();
    const waiting: (() => void)[] = [];
    const hold = () => new Promise<void>((resolve) => waiting.push(resolve));
    const four = [LINA_ACCOUNT, LINA_ACCOUNT, OMAR_ACCOUNT, OMAR_ACCOUNT].map((account) =>
      intake.take('GALLERY', account, uploadOf(), hold),
    );
    const fifth = uploadOf();
    await expect(intake.take('GALLERY', { userId: 'admin' }, fifth, hold)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(fifth.readableFlowing).toBeNull();
    await vi.waitFor(() => {
      expect(waiting).toHaveLength(4);
    });
    for (const end of waiting) end();
    await Promise.all(four);
    await expect(
      intake.take('GALLERY', LINA_ACCOUNT, uploadOf(), () => Promise.resolve('kept')),
    ).resolves.toBe('kept');
  });

  it('gives one account two places, so that slow uploads of one leave some for the others', async () => {
    const { intake } = picturesWorld();
    const waiting: (() => void)[] = [];
    const hold = () => new Promise<void>((resolve) => waiting.push(resolve));
    const two = [1, 2].map(() => intake.take('GALLERY', LINA_ACCOUNT, uploadOf(), hold));
    const third = uploadOf();
    await expect(intake.take('LOGO', LINA_ACCOUNT, third, hold)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(third.readableFlowing).toBeNull();
    await expect(
      intake.take('GALLERY', OMAR_ACCOUNT, uploadOf(), () => Promise.resolve('kept')),
    ).resolves.toBe('kept');
    await vi.waitFor(() => {
      expect(waiting).toHaveLength(2);
    });
    for (const end of waiting) end();
    await Promise.all(two);
  });
});
