import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as OfferedLanguages from './offered-languages';

// The proxy asks on every request: what it loads for that stays small, without the API client.
vi.mock('@medibooker/api-client', () => {
  throw new Error('The proxy loads the API client.');
});

const ENVIRONMENT = { API_INTERNAL_URL: 'http://api:3001', PRACTICE_SLUG: 'al-noor' };
const LANGUAGES = { supportedLocales: ['ar', 'en'], defaultLocale: 'en' };

/** A web server that has just started: it knows no answer yet. */
async function newServer(): Promise<typeof OfferedLanguages> {
  vi.resetModules();
  return import('./offered-languages');
}

function apiAnswers(answer: () => Promise<Response>): ReturnType<typeof vi.fn> {
  const api = vi.fn(answer);
  vi.stubGlobal('fetch', api);
  return api;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('offeredLanguages (M01)', () => {
  it("asks the API for the practice's languages, under the visitor's address", async () => {
    const { offeredLanguages } = await newServer();
    const api = apiAnswers(() => Promise.resolve(Response.json(LANGUAGES)));
    expect(await offeredLanguages(ENVIRONMENT, '203.0.113.7')).toEqual({
      locales: ['ar', 'en'],
      defaultLocale: 'en',
    });
    const [url, init] = api.mock.calls[0] as [URL, RequestInit];
    expect(url.href).toBe('http://api:3001/api/v1/public/installation');
    expect(init.headers).toEqual({ 'X-Forwarded-For': '203.0.113.7' });
    expect(init.cache).toBe('no-store');
  });

  it('asks nothing for an installation without a practice of its own', async () => {
    const { offeredLanguages } = await newServer();
    const api = apiAnswers(() => Promise.resolve(Response.json(LANGUAGES)));
    expect(await offeredLanguages({ ...ENVIRONMENT, PRACTICE_SLUG: undefined }, null)).toBe(
      undefined,
    );
    expect(api).not.toHaveBeenCalled();
  });

  it.each([
    ['an error', () => Promise.resolve(Response.json({}, { status: 503 }))],
    ['too many questions', () => Promise.resolve(Response.json({}, { status: 429 }))],
    ['something else', () => Promise.resolve(Response.json({ supportedLocales: 'ar' }))],
    ['no JSON', () => Promise.resolve(new Response('<html>'))],
    ['no answer', () => Promise.reject(new TypeError('fetch failed'))],
  ])(
    'keeps the last ones after %s, knows none before, and no page fails',
    async (_case, answer) => {
      const { offeredLanguages } = await newServer();
      apiAnswers(answer);
      expect(await offeredLanguages(ENVIRONMENT, null)).toBeUndefined();
      apiAnswers(() => Promise.resolve(Response.json(LANGUAGES)));
      const offered = await offeredLanguages(ENVIRONMENT, null);
      expect(offered).toBeDefined();
      apiAnswers(answer);
      expect(await offeredLanguages(ENVIRONMENT, null)).toEqual(offered);
    },
  );

  it('forgets them when the installation has no practice any more', async () => {
    const { offeredLanguages } = await newServer();
    apiAnswers(() => Promise.resolve(Response.json(LANGUAGES)));
    expect(await offeredLanguages(ENVIRONMENT, null)).toBeDefined();
    apiAnswers(() => Promise.resolve(Response.json({}, { status: 404 })));
    expect(await offeredLanguages(ENVIRONMENT, null)).toBeUndefined();
  });

  it('waits a second for an answer, and no longer', async () => {
    const { offeredLanguages } = await newServer();
    const waits = vi.spyOn(AbortSignal, 'timeout');
    // As the server's own fetch: it never answers, and ends with the signal it was given.
    vi.stubGlobal(
      'fetch',
      (_url: URL, { signal }: { readonly signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new DOMException('timed out', 'TimeoutError'));
          });
        }),
    );
    expect(await offeredLanguages(ENVIRONMENT, null)).toBeUndefined();
    expect(waits).toHaveBeenCalledWith(1000);
    waits.mockRestore();
  });
});
