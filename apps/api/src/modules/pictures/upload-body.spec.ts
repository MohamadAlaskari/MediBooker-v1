import type { IncomingMessage } from 'node:http';
import { PassThrough } from 'node:stream';
import {
  BadRequestException,
  RequestTimeoutException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DomainException } from '../../common/errors/domain.exception.js';
import { readUpload } from './upload-body.js';

function requestOf(headers: Record<string, string> = {}): {
  readonly stream: PassThrough;
  readonly request: IncomingMessage;
} {
  const stream = new PassThrough();
  return { stream, request: Object.assign(stream, { headers }) as unknown as IncomingMessage };
}

const reasonOf = (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => undefined,
    (reason: unknown) => reason,
  );

describe('readUpload', () => {
  it('gives the whole body', async () => {
    const { stream, request } = requestOf({ 'content-length': '6' });
    const body = readUpload(request, 6);
    stream.write('abc');
    stream.end('def');
    expect((await body).toString()).toBe('abcdef');
  });

  it('gives a long body of many pieces that did not say how long it is', async () => {
    const { stream, request } = requestOf();
    const whole = Buffer.from(Array.from({ length: 300_000 }, (_, at) => at % 251));
    const body = readUpload(request, whole.length);
    for (let at = 0; at < whole.length; at += 7000) stream.write(whole.subarray(at, at + 7000));
    stream.end();
    expect((await body).equals(whole)).toBe(true);
  });

  it('keeps none of the pieces: ten million of one byte would take far more than the body', async () => {
    const { stream, request } = requestOf();
    const body = readUpload(request, 6);
    const piece = Buffer.from('abc');
    stream.write(piece);
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    piece.fill('x');
    stream.end();
    expect((await body).toString()).toBe('abc');
  });

  it('hangs up on a body cut into more pieces than any connection makes of it', async () => {
    const inPieces = async (count: number): Promise<unknown> => {
      const { stream, request } = requestOf();
      const body = readUpload(request, count);
      const result = body.catch((reason: unknown) => reason);
      for (let sent = 0; sent < count; sent += 1) stream.write('a');
      stream.end();
      return result;
    };
    expect(await inPieces(100_000)).toHaveLength(100_000);
    expect(await inPieces(100_001)).toBeInstanceOf(BadRequestException);
  });

  it('gives an empty body for a request without one', async () => {
    const { stream, request } = requestOf();
    const body = readUpload(request, 6);
    stream.end();
    expect(await body).toHaveLength(0);
  });

  it('refuses what the header promises too much of before it reads any of it', async () => {
    const { stream, request } = requestOf({ 'content-length': '7' });
    const reason = await reasonOf(readUpload(request, 6));
    expect(reason).toBeInstanceOf(DomainException);
    expect(reason).toMatchObject({ code: 'PICTURE_TOO_LARGE', params: { reason: 'BYTES' } });
    expect(stream.destroyed).toBe(false);
  });

  it('makes no room for what a header promises too much of', async () => {
    const room = vi.spyOn(Buffer, 'allocUnsafe');
    try {
      const { request } = requestOf({ 'content-length': '10000000000' });
      await reasonOf(readUpload(request, 10_000_000));
      expect(room.mock.calls.map(([bytes]) => bytes)).toEqual([64 * 1024]);
    } finally {
      room.mockRestore();
    }
  });

  it('stops at the limit without a length, and throws the rest away', async () => {
    const { stream, request } = requestOf();
    const body = reasonOf(readUpload(request, 6));
    stream.write('abcd');
    stream.write('efgh');
    expect(await body).toMatchObject({ code: 'PICTURE_TOO_LARGE' });
    // The rest still flows, so the browser can finish sending and read the answer.
    const drained = new Promise((resolve) => stream.on('end', resolve));
    stream.end('ijkl');
    await drained;
    expect(stream.readableLength).toBe(0);
  });

  it('does not wait for a body that something else has read', async () => {
    const { stream, request } = requestOf();
    stream.resume().end('{}');
    await new Promise((resolve) => stream.on('end', resolve));
    const reason = await reasonOf(readUpload(request, 6));
    expect(reason).toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('ends when the browser goes away', async () => {
    const { stream, request } = requestOf();
    const body = reasonOf(readUpload(request, 6));
    stream.write('abc');
    stream.destroy(new Error('aborted'));
    expect(await body).toBeInstanceOf(BadRequestException);
  });

  it('ends when the bytes come too slowly', async () => {
    const { request } = requestOf();
    expect(await reasonOf(readUpload(request, 6, 10))).toBeInstanceOf(RequestTimeoutException);
  });
});
