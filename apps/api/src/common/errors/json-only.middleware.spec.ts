import type { IncomingMessage, ServerResponse } from 'node:http';
import { UnsupportedMediaTypeException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { jsonOnly } from './json-only.middleware.js';

const ID = '0a1b2c3d-0000-4000-8000-000000000001';
const JSON_ROUTE = `/api/v1/practices/${ID}/settings`;
const PICTURE_ROUTE = `/api/v1/practices/${ID}/settings/logo`;

/** Whether the middleware lets a request pass, or refuses it with 415. */
function passes(
  method: string,
  url: string,
  type: string | undefined,
  headers: Readonly<Record<string, string>> = { 'content-length': '10' },
): boolean {
  const next = vi.fn();
  const request = {
    method,
    url,
    headers: { ...headers, ...(type === undefined ? {} : { 'content-type': type }) },
  } as unknown as IncomingMessage;
  jsonOnly(request, {} as ServerResponse, next);
  const [error] = next.mock.calls[0] as [unknown];
  if (error !== undefined) expect(error).toBeInstanceOf(UnsupportedMediaTypeException);
  return error === undefined;
}

describe('jsonOnly', () => {
  it('takes JSON and nothing else', () => {
    expect(passes('PATCH', JSON_ROUTE, 'application/json')).toBe(true);
    expect(passes('PATCH', JSON_ROUTE, 'Application/JSON; charset=utf-8')).toBe(true);
    for (const type of ['image/png', 'text/plain', 'application/jsonp', '', undefined]) {
      expect(passes('PATCH', JSON_ROUTE, type)).toBe(false);
    }
  });

  it('takes a picture, and no JSON, where a route takes one', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'IMAGE/PNG; x=1']) {
      expect(passes('PUT', PICTURE_ROUTE, type)).toBe(true);
    }
    for (const type of ['application/json', 'image/svg+xml', 'image/gif', undefined]) {
      expect(passes('PUT', PICTURE_ROUTE, type)).toBe(false);
    }
  });

  it('tells such a route by its method and its whole address', () => {
    expect(passes('PUT', `${PICTURE_ROUTE}?x=1`, 'image/png')).toBe(true);
    for (const [method, url] of [
      ['PATCH', PICTURE_ROUTE],
      ['PUT', `${PICTURE_ROUTE}/more`],
      ['PUT', `/more${PICTURE_ROUTE}`],
      ['PUT', JSON_ROUTE],
      ['POST', `/api/v1/auth/login?next=${PICTURE_ROUTE}`],
    ] as const) {
      expect(passes(method, url, 'image/png')).toBe(false);
    }
  });

  it('asks nothing of a request without a body', () => {
    expect(passes('POST', JSON_ROUTE, undefined, {})).toBe(true);
    expect(passes('POST', JSON_ROUTE, undefined, { 'content-length': '0' })).toBe(true);
    expect(passes('DELETE', PICTURE_ROUTE, undefined, {})).toBe(true);
    expect(passes('POST', JSON_ROUTE, undefined, { 'transfer-encoding': 'chunked' })).toBe(false);
  });
});
