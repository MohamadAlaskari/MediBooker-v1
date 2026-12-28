import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../support/create-test-app.js';
import { PRACTICE_A } from '../support/practice-routes.js';

/** What the settings do needs databases (practice-settings.int-spec.ts); their limits do not. */
describe('the limit on changes of the settings (08 M01)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['patch', 'settings'],
    ['patch', 'settings/practice-page'],
    ['put', 'settings/publication'],
    ['patch', 'settings/theme'],
  ] as const)(
    'answers the 31st %s of %s from one address within a minute with 429, before it asks who that is',
    async (method, path) => {
      const statuses: number[] = [];
      for (let count = 0; count <= 30; count += 1) {
        const { status } = await request(app.getHttpServer())
          [method](`/api/v1/practices/${PRACTICE_A}/${path}`)
          .send({});
        statuses.push(status);
      }
      expect(statuses).toEqual([...Array.from({ length: 30 }, () => 401), 429]);
    },
  );
});
