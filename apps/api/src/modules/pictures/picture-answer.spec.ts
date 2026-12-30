import { StreamableFile } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DomainException } from '../../common/errors/domain.exception.js';
import { newId, picturesWorld, PRACTICE } from '../../../test/support/pictures-world.js';
import { answerWithFile } from './picture-answer.js';

async function setUp({ ofPerson = false } = {}) {
  const world = picturesWorld();
  const { id } = await world.existing();
  const headers = new Map<string, unknown>();
  const response = {
    statusCode: 200,
    destroy: vi.fn(),
    setHeader: (name: string, value: unknown) => {
      headers.set(name, value);
    },
  };
  const open = vi.spyOn(world.store, 'open');
  const ask = (ifNoneMatch?: string, pictureId = id) =>
    answerWithFile(
      world.store,
      { practiceId: PRACTICE, pictureId, width: 96, ofPerson },
      ifNoneMatch,
      response as unknown as Parameters<typeof answerWithFile>[3],
    );
  return { tag: `"${id}-96"`, headers, response, open, ask };
}

describe('answerWithFile', () => {
  it('sends the bytes with their type, length and tag', async () => {
    const { tag, headers, response, ask } = await setUp();
    const file = await ask();
    expect(file).toBeInstanceOf(StreamableFile);
    expect(file?.getHeaders()).toMatchObject({ type: 'image/webp', length: 7 });
    expect(Object.fromEntries(headers)).toEqual({ ETag: tag });
    expect(response.statusCode).toBe(200);
  });

  it.each([
    ['its tag', (tag: string) => tag],
    ['one of a list', (tag: string) => `"other", ${tag}`],
    ['its tag, marked as weak on the way', (tag: string) => `W/${tag}`],
  ])(
    'answers 304 to a browser that names %s, without a look into the storage',
    async (_, named) => {
      const { tag, headers, response, open, ask } = await setUp();
      await expect(ask(named(tag))).resolves.toBeUndefined();
      expect(response.statusCode).toBe(304);
      expect(headers.get('ETag')).toBe(tag);
      expect(open).not.toHaveBeenCalled();
    },
  );

  it('sends the bytes to a browser that has another picture', async () => {
    const { ask } = await setUp();
    await expect(ask(`"${newId()}-96"`)).resolves.toBeInstanceOf(StreamableFile);
  });

  it('asks search engines not to keep the photo of a person', async () => {
    const { headers, ask } = await setUp({ ofPerson: true });
    await ask();
    expect(headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('cuts the answer off when the storage stops while it reads', async () => {
    const { response, ask } = await setUp();
    const file = await ask();
    const logged = vi.fn();
    file?.setErrorLogger(logged);
    const stopped = new Error('stopped');
    file?.errorHandler(stopped, response as unknown as Parameters<typeof file.errorHandler>[1]);
    expect(response.destroy).toHaveBeenCalledExactlyOnceWith();
    expect(logged).toHaveBeenCalledExactlyOnceWith(stopped);
  });

  it('sets nothing for a file that is not there', async () => {
    const { headers, ask } = await setUp();
    await expect(ask(undefined, newId())).rejects.toBeInstanceOf(DomainException);
    expect(headers.size).toBe(0);
  });
});
