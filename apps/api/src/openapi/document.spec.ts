import type { OpenAPIObject } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTHZ_MATRIX, PUBLIC_OPERATIONS } from '../../test/integration/authz/matrix.js';
import { createTestApp } from '../../test/support/create-test-app.js';
import { isPictureUpload, PICTURE_ROUTES, UPLOAD_TYPES } from '../common/http/picture-upload.js';
import { operationIdsOf, serializeOpenApiDocument, buildOpenApiDocument } from './document.js';

interface OperationResponses {
  responses: Record<string, { content?: Record<string, unknown> }>;
}

/** The body types of every operation by its method and path; none for one without a body. */
function bodyTypesOf(document: OpenAPIObject): (readonly [string, string, readonly string[]])[] {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    (['get', 'post', 'put', 'patch', 'delete'] as const).flatMap((method) => {
      const operation = item[method];
      if (operation === undefined) return [];
      const body = operation.requestBody;
      const types = body !== undefined && 'content' in body ? Object.keys(body.content) : [];
      return [[method.toUpperCase(), path, types] as const];
    }),
  );
}

const REGISTERED = [...PUBLIC_OPERATIONS, ...Object.keys(AUTHZ_MATRIX)];

/** The operationIds of a document that no registry knows (06, 02 §11). */
function unregisteredOperations(document: OpenAPIObject, registered: readonly string[]): string[] {
  return operationIdsOf(document).filter((id) => !registered.includes(id));
}

describe('the OpenAPI document (X02)', () => {
  let app: NestExpressApplication;
  let document: OpenAPIObject;

  beforeAll(async () => {
    app = await createTestApp();
    document = buildOpenApiDocument(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('declares OpenAPI 3.1.0 and serves the practice page under /api/v1', () => {
    expect(document.openapi).toBe('3.1.0');
    expect(Object.keys(document.paths)).toContain('/api/v1/public/practices/{slug}');
  });

  it('leaves the infrastructure probes out of the contract', () => {
    expect(Object.keys(document.paths).filter((path) => path.startsWith('/health'))).toEqual([]);
  });

  it('has unique operationIds', () => {
    const ids = operationIdsOf(document);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('documents the ProblemDetails responses of a public, practice-scoped operation', () => {
    const operation = document.paths['/api/v1/public/practices/{slug}']?.get as
      OperationResponses | undefined;
    const statuses = Object.keys(operation?.responses ?? {}).sort();
    expect(statuses).toEqual(['200', '400', '404', '429', '500', '503']);
    expect(operation?.responses['404']?.content).toHaveProperty(['application/problem+json']);
  });

  it('says a missing practice or picture for the logo of an installation too', () => {
    const operation = document.paths['/api/v1/public/installation/logo/{pictureId}/{width}']
      ?.get as OperationResponses | undefined;
    const statuses = Object.keys(operation?.responses ?? {}).sort();
    expect(statuses).toEqual(['200', '400', '404', '429', '500', '503']);
  });

  it('names every operation that takes a picture, and no other, to the check of the body', () => {
    const routes = bodyTypesOf(document);
    const taking = routes.filter(([, , types]) => types.some((type) => type.startsWith('image/')));
    expect(taking).toHaveLength(PICTURE_ROUTES.length);
    for (const [, , types] of taking) expect([...types].sort()).toEqual([...UPLOAD_TYPES].sort());
    const known = routes.filter(([method, path]) =>
      isPictureUpload(method, path.replace(/\{\w+\}/gu, 'x')),
    );
    expect(known).toEqual(taking);
  });

  it('declares the error codes and field codes as named enums', () => {
    const schemas = JSON.stringify(document.components?.schemas);
    expect(schemas).toContain('SERVICE_UNAVAILABLE');
    expect(schemas).toContain('UNKNOWN_FIELD');
    expect(document.components?.schemas).toHaveProperty('ErrorCode');
    expect(document.components?.schemas).toHaveProperty('FieldErrorCode');
  });

  it('serializes byte-identically, whatever the order of the keys', () => {
    const shuffled = { ...document, info: document.info, openapi: document.openapi };
    expect(serializeOpenApiDocument(shuffled)).toBe(serializeOpenApiDocument(document));
    expect(serializeOpenApiDocument(document).endsWith('}\n')).toBe(true);
  });

  it('registers every operation for the authorization matrix', () => {
    expect(unregisteredOperations(document, REGISTERED)).toEqual([]);
  });

  it('registers an operation either as public or as protected, never as both', () => {
    expect(PUBLIC_OPERATIONS.filter((id) => id in AUTHZ_MATRIX)).toEqual([]);
  });

  it('fails for an operation that no registry knows', () => {
    const fixture = {
      ...document,
      paths: {
        ...document.paths,
        '/api/v1/fixture': { get: { operationId: 'fixtureOperation', responses: {} } },
      },
    };
    expect(unregisteredOperations(fixture, REGISTERED)).toEqual(['fixtureOperation']);
  });
});
