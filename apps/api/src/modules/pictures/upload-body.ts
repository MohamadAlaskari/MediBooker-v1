import type { IncomingMessage } from 'node:http';
import {
  BadRequestException,
  RequestTimeoutException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { DomainException } from '../../common/errors/domain.exception.js';

/** 10 MB on a slow connection. After it the upload gives back its place among those under way. */
const READ_TIMEOUT_MS = 120_000;

/** Room for a body that does not say how long it is; it doubles when it is full. */
const FIRST_ROOM = 64 * 1024;

/** Far more than the slowest connection makes of 10 MB. */
const MAX_PIECES = 100_000;

/**
 * The raw body of an upload, never more of it than `maxBytes`: what the header promises is refused
 * before a byte is read, and a body without a length stops at the limit. Every piece is counted and
 * copied into one buffer: ten million of one byte, kept as they come, would take gigabytes and keep
 * the whole API waiting. The rest of a refused body is thrown away instead of the connection, so that
 * the browser gets the answer and not a reset.
 */
export function readUpload(
  request: IncomingMessage,
  maxBytes: number,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const promised = Number(request.headers['content-length'] ?? 0);
    // A body that says it is too long is refused below and gets no room for what it says.
    let body = Buffer.allocUnsafe(
      promised > 0 && promised <= maxBytes ? promised : Math.min(FIRST_ROOM, maxBytes),
    );
    let size = 0;
    let pieces = 0;

    const stop = (): void => {
      clearTimeout(timer);
      request.off('data', onData).off('end', onEnd).off('close', onGone).off('error', onGone);
    };
    const refuse = (reason: Error): void => {
      stop();
      // An error of the request nobody listens to would end the process.
      request.on('error', () => undefined).resume();
      reject(reason);
    };
    const onData = (piece: Buffer): void => {
      pieces += 1;
      if (pieces > MAX_PIECES) {
        // No browser does this, so nobody waits for an answer. It ends in `onGone`.
        request.destroy();
        return;
      }
      const end = size + piece.length;
      if (end > maxBytes) {
        refuse(tooManyBytes());
        return;
      }
      if (end > body.length) {
        const larger = Buffer.allocUnsafe(Math.min(Math.max(end, body.length * 2), maxBytes));
        body.copy(larger, 0, 0, size);
        body = larger;
      }
      piece.copy(body, size);
      size = end;
    };
    const onEnd = (): void => {
      stop();
      resolve(body.subarray(0, size));
    };
    const onGone = (): void => {
      refuse(new BadRequestException());
    };
    const timer = setTimeout(() => {
      refuse(new RequestTimeoutException());
    }, timeoutMs);

    if (promised > maxBytes) refuse(tooManyBytes());
    // Read as JSON already, at an address that is not quite the one of the route: no event would come.
    else if (request.readableEnded) refuse(new UnsupportedMediaTypeException());
    else request.on('data', onData).on('end', onEnd).on('close', onGone).on('error', onGone);
  });
}

function tooManyBytes(): DomainException {
  return new DomainException('PICTURE_TOO_LARGE', { params: { reason: 'BYTES' } });
}
