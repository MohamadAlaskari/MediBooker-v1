import { ApiError, isApiError, type ApiRequestInit } from '@medibooker/api-client';
import { describe, expect, it, vi } from 'vitest';
import { sendPicture, uploadAll } from './picture-upload';

const MEGABYTE = 1024 * 1024;

function file(name: string, type = 'image/jpeg', bytes = 1): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

/** What a call failed with, or undefined when it did not. */
async function failureOf(run: Promise<unknown>): Promise<unknown> {
  try {
    await run;
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('sending one picture', () => {
  it('sends the bytes under their own type, and waits as long as the API does', async () => {
    const send = vi.fn<(file: File, options: ApiRequestInit) => Promise<string>>();
    send.mockResolvedValue('added');
    const picture = file('reception.webp', 'image/webp');
    await expect(sendPicture(picture, send)).resolves.toBe('added');
    expect(send).toHaveBeenCalledExactlyOnceWith(picture, {
      headers: { 'Content-Type': 'image/webp' },
      timeoutMs: 120_000,
    });
  });

  it.each([
    ['a document', file('plan.pdf', 'application/pdf'), 'PICTURE_NOT_SUPPORTED', undefined],
    ['a drawing', file('logo.svg', 'image/svg+xml'), 'PICTURE_NOT_SUPPORTED', undefined],
    ['a file of an unknown type', file('photo.heic', ''), 'PICTURE_NOT_SUPPORTED', undefined],
    [
      'a file that is too large',
      file('scan.png', 'image/png', 10 * MEGABYTE + 1),
      'PICTURE_TOO_LARGE',
      { reason: 'BYTES' },
    ],
  ] as const)('refuses %s before anything goes out', async (_, refused, code, params) => {
    const send = vi.fn(() => Promise.resolve());
    const error = await failureOf(sendPicture(refused, send));
    expect(isApiError(error, code)).toBe(true);
    expect(isApiError(error) ? error.params : null).toEqual(params);
    expect(send).not.toHaveBeenCalled();
  });

  it('takes a file of exactly the size allowed', async () => {
    const send = vi.fn(() => Promise.resolve());
    await sendPicture(file('large.jpg', 'image/jpeg', 10 * MEGABYTE), send);
    expect(send).toHaveBeenCalledOnce();
  });
});

describe('sending several pictures', () => {
  const FILES = [file('one.jpg'), file('two.jpg'), file('three.jpg')];

  it('sends one after the other, in the order they were chosen in', async () => {
    const steps: string[] = [];
    const result = await uploadAll(FILES, {
      room: 12,
      onStart: (number, { name }) => steps.push(`${String(number)} ${name}`),
      send: async ({ name }) => {
        await Promise.resolve();
        steps.push(`${name} is there`);
      },
    });
    expect(result).toEqual({ added: 3, refusals: [] });
    expect(steps).toEqual([
      '1 one.jpg',
      'one.jpg is there',
      '2 two.jpg',
      'two.jpg is there',
      '3 three.jpg',
      'three.jpg is there',
    ]);
  });

  it.each([
    new ApiError({ status: 415, code: 'PICTURE_NOT_SUPPORTED' }),
    new ApiError({ status: 413, code: 'PICTURE_TOO_LARGE', params: { reason: 'PIXELS' } }),
  ])('goes on after a file that cannot be used ($code)', async (error) => {
    const sent: string[] = [];
    const result = await uploadAll(FILES, {
      room: 12,
      onStart: () => undefined,
      send: ({ name }) => {
        sent.push(name);
        return name === 'two.jpg' ? Promise.reject(error) : Promise.resolve();
      },
    });
    expect(result).toEqual({ added: 2, refusals: [{ name: 'two.jpg', error }] });
    expect(sent).toEqual(['one.jpg', 'two.jpg', 'three.jpg']);
  });

  it.each([
    new ApiError({ status: 409, code: 'PICTURE_LIMIT_REACHED' }),
    new TypeError('Failed to fetch'),
  ])('ends for the rest too where every file would meet the same ($message)', async (error) => {
    const sent: string[] = [];
    const result = await uploadAll(FILES, {
      room: 12,
      onStart: () => undefined,
      send: ({ name }) => {
        sent.push(name);
        return name === 'two.jpg' ? Promise.reject(error) : Promise.resolve();
      },
    });
    expect(sent).toEqual(['one.jpg', 'two.jpg']);
    expect(result).toEqual({
      added: 1,
      refusals: [
        { name: 'two.jpg', error },
        { name: 'three.jpg', error },
      ],
    });
  });

  it('sends no more than there is a place for, and says so about the others', async () => {
    const sent: string[] = [];
    const { added, refusals } = await uploadAll(FILES, {
      room: 1,
      onStart: () => undefined,
      send: ({ name }) => {
        sent.push(name);
        return Promise.resolve();
      },
    });
    expect(sent).toEqual(['one.jpg']);
    expect(added).toBe(1);
    expect(refusals.map(({ name }) => name)).toEqual(['two.jpg', 'three.jpg']);
    expect(refusals.every(({ error }) => isApiError(error, 'PICTURE_LIMIT_REACHED'))).toBe(true);
  });
});
