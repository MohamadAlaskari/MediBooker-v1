import { ApiError, isApiError, type ApiRequestInit } from '@medibooker/api-client';

/**
 * As the API takes a picture (picture.rules.ts). It looks at the bytes themselves; asked here first,
 * nobody waits for ten megabytes to go out before they hear that it was the wrong file.
 */
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
/** Ten megabytes over a slow connection: as long as the API waits for them. */
const UPLOAD_TIMEOUT_MS = 120_000;

/** Sends one picture as its bytes, or says what the API would say about the file. */
export async function sendPicture<Answer>(
  file: File,
  send: (file: File, options: ApiRequestInit) => Promise<Answer>,
): Promise<Answer> {
  if (!UPLOAD_TYPES.some((type) => type === file.type)) {
    throw new ApiError({ status: 415, code: 'PICTURE_NOT_SUPPORTED' });
  }
  if (file.size > UPLOAD_MAX_BYTES) {
    throw new ApiError({ status: 413, code: 'PICTURE_TOO_LARGE', params: { reason: 'BYTES' } });
  }
  return await send(file, {
    headers: { 'Content-Type': file.type },
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
}

/** A file that was not added, and why. */
export interface Refusal {
  readonly name: string;
  readonly error: unknown;
}

export interface UploadResult {
  readonly added: number;
  readonly refusals: readonly Refusal[];
}

/** What is wrong with one file only: the next one may be fine. */
function isAboutTheFile(error: unknown): boolean {
  return isApiError(error, 'PICTURE_NOT_SUPPORTED') || isApiError(error, 'PICTURE_TOO_LARGE');
}

/**
 * Sends several pictures one after the other: they get the order they were chosen in, and over a slow
 * connection the first is there before the second starts. What would meet every file, such as a page
 * that is full or a connection that is gone, ends it for the rest too.
 */
export async function uploadAll(
  files: readonly File[],
  {
    room,
    send,
    onStart,
  }: {
    /** How many more there is a place for. */
    readonly room: number;
    readonly send: (file: File) => Promise<unknown>;
    readonly onStart: (number: number, file: File) => void;
  },
): Promise<UploadResult> {
  const refusals: Refusal[] = [];
  let added = 0;
  let end: unknown;
  for (const [index, file] of files.entries()) {
    if (added >= room) end ??= new ApiError({ status: 409, code: 'PICTURE_LIMIT_REACHED' });
    if (end !== undefined) {
      refusals.push({ name: file.name, error: end });
      continue;
    }
    onStart(index + 1, file);
    try {
      await send(file);
      added += 1;
    } catch (error) {
      refusals.push({ name: file.name, error });
      if (!isAboutTheFile(error)) end = error;
    }
  }
  return { added, refusals };
}
