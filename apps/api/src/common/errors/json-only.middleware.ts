import type { IncomingMessage, ServerResponse } from 'node:http';
import { UnsupportedMediaTypeException } from '@nestjs/common';
import { isPictureUpload, UPLOAD_TYPES } from '../http/picture-upload.js';

const METHODS_WITH_BODY: ReadonlySet<string | undefined> = new Set(['POST', 'PUT', 'PATCH']);

const JSON_TYPES: readonly string[] = ['application/json'];

function hasBody(request: IncomingMessage): boolean {
  const { 'content-length': length, 'transfer-encoding': encoding } = request.headers;
  return encoding !== undefined || (length !== undefined && length !== '0');
}

/**
 * Answers 415 for a body that is not JSON (05 §1): the JSON parser would skip it silently, and the
 * handler would then see no body at all. The few routes that take a picture get one of its types
 * instead, and no JSON. A request without a body passes.
 */
export function jsonOnly(
  request: IncomingMessage,
  _response: ServerResponse,
  next: (error?: unknown) => void,
): void {
  const { method, url, headers } = request;
  const allowed: readonly string[] = isPictureUpload(method, url) ? UPLOAD_TYPES : JSON_TYPES;
  const type = headers['content-type']?.split(';')[0]?.trim().toLowerCase() ?? '';
  const unsupported = METHODS_WITH_BODY.has(method) && hasBody(request) && !allowed.includes(type);
  next(unsupported ? new UnsupportedMediaTypeException() : undefined);
}
