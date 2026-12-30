import type { ServerResponse } from 'node:http';
import { HttpStatus, StreamableFile } from '@nestjs/common';
import { STORED_TYPE } from './domain/picture.rules.js';
import type { ReadableFile } from './picture-reading.js';
import type { PictureStore } from './picture-store.js';

/** One of a list, also marked as weak by a proxy on the way (RFC 9110 §13.1.2). */
function names(ifNoneMatch: string | undefined, tag: string): boolean {
  const known = ifNoneMatch?.split(',') ?? [];
  return known.some((each) => each.trim().replace(/^W\//, '') === tag);
}

/**
 * Sends one file, or 304 to a browser that has it already: the content of an address never changes,
 * so its tag needs no look into the storage. Whether the caller may see it was asked before.
 */
export async function answerWithFile(
  store: Pick<PictureStore, 'open'>,
  { practiceId, pictureId, width, ofPerson }: ReadableFile,
  ifNoneMatch: string | undefined,
  response: Pick<ServerResponse, 'setHeader' | 'statusCode' | 'destroy'>,
): Promise<StreamableFile | undefined> {
  const tag = `"${pictureId}-${String(width)}"`;
  const file = names(ifNoneMatch, tag) ? undefined : await store.open(practiceId, pictureId, width);
  response.setHeader('ETag', tag);
  if (ofPerson) response.setHeader('X-Robots-Tag', 'noindex');
  if (file === undefined) {
    response.statusCode = HttpStatus.NOT_MODIFIED;
    return undefined;
  }
  const answer = new StreamableFile(file.body, { type: STORED_TYPE, length: file.size });
  // A storage that stops while it reads: cut off, so that no browser keeps a part under this tag.
  return answer.setErrorHandler((error) => {
    answer.errorLogger(error);
    response.destroy();
  });
}
