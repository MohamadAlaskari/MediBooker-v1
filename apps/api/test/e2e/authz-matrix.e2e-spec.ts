import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { createTestApp } from '../support/create-test-app.js';
import { AUTHZ_MATRIX } from '../integration/authz/matrix.js';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type HttpMethod = (typeof HTTP_METHODS)[number];

interface Route {
  readonly method: HttpMethod;
  readonly path: string;
  /** Its body is a picture as its bytes: JSON is refused there before anyone is asked for (415). */
  readonly takesPicture: boolean;
}

/** Where the document serves an operation. */
function routeOf(document: OpenAPIObject, operationId: string): Route {
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = item[method];
      if (operation?.operationId !== operationId) continue;
      const body = operation.requestBody;
      const takesPicture = body !== undefined && 'content' in body && 'image/png' in body.content;
      return { method, path, takesPicture };
    }
  }
  throw new Error(`no route for ${operationId}`);
}

describe('the protected operations (06 §4)', () => {
  let app: NestExpressApplication;
  let document: OpenAPIObject;

  beforeAll(async () => {
    app = await createTestApp();
    document = buildOpenApiDocument(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(Object.keys(AUTHZ_MATRIX))('%s answers 401 without a sign-in', async (operationId) => {
    const { method, path, takesPicture } = routeOf(document, operationId);
    const asked = request(app.getHttpServer())[method](path);
    const sent = takesPicture ? asked.type('image/png').send(Buffer.from('x')) : asked.send({});
    const response = await sent.expect('Content-Type', /application\/problem\+json/u);
    expect(response.status).toBe(401);
  });
});
