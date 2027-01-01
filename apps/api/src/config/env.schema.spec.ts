import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv, type EnvSource } from './env.schema.js';

/** A platform database URL for local and ci. */
const LOCAL_DATABASE_URL = 'postgresql://platform_app:pw@127.0.0.1:5432/medibooker_platform';

/** The platform database URL of a deployment: TLS with certificate and host-name checks. */
const DEPLOYED_DATABASE_URL =
  'postgresql://platform_app:pw@db.internal.test:5432/medibooker_platform?sslmode=verify-full&sslrootcert=/run/secrets/ca.pem';

const LOCAL: EnvSource = { APP_ENV: 'local', PLATFORM_DATABASE_URL: LOCAL_DATABASE_URL };

const CI: EnvSource = { ...LOCAL, APP_ENV: 'ci' };

const PRODUCTION: EnvSource = {
  APP_ENV: 'production',
  NODE_ENV: 'production',
  TRUST_PROXY_HOPS: '1',
  PLATFORM_DATABASE_URL: DEPLOYED_DATABASE_URL,
  MARKETS: 'SA',
  PUBLIC_WEB_URL: 'https://web.example.test',
  PRACTICE_SLUG: 'al-noor',
  AUTH_SIGNING_KEY_REFS: 'hosted:auth-signing-key',
  AUTH_SECRET_REF: 'hosted:auth-secret',
  FIELD_ENCRYPTION_KEY_REFS: 'hosted:field-encryption-key',
  BLIND_INDEX_KEY_REF: 'hosted:blind-index-key',
};

const STAGING: EnvSource = { ...PRODUCTION, APP_ENV: 'staging' };

class ExitCalled extends Error {
  constructor(readonly code: string | number | null | undefined) {
    super('process.exit was called');
  }
}

/** Runs parseEnv on an invalid source and returns the exit code and everything written to stderr. */
function parseInvalid(source: EnvSource): {
  code: string | number | null | undefined;
  stderr: string;
} {
  const written: string[] = [];
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new ExitCalled(code);
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  });
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof ExitCalled) return { code: error.code, stderr: written.join('') };
    throw error;
  }
  throw new Error('parseEnv accepted an invalid environment');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseEnv', () => {
  it('applies the 02 §7 defaults for a local environment', () => {
    expect(parseEnv(LOCAL)).toEqual({
      NODE_ENV: 'development',
      APP_ENV: 'local',
      PORT: 3001,
      HOST: '0.0.0.0',
      LOG_LEVEL: 'info',
      LOG_PRETTY: false,
      CORS_ORIGINS: [],
      TRUST_PROXY_HOPS: 0,
      OPENAPI_UI_ENABLED: false,
      RATE_LIMIT_PER_MINUTE: 120,
      PLATFORM_DATABASE_URL: LOCAL_DATABASE_URL,
      PLATFORM_DATABASE_POOL_MAX: 10,
      PRACTICE_POOL_MAX: 3,
      PRACTICE_CLIENTS_MAX: 40,
      PRACTICE_CLIENT_IDLE_MS: 60_000,
      PUBLIC_PRACTICE_CLIENTS_MAX: 10,
      ME_FANOUT_MAX_PRACTICES: 20,
      ME_FANOUT_CONCURRENCY: 4,
      ME_FANOUT_TIMEOUT_MS: 2000,
      FANOUT_PRACTICE_CLIENTS_MAX: 20,
      JOB_PRACTICE_CLIENTS_MAX: 4,
      PRACTICE_CLIENT_CREATIONS_PER_SECOND: 5,
      PRACTICE_SECRET_TTL_MS: 600_000,
      DATABASE_CLUSTER_ENDPOINTS: new Map(),
      DATABASE_TX_MAX_WAIT_MS: 2000,
      DATABASE_TX_TIMEOUT_MS: 5000,
      DATABASE_LOCK_TIMEOUT_MS: 2000,
      MARKETS: [],
      AUTH_SIGNING_KEY_REFS: ['dev:auth-signing-key'],
      AUTH_SECRET_REF: 'dev:auth-secret',
      FIELD_ENCRYPTION_KEY_REFS: ['dev:field-encryption-key'],
      BLIND_INDEX_KEY_REF: 'dev:blind-index-key',
      PUBLIC_WEB_URL: 'http://localhost:3000',
      MAIL_FROM: 'MediBooker <no-reply@medibooker.invalid>',
      OUTBOX_POLL_SECONDS: 5,
      RELAY_POLL_SECONDS: 900,
      SUPPORT_ACCESS_ENABLED: false,
      SUPPORT_ACCESS_MAX_HOURS: 72,
    });
  });

  it('reads the explicit values', () => {
    const env = parseEnv({
      ...CI,
      NODE_ENV: 'test',
      PORT: '4000',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'debug',
      TRUST_PROXY_HOPS: '2',
      RATE_LIMIT_PER_MINUTE: '30',
    });
    expect(env).toMatchObject({
      APP_ENV: 'ci',
      NODE_ENV: 'test',
      PORT: 4000,
      HOST: '127.0.0.1',
      LOG_LEVEL: 'debug',
      TRUST_PROXY_HOPS: 2,
      RATE_LIMIT_PER_MINUTE: 30,
    });
  });

  it('ignores unknown keys, so the ambient environment never fails the parse', () => {
    expect(parseEnv({ ...LOCAL, PATH: '/usr/bin', SOMETHING_ELSE: 'x' })).not.toHaveProperty(
      'SOMETHING_ELSE',
    );
  });

  it('treats an empty value as unset', () => {
    const env = parseEnv({ ...LOCAL, PORT: '', TRUST_PROXY_HOPS: '', CORS_ORIGINS: '' });
    expect(env.PORT).toBe(3001);
    expect(env.TRUST_PROXY_HOPS).toBe(0);
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it('treats a blank value as unset, never as 0', () => {
    const env = parseEnv({
      ...LOCAL,
      PORT: ' ',
      TRUST_PROXY_HOPS: '\t',
      CORS_ORIGINS: '\n',
    });
    expect(env.PORT).toBe(3001);
    expect(env.TRUST_PROXY_HOPS).toBe(0);
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it('reads booleans strictly: "false" is false and "true" is true', () => {
    expect(parseEnv({ ...LOCAL, LOG_PRETTY: 'false' }).LOG_PRETTY).toBe(false);
    expect(parseEnv({ ...LOCAL, LOG_PRETTY: 'true' }).LOG_PRETTY).toBe(true);
    expect(parseInvalid({ ...LOCAL, LOG_PRETTY: '1' }).stderr).toContain('LOG_PRETTY');
    expect(parseInvalid({ ...LOCAL, OPENAPI_UI_ENABLED: 'TRUE' }).stderr).toContain(
      'OPENAPI_UI_ENABLED',
    );
  });

  it('rejects a missing APP_ENV instead of falling back to the least restrictive environment', () => {
    const result = parseInvalid({
      NODE_ENV: 'development',
      PLATFORM_DATABASE_URL: LOCAL_DATABASE_URL,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('APP_ENV (invalid_value)');
  });

  it.each(['0', '65536', '3.5', 'secret-value', '0x1', '1e3', '+3001', '-1', ' 3001'])(
    'rejects the port %j: integers are decimal digits only',
    (port) => {
      expect(parseInvalid({ ...LOCAL, PORT: port }).stderr).toContain('PORT (');
    },
  );

  it.each(['0', '73', '1.5'])(
    'rejects %s as the longest support access in hours: 1 to 72 (ADR 0005 §9.4)',
    (hours) => {
      expect(parseInvalid({ ...LOCAL, SUPPORT_ACCESS_MAX_HOURS: hours }).stderr).toContain(
        'SUPPORT_ACCESS_MAX_HOURS (',
      );
    },
  );

  it('reads an integer with leading zeros as decimal', () => {
    expect(parseEnv({ ...LOCAL, PORT: '03001' }).PORT).toBe(3001);
  });

  it('exits with code 1 and names the invalid keys, sorted, never their values', () => {
    const result = parseInvalid({
      APP_ENV: 'secret-value',
      PORT: 'secret-value',
      LOG_LEVEL: 'secret-value',
      CORS_ORIGINS: 'secret-value',
      PLATFORM_DATABASE_URL: LOCAL_DATABASE_URL,
    });
    expect(result.code).toBe(1);
    expect(result.stderr).not.toContain('secret-value');
    const keys = result.stderr
      .split('\n')
      .filter((line) => line.startsWith('  '))
      .map((line) => line.trim().split(' ')[0]);
    expect(keys).toEqual(['APP_ENV', 'CORS_ORIGINS', 'LOG_LEVEL', 'PORT']);
  });

  it('checks the rules that do not depend on APP_ENV also when APP_ENV is invalid', () => {
    const { stderr } = parseInvalid({
      APP_ENV: 'secret-value',
      NODE_ENV: 'production',
      LOG_PRETTY: 'true',
      PLATFORM_DATABASE_URL: LOCAL_DATABASE_URL,
    });
    expect(stderr).toContain('APP_ENV (invalid_value)');
    expect(stderr).toContain('LOG_PRETTY (custom: not_allowed_with_node_env_production)');
    expect(stderr).not.toContain('secret-value');
  });

  describe('LOG_PRETTY=true, which needs the devDependency pino-pretty', () => {
    it.each([
      ['production', PRODUCTION],
      ['staging', STAGING],
      ['the built image under APP_ENV=local', { ...LOCAL, NODE_ENV: 'production' }],
    ])('is rejected with NODE_ENV=production: %s', (_case, source) => {
      expect(parseInvalid({ ...source, LOG_PRETTY: 'true' }).stderr).toContain(
        'LOG_PRETTY (custom: not_allowed_with_node_env_production)',
      );
    });

    it('is accepted in development', () => {
      expect(parseEnv({ ...LOCAL, NODE_ENV: 'development', LOG_PRETTY: 'true' })).toMatchObject({
        LOG_PRETTY: true,
      });
    });
  });

  describe('CORS_ORIGINS', () => {
    it('reads a comma-separated list of origins', () => {
      expect(
        parseEnv({
          ...LOCAL,
          CORS_ORIGINS: 'https://web.example.test, http://localhost:3000',
        }).CORS_ORIGINS,
      ).toEqual(['https://web.example.test', 'http://localhost:3000']);
    });

    it.each([
      '*',
      'https://web.example.test/',
      'https://web.example.test/path',
      'web.example.test',
    ])('rejects %s, which is not an origin', (origin) => {
      expect(parseInvalid({ ...LOCAL, CORS_ORIGINS: origin }).stderr).toContain(
        'CORS_ORIGINS (custom: not_an_origin)',
      );
    });
  });

  describe('in production', () => {
    it('accepts a complete production environment', () => {
      expect(parseEnv({ ...PRODUCTION, CORS_ORIGINS: 'https://web.example.test' })).toMatchObject({
        APP_ENV: 'production',
        TRUST_PROXY_HOPS: 1,
        CORS_ORIGINS: ['https://web.example.test'],
      });
    });

    it('rejects OPENAPI_UI_ENABLED=true', () => {
      expect(parseInvalid({ ...PRODUCTION, OPENAPI_UI_ENABLED: 'true' }).stderr).toContain(
        'OPENAPI_UI_ENABLED (custom: not_allowed_in_production)',
      );
    });

    it('rejects LOG_PRETTY=true', () => {
      expect(parseInvalid({ ...PRODUCTION, LOG_PRETTY: 'true' }).stderr).toContain(
        'LOG_PRETTY (custom: not_allowed_with_node_env_production)',
      );
    });

    it.each([undefined, '', ' ', '\t'])(
      'rejects a missing TRUST_PROXY_HOPS, also when it is %j',
      (hops) => {
        expect(parseInvalid({ ...PRODUCTION, TRUST_PROXY_HOPS: hops }).stderr).toContain(
          'TRUST_PROXY_HOPS (custom: required_in_staging_and_production)',
        );
      },
    );

    it('requires NODE_ENV=production', () => {
      expect(parseInvalid({ ...PRODUCTION, NODE_ENV: 'development' }).stderr).toContain(
        'NODE_ENV (custom: production_required_in_staging_and_production)',
      );
    });

    it('rejects a CORS origin without https', () => {
      expect(
        parseInvalid({ ...PRODUCTION, CORS_ORIGINS: 'http://web.example.test' }).stderr,
      ).toContain('CORS_ORIGINS (custom: https_required_in_production)');
    });

    it('names every invalid key at once: a malformed PORT does not hide a missing TRUST_PROXY_HOPS', () => {
      const { code, stderr } = parseInvalid({
        ...PRODUCTION,
        TRUST_PROXY_HOPS: undefined,
        PORT: 'secret-value',
      });
      expect(code).toBe(1);
      expect(stderr).toContain('PORT (invalid_format)');
      expect(stderr).toContain('TRUST_PROXY_HOPS (custom: required_in_staging_and_production)');
      expect(stderr).not.toContain('secret-value');
    });

    it('checks the other rules when CORS_ORIGINS is not an origin, without reading its value', () => {
      const { stderr } = parseInvalid({
        ...PRODUCTION,
        CORS_ORIGINS: 'secret-value',
        LOG_PRETTY: 'true',
      });
      expect(stderr).toContain('CORS_ORIGINS (custom: not_an_origin)');
      expect(stderr).not.toContain('CORS_ORIGINS (custom: https_required_in_production)');
      expect(stderr).toContain('LOG_PRETTY (custom: not_allowed_with_node_env_production)');
      expect(stderr).not.toContain('secret-value');
    });
  });

  describe('in staging', () => {
    it('requires TRUST_PROXY_HOPS and NODE_ENV=production', () => {
      const { stderr } = parseInvalid({ ...STAGING, NODE_ENV: undefined, TRUST_PROXY_HOPS: '' });
      expect(stderr).toContain('TRUST_PROXY_HOPS (custom: required_in_staging_and_production)');
      expect(stderr).toContain('NODE_ENV (custom: production_required_in_staging_and_production)');
    });

    it('accepts a complete staging environment', () => {
      expect(parseEnv(STAGING)).toMatchObject({ APP_ENV: 'staging', TRUST_PROXY_HOPS: 1 });
    });
  });

  describe.each([
    ['staging', STAGING],
    ['production', PRODUCTION],
  ])('LOG_LEVEL and RATE_LIMIT_PER_MINUTE in %s', (_name, deployed) => {
    it.each(['fatal', 'silent'])(
      'rejects LOG_LEVEL=%s, which drops the error lines (02 §8)',
      (level) => {
        expect(parseInvalid({ ...deployed, LOG_LEVEL: level }).stderr).toContain(
          'LOG_LEVEL (custom: not_allowed_in_staging_and_production)',
        );
      },
    );

    it.each(['error', 'warn', 'info', 'debug', 'trace'])('accepts LOG_LEVEL=%s', (level) => {
      expect(parseEnv({ ...deployed, LOG_LEVEL: level })).toMatchObject({ LOG_LEVEL: level });
    });

    it('accepts a rate limit of 1000 and rejects 1001: a test value such as 100000 would switch throttling off', () => {
      expect(parseEnv({ ...deployed, RATE_LIMIT_PER_MINUTE: '1000' })).toMatchObject({
        RATE_LIMIT_PER_MINUTE: 1000,
      });
      for (const limit of ['1001', '100000']) {
        expect(parseInvalid({ ...deployed, RATE_LIMIT_PER_MINUTE: limit }).stderr).toContain(
          'RATE_LIMIT_PER_MINUTE (custom: at_most_1000_in_staging_and_production)',
        );
      }
    });

    it('names both rules and a malformed key in one run, without a value', () => {
      const { code, stderr } = parseInvalid({
        ...deployed,
        LOG_LEVEL: 'silent',
        RATE_LIMIT_PER_MINUTE: '100000',
        PORT: 'secret-value',
      });
      expect(code).toBe(1);
      expect(stderr).toContain('LOG_LEVEL (custom: not_allowed_in_staging_and_production)');
      expect(stderr).toContain(
        'RATE_LIMIT_PER_MINUTE (custom: at_most_1000_in_staging_and_production)',
      );
      expect(stderr).toContain('PORT (invalid_format)');
      expect(stderr).not.toContain('secret-value');
    });

    it.each(['DEBUG', 'NODE_DEBUG', 'NODE_DEBUG_NATIVE', 'AZURE_LOG_LEVEL'])(
      'rejects %s, whose output reaches stderr outside pino, also next to a malformed key',
      (key) => {
        const { code, stderr } = parseInvalid({ ...deployed, [key]: '*', PORT: 'secret-value' });
        expect(code).toBe(1);
        expect(stderr).toContain(`${key} (custom: not_allowed_in_staging_and_production)`);
        expect(stderr).toContain('PORT (invalid_format)');
        expect(stderr).not.toContain('secret-value');
      },
    );

    it('accepts a blank debug switch, which counts as unset', () => {
      expect(
        parseEnv({
          ...deployed,
          DEBUG: '',
          NODE_DEBUG: ' ',
          NODE_DEBUG_NATIVE: '',
          AZURE_LOG_LEVEL: '',
        }),
      ).toMatchObject({
        APP_ENV: deployed.APP_ENV,
      });
    });

    it('reports a malformed LOG_LEVEL or RATE_LIMIT_PER_MINUTE by its issue code only, without applying the rule', () => {
      const { stderr } = parseInvalid({
        ...deployed,
        LOG_LEVEL: 'secret-value',
        RATE_LIMIT_PER_MINUTE: 'secret-value',
      });
      expect(stderr).toContain('LOG_LEVEL (invalid_value)');
      expect(stderr).toContain('RATE_LIMIT_PER_MINUTE (invalid_format)');
      expect(stderr).not.toContain('custom');
      expect(stderr).not.toContain('secret-value');
    });
  });

  it('accepts the debug switches in local and ci and keeps them out of Env', () => {
    for (const base of [LOCAL, CI]) {
      const switches = {
        DEBUG: 'express:*',
        NODE_DEBUG: 'http',
        NODE_DEBUG_NATIVE: 'http2',
        AZURE_LOG_LEVEL: 'verbose',
      };
      const env = parseEnv({ ...base, ...switches });
      for (const key of Object.keys(switches)) expect(env).not.toHaveProperty(key);
    }
  });

  it('leaves LOG_LEVEL=silent and a rate limit of 100000 to local and ci, as the tests use them', () => {
    for (const base of [LOCAL, CI]) {
      expect(
        parseEnv({ ...base, LOG_LEVEL: 'silent', RATE_LIMIT_PER_MINUTE: '100000' }),
      ).toMatchObject({ LOG_LEVEL: 'silent', RATE_LIMIT_PER_MINUTE: 100000 });
    }
  });

  it('applies neither rule when APP_ENV itself is malformed', () => {
    const { stderr } = parseInvalid({
      APP_ENV: 'secret-value',
      NODE_ENV: 'production',
      LOG_LEVEL: 'silent',
      RATE_LIMIT_PER_MINUTE: '100000',
      PLATFORM_DATABASE_URL: LOCAL_DATABASE_URL,
    });
    expect(stderr).toContain('APP_ENV (invalid_value)');
    expect(stderr).not.toContain('LOG_LEVEL');
    expect(stderr).not.toContain('RATE_LIMIT_PER_MINUTE');
  });
});

describe('parseEnv: the database keys (F04, 02 §7)', () => {
  describe('PLATFORM_DATABASE_URL', () => {
    it.each([undefined, '', ' '])('is required, also when it is %j', (url) => {
      expect(parseInvalid({ ...LOCAL, PLATFORM_DATABASE_URL: url }).stderr).toContain(
        'PLATFORM_DATABASE_URL (invalid_type)',
      );
    });

    it.each([
      'secret-value',
      'mysql://user:example-secret-value@127.0.0.1:3306/db',
      'postgresql://',
      'postgresql:///medibooker_platform',
    ])('rejects %s, which is not a PostgreSQL URL with a host, without showing it', (url) => {
      const { stderr } = parseInvalid({ ...LOCAL, PLATFORM_DATABASE_URL: url });
      expect(stderr).toContain('PLATFORM_DATABASE_URL (custom: not_a_postgres_url)');
      expect(stderr).not.toContain('secret-value');
    });

    it('accepts the postgres: and postgresql: schemes without TLS in local and ci', () => {
      for (const base of [LOCAL, CI]) {
        for (const url of [LOCAL_DATABASE_URL, 'postgres://platform_app:pw@db:5432/platform']) {
          expect(parseEnv({ ...base, PLATFORM_DATABASE_URL: url }).PLATFORM_DATABASE_URL).toBe(url);
        }
      }
    });

    describe.each([
      ['staging', STAGING],
      ['production', PRODUCTION],
    ])('in %s', (_name, deployed) => {
      it.each([
        ['no TLS parameters', LOCAL_DATABASE_URL],
        ['sslmode=require', `${LOCAL_DATABASE_URL}?sslmode=require&sslrootcert=/ca.pem`],
        ['verify-full without sslrootcert', `${LOCAL_DATABASE_URL}?sslmode=verify-full`],
        [
          'verify-full with an empty sslrootcert',
          `${LOCAL_DATABASE_URL}?sslmode=verify-full&sslrootcert=`,
        ],
      ])('rejects a URL with %s, also next to a malformed key', (_case, url) => {
        const { stderr } = parseInvalid({
          ...deployed,
          PLATFORM_DATABASE_URL: url,
          PORT: 'secret-value',
        });
        expect(stderr).toContain(
          'PLATFORM_DATABASE_URL (custom: verify_full_required_outside_local_and_ci)',
        );
        expect(stderr).toContain('PORT (invalid_format)');
        expect(stderr).not.toContain('secret-value');
      });

      it('accepts sslmode=verify-full with sslrootcert', () => {
        expect(parseEnv(deployed).PLATFORM_DATABASE_URL).toBe(DEPLOYED_DATABASE_URL);
      });

      it('reports a malformed URL by its own reason only, without applying the TLS rule', () => {
        const { stderr } = parseInvalid({ ...deployed, PLATFORM_DATABASE_URL: 'secret-value' });
        expect(stderr).toContain('PLATFORM_DATABASE_URL (custom: not_a_postgres_url)');
        expect(stderr).not.toContain('verify_full_required');
        expect(stderr).not.toContain('secret-value');
      });
    });
  });

  describe.each([
    ['PLATFORM_DATABASE_POOL_MAX', '25', 25, '0'],
    ['PRACTICE_POOL_MAX', '12', 12, '0'],
    ['PRACTICE_CLIENTS_MAX', '2', 2, '0'],
    ['PRACTICE_CLIENT_IDLE_MS', '1000', 1000, '999'],
    ['PUBLIC_PRACTICE_CLIENTS_MAX', '1', 1, '0'],
    ['JOB_PRACTICE_CLIENTS_MAX', '1', 1, '0'],
    ['PRACTICE_CLIENT_CREATIONS_PER_SECOND', '1', 1, '0'],
    ['PRACTICE_SECRET_TTL_MS', '0', 0, '86400001'],
    ['DATABASE_TX_MAX_WAIT_MS', '100', 100, '0'],
    ['DATABASE_TX_TIMEOUT_MS', '100', 100, '0'],
    ['DATABASE_LOCK_TIMEOUT_MS', '100', 100, '0'],
    ['ME_FANOUT_MAX_PRACTICES', '5', 5, '0'],
    ['ME_FANOUT_CONCURRENCY', '2', 2, '0'],
    ['ME_FANOUT_TIMEOUT_MS', '100', 100, '0'],
    ['FANOUT_PRACTICE_CLIENTS_MAX', '1', 1, '0'],
  ])('%s', (key, raw, value, outOfRange) => {
    it(`reads ${raw} as ${String(value)}`, () => {
      expect(parseEnv({ ...LOCAL, [key]: raw })).toMatchObject({ [key]: value });
    });

    it.each([outOfRange, '0x1', '1e3', '-1', 'secret-value'])(
      'rejects %j: decimal digits within range only',
      (invalid) => {
        const { stderr } = parseInvalid({ ...LOCAL, [key]: invalid });
        expect(stderr).toContain(`${key} (`);
        expect(stderr).not.toContain('secret-value');
      },
    );
  });

  describe('DATABASE_CLUSTER_ENDPOINTS', () => {
    it('reads a JSON map from cluster id to host:port', () => {
      const env = parseEnv({
        ...CI,
        DATABASE_CLUSTER_ENDPOINTS:
          '{"local":"db:5432","eu-central-1":"127.0.0.1:6543","v6":"[::1]:5432"}',
      });
      expect(env.DATABASE_CLUSTER_ENDPOINTS).toEqual(
        new Map([
          ['local', { host: 'db', port: 5432 }],
          ['eu-central-1', { host: '127.0.0.1', port: 6543 }],
          ['v6', { host: '::1', port: 5432 }],
        ]),
      );
    });

    it.each(['secret-value', '[]', '"db:5432"', 'null', '{"local":'])(
      'rejects %j, which is not a JSON object, without showing it',
      (value) => {
        const { stderr } = parseInvalid({ ...LOCAL, DATABASE_CLUSTER_ENDPOINTS: value });
        expect(stderr).toContain('DATABASE_CLUSTER_ENDPOINTS (custom: not_a_json_object)');
        expect(stderr).not.toContain('secret-value');
      },
    );

    it.each([
      '{"Local":"db:5432"}',
      '{"__proto__":"db:5432"}',
      '{"local":"db"}',
      '{"local":"db:0"}',
      '{"local":"db:65536"}',
      '{"local":"secret-value:5432/x"}',
      '{"local":5432}',
    ])('rejects %s, which maps something else than a cluster id to host:port', (value) => {
      const { stderr } = parseInvalid({ ...LOCAL, DATABASE_CLUSTER_ENDPOINTS: value });
      expect(stderr).toContain('DATABASE_CLUSTER_ENDPOINTS (custom: not_a_cluster_endpoint_map)');
      expect(stderr).not.toContain('secret-value');
    });

    describe.each([
      ['staging', STAGING],
      ['production', PRODUCTION],
    ])('in %s', (_name, deployed) => {
      it('is rejected, also next to a malformed key', () => {
        const { stderr } = parseInvalid({
          ...deployed,
          DATABASE_CLUSTER_ENDPOINTS: '{"local":"db:5432"}',
          PORT: 'secret-value',
        });
        expect(stderr).toContain('DATABASE_CLUSTER_ENDPOINTS (custom: only_in_local_and_ci)');
        expect(stderr).toContain('PORT (invalid_format)');
        expect(stderr).not.toContain('secret-value');
      });

      it('is accepted blank, which counts as unset', () => {
        expect(parseEnv({ ...deployed, DATABASE_CLUSTER_ENDPOINTS: ' ' })).toMatchObject({
          DATABASE_CLUSTER_ENDPOINTS: new Map(),
        });
      });

      it('reports a malformed value by its own reason only', () => {
        const { stderr } = parseInvalid({
          ...deployed,
          DATABASE_CLUSTER_ENDPOINTS: 'secret-value',
        });
        expect(stderr).toContain('DATABASE_CLUSTER_ENDPOINTS (custom: not_a_json_object)');
        expect(stderr).not.toContain('only_in_local_and_ci');
      });
    });
  });

  describe('accounts and their e-mails (A01, A02)', () => {
    it('reads the signing keys as a list, the first of which signs', () => {
      expect(
        parseEnv({ ...LOCAL, AUTH_SIGNING_KEY_REFS: 'dev:new, dev:old' }).AUTH_SIGNING_KEY_REFS,
      ).toEqual(['dev:new', 'dev:old']);
    });

    it('takes the address of links in e-mails as an origin, without a path or a trailing slash', () => {
      expect(parseEnv({ ...LOCAL, PUBLIC_WEB_URL: 'http://localhost:8080' })).toMatchObject({
        PUBLIC_WEB_URL: 'http://localhost:8080',
      });
      for (const value of ['https://web.example.test/', 'https://web.example.test/app', 'nope']) {
        expect(parseInvalid({ ...LOCAL, PUBLIC_WEB_URL: value }).stderr).toContain(
          'PUBLIC_WEB_URL',
        );
      }
    });

    it.each([
      ['staging', STAGING],
      ['production', PRODUCTION],
    ])('in %s needs an https address, and references that are not for development', (_, base) => {
      expect(parseInvalid({ ...base, PUBLIC_WEB_URL: undefined }).stderr).toContain(
        'PUBLIC_WEB_URL (custom: required_in_staging_and_production)',
      );
      // One installation, one practice, whose name its e-mails carry (ADR 0016).
      expect(parseInvalid({ ...base, PRACTICE_SLUG: undefined }).stderr).toContain(
        'PRACTICE_SLUG (custom: required_in_staging_and_production)',
      );
      expect(parseInvalid({ ...base, PRACTICE_SLUG: '../x' }).stderr).toContain('PRACTICE_SLUG');
      expect(parseInvalid({ ...base, PUBLIC_WEB_URL: 'http://web.example.test' }).stderr).toContain(
        'PUBLIC_WEB_URL (custom: https_required_in_staging_and_production)',
      );
      expect(parseInvalid({ ...base, AUTH_SIGNING_KEY_REFS: undefined }).stderr).toContain(
        'AUTH_SIGNING_KEY_REFS (custom: dev_reference_only_in_local_and_ci)',
      );
      expect(
        parseInvalid({ ...base, AUTH_SIGNING_KEY_REFS: 'hosted:new,dev:old' }).stderr,
      ).toContain('AUTH_SIGNING_KEY_REFS (custom: dev_reference_only_in_local_and_ci)');
      expect(parseInvalid({ ...base, AUTH_SECRET_REF: undefined }).stderr).toContain(
        'AUTH_SECRET_REF (custom: dev_reference_only_in_local_and_ci)',
      );
      expect(parseInvalid({ ...base, FIELD_ENCRYPTION_KEY_REFS: undefined }).stderr).toContain(
        'FIELD_ENCRYPTION_KEY_REFS (custom: dev_reference_only_in_local_and_ci)',
      );
      expect(parseInvalid({ ...base, BLIND_INDEX_KEY_REF: undefined }).stderr).toContain(
        'BLIND_INDEX_KEY_REF (custom: dev_reference_only_in_local_and_ci)',
      );
    });

    it.each([
      ['staging', STAGING],
      ['production', PRODUCTION],
    ])('in %s sends e-mails only encrypted and with the certificate checked', (_, base) => {
      for (const url of [
        'smtp://mail.example.test:587',
        'smtp://mail.example.test:587?requireTLS=false',
        'smtps://mail.example.test?tls.rejectUnauthorized=false',
        'smtp://mail.example.test:587?requireTLS=true&logger=true',
      ]) {
        expect(parseInvalid({ ...base, SMTP_URL: url }).stderr).toContain(
          'SMTP_URL (custom: tls_required_in_staging_and_production)',
        );
      }
      for (const url of [
        'smtps://mail.example.test:465',
        'smtp://mail.example.test:587?requireTLS=true',
      ]) {
        expect(parseEnv({ ...base, SMTP_URL: url }).SMTP_URL).toBe(url);
      }
    });

    it('takes only a mail server for e-mails', () => {
      for (const url of ['http://mail.example.test', 'direct://mail.example.test']) {
        expect(parseInvalid({ ...LOCAL, SMTP_URL: url }).stderr).toContain('SMTP_URL');
      }
    });

    it('takes a plain mail server in local and ci, for Mailpit', () => {
      expect(parseEnv({ ...LOCAL, SMTP_URL: 'smtp://mailpit:1025' }).SMTP_URL).toBe(
        'smtp://mailpit:1025',
      );
    });

    it('takes a mail catcher on this machine without a list of recipients', () => {
      for (const url of ['smtp://localhost:1025', 'smtp://127.0.0.1:1025']) {
        expect(parseEnv({ ...LOCAL, SMTP_URL: url }).SMTP_URL).toBe(url);
      }
    });

    it('sends to a real mail server only encrypted and checked, also in local', () => {
      for (const url of [
        'smtp://box:x@mail.example.test:587',
        'smtp://box@mail.example.test:587',
        'smtp://box:x@mail.example.test:587?requireTLS=false',
        'smtps://box:x@mail.example.test:465?tls.rejectUnauthorized=false',
        'smtp://mail.example.test:25',
        'smtp://mail.example.test:25?ignoreTLS=true&logger=true',
        'smtps://mail.example.test:465?service=gmail',
        'smtps://box:1?x@mail.example.test',
        'smtp://box:x@mailpit:1025',
        'smtp://mailpit:1025?logger=true',
      ]) {
        expect(parseInvalid({ ...LOCAL, SMTP_URL: url }).stderr).toContain(
          'SMTP_URL (custom: tls_required_for_a_real_mail_server)',
        );
      }
      for (const url of [
        'smtps://box%40example.test:x@mail.example.test:465',
        'smtp://box:x@mail.example.test:587?requireTLS=true',
      ]) {
        const env = { ...LOCAL, SMTP_URL: url, MAIL_ALLOWED_RECIPIENTS: 'box@example.test' };
        expect(parseEnv(env).SMTP_URL).toBe(url);
      }
    });

    it('refuses a URL without a plain host, which nodemailer would read differently', () => {
      for (const url of [
        'smtp:box:hidden@mail.example.test:587',
        'smtp:box:hidden@mail.example.test:587?tls.rejectUnauthorized=false',
        'smtps://box:hidden@ho%2Fst:465',
      ]) {
        const { stderr } = parseInvalid({ ...LOCAL, SMTP_URL: url });
        expect(stderr).toContain('SMTP_URL');
        expect(stderr).not.toContain('hidden');
      }
    });

    it('requires a list of recipients with a real mail server in local and ci', () => {
      expect(
        parseInvalid({ ...LOCAL, SMTP_URL: 'smtps://mail.example.test:465' }).stderr,
      ).toContain(
        'MAIL_ALLOWED_RECIPIENTS (custom: required_with_a_real_mail_server_in_local_and_ci)',
      );
    });

    it('reads the list of recipients in lower case and shows no value of a wrong one', () => {
      expect(
        parseEnv({ ...LOCAL, MAIL_ALLOWED_RECIPIENTS: 'Box@Example.test, two@example.test' })
          .MAIL_ALLOWED_RECIPIENTS,
      ).toEqual(['box@example.test', 'two@example.test']);
      const { stderr } = parseInvalid({ ...LOCAL, MAIL_ALLOWED_RECIPIENTS: 'no-address' });
      expect(stderr).toContain('MAIL_ALLOWED_RECIPIENTS (custom: not_an_address_list)');
      expect(stderr).not.toContain('no-address');
    });

    it('needs no list in staging, and refuses one in production', () => {
      expect(
        parseEnv({ ...STAGING, SMTP_URL: 'smtps://mail.example.test:465' }).MAIL_ALLOWED_RECIPIENTS,
      ).toBeUndefined();
      expect(
        parseInvalid({ ...PRODUCTION, MAIL_ALLOWED_RECIPIENTS: 'box@example.test' }).stderr,
      ).toContain('MAIL_ALLOWED_RECIPIENTS (custom: not_allowed_in_production)');
    });

    it('turns the timer of the outbox off with 0', () => {
      expect(parseEnv({ ...LOCAL, OUTBOX_POLL_SECONDS: '0' }).OUTBOX_POLL_SECONDS).toBe(0);
    });
  });

  describe('SECRET_STORE and DEV_SECRET_SEED', () => {
    it('accepts the development store with its seed in local and ci', () => {
      for (const base of [LOCAL, CI]) {
        expect(parseEnv({ ...base, SECRET_STORE: 'dev', DEV_SECRET_SEED: 'seed' })).toMatchObject({
          SECRET_STORE: 'dev',
          DEV_SECRET_SEED: 'seed',
        });
      }
    });

    it('leaves the store unset by default, in every environment', () => {
      expect(parseEnv(LOCAL)).not.toHaveProperty('SECRET_STORE');
      expect(parseEnv(PRODUCTION)).not.toHaveProperty('SECRET_STORE');
    });

    it.each([undefined, '', ' '])(
      'requires the seed with the development store, also when it is %j, next to a malformed key',
      (seed) => {
        const { stderr } = parseInvalid({
          ...CI,
          SECRET_STORE: 'dev',
          DEV_SECRET_SEED: seed,
          PORT: 'secret-value',
        });
        expect(stderr).toContain('DEV_SECRET_SEED (custom: required_with_secret_store_dev)');
        expect(stderr).toContain('PORT (invalid_format)');
        expect(stderr).not.toContain('secret-value');
      },
    );

    it.each(['vault', 'secret-value', 'DEV'])(
      'rejects SECRET_STORE=%j: only dev exists until OPS01',
      (store) => {
        const { stderr } = parseInvalid({ ...CI, SECRET_STORE: store, DEV_SECRET_SEED: 'seed' });
        expect(stderr).toContain('SECRET_STORE (invalid_value)');
        expect(stderr).not.toContain('secret-value');
      },
    );

    describe.each([
      ['staging', STAGING],
      ['production', PRODUCTION],
    ])('in %s', (_name, deployed) => {
      it('rejects the development store, also next to a malformed key', () => {
        const { stderr } = parseInvalid({
          ...deployed,
          SECRET_STORE: 'dev',
          DEV_SECRET_SEED: 'seed',
          PORT: 'secret-value',
        });
        expect(stderr).toContain('SECRET_STORE (custom: dev_only_in_local_and_ci)');
        expect(stderr).toContain('PORT (invalid_format)');
        expect(stderr).not.toContain('secret-value');
      });
    });
  });

  describe('MARKETS', () => {
    it('reads comma-separated ISO 3166-1 alpha-2 codes', () => {
      expect(parseEnv({ ...LOCAL, MARKETS: 'SA, DE' }).MARKETS).toEqual(['SA', 'DE']);
    });

    it.each(['sa', 'SAU', 'S1', 'secret-value'])(
      'rejects %j, which is not an upper-case alpha-2 code',
      (value) => {
        const { stderr } = parseInvalid({ ...LOCAL, MARKETS: value });
        expect(stderr).toContain('MARKETS (custom: not_a_market_list)');
        expect(stderr).not.toContain('secret-value');
      },
    );

    it('is optional in local and ci', () => {
      expect(parseEnv(CI).MARKETS).toEqual([]);
    });

    describe.each([
      ['staging', STAGING],
      ['production', PRODUCTION],
    ])('in %s', (_name, deployed) => {
      it.each([undefined, '', ' , '])(
        'is required, also when it is %j, next to a malformed key',
        (value) => {
          const { stderr } = parseInvalid({ ...deployed, MARKETS: value, PORT: 'secret-value' });
          expect(stderr).toContain('MARKETS (custom: required_in_staging_and_production)');
          expect(stderr).toContain('PORT (invalid_format)');
          expect(stderr).not.toContain('secret-value');
        },
      );

      it('reports a malformed value by its own reason only', () => {
        const { stderr } = parseInvalid({ ...deployed, MARKETS: 'secret-value' });
        expect(stderr).toContain('MARKETS (custom: not_a_market_list)');
        expect(stderr).not.toContain('required_in_staging_and_production');
      });
    });
  });
});

describe('parseEnv: file storage (F09, ADR 0015)', () => {
  /** A real account's form, with a key far too short to be one. */
  const REAL_ACCOUNT =
    'DefaultEndpointsProtocol=https;AccountName=medibookerfiles;AccountKey=a2V5;EndpointSuffix=core.windows.net';
  /** compose.dev.yaml's form, with a synthetic key. */
  const COMPOSE_EMULATOR =
    'DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=a2V5;BlobEndpoint=http://azurite:10000/devstoreaccount1;';
  const AZURE = { STORAGE_PROVIDER: 'azure' };

  it('leaves storage unset by default, also where a value is blank, in every environment', () => {
    for (const base of [LOCAL, CI, STAGING, PRODUCTION]) {
      expect(parseEnv(base).STORAGE_PROVIDER).toBeUndefined();
      const blank = parseEnv({
        ...base,
        STORAGE_PROVIDER: '',
        STORAGE_AZURE_CONNECTION_STRING: ' ',
        STORAGE_AZURE_PUBLIC_BLOB_URL: '',
      });
      expect(blank.STORAGE_PROVIDER).toBeUndefined();
      expect(blank.STORAGE_AZURE_CONNECTION_STRING).toBeUndefined();
      expect(blank.STORAGE_AZURE_PUBLIC_BLOB_URL).toBeUndefined();
    }
  });

  it('knows only azure as a provider, and shows no value of another', () => {
    const { stderr } = parseInvalid({ ...LOCAL, STORAGE_PROVIDER: 'secret-value' });
    expect(stderr).toContain('STORAGE_PROVIDER (invalid_value)');
    expect(stderr).not.toContain('secret-value');
  });

  it('requires the connection string with azure', () => {
    expect(parseInvalid({ ...LOCAL, ...AZURE }).stderr).toContain(
      'STORAGE_AZURE_CONNECTION_STRING (custom: required_with_provider_azure)',
    );
  });

  it('refuses the settings of azure without azure', () => {
    const { stderr } = parseInvalid({
      ...LOCAL,
      STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT,
      STORAGE_AZURE_PUBLIC_BLOB_URL: 'https://files.example.test',
    });
    expect(stderr).toContain('STORAGE_AZURE_CONNECTION_STRING (custom: only_with_provider_azure)');
    expect(stderr).toContain('STORAGE_AZURE_PUBLIC_BLOB_URL (custom: only_with_provider_azure)');
  });

  it('says only that the provider is wrong when it is malformed', () => {
    const { stderr } = parseInvalid({
      ...LOCAL,
      STORAGE_PROVIDER: 's3',
      STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT,
    });
    expect(stderr).toContain('STORAGE_PROVIDER (invalid_value)');
    expect(stderr).not.toContain('STORAGE_AZURE_CONNECTION_STRING');
  });

  it('reads a real account into its parts, in every environment', () => {
    for (const base of [LOCAL, CI, STAGING, PRODUCTION]) {
      const env = parseEnv({ ...base, ...AZURE, STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT });
      expect(env.STORAGE_AZURE_CONNECTION_STRING).toEqual({
        accountName: 'medibookerfiles',
        accountKey: 'a2V5',
        blobEndpoint: 'https://medibookerfiles.blob.core.windows.net',
      });
    }
  });

  it('reports what the parser refuses by its reason, without the value', () => {
    for (const [value, reason] of [
      ['no-such-format', 'not_a_connection_string'],
      ['AccountName=a1b;SharedAccessSignature=secret-value', 'shared_access_signature_cannot_sign'],
      ['UseDevelopmentStorage=true', 'development_shortcut_points_at_loopback'],
      ['AccountName=SECRET-VALUE;AccountKey=a2V5', 'account_name_invalid'],
      ['AccountName=a1b;AccountKey=secret-value', 'account_key_invalid'],
      ['AccountName=a1b;AccountKey=a2V5;BlobEndpoint=secret-value', 'blob_endpoint_invalid'],
    ] as const) {
      const { code, stderr } = parseInvalid({
        ...LOCAL,
        ...AZURE,
        STORAGE_AZURE_CONNECTION_STRING: value,
      });
      expect(code).toBe(1);
      expect(stderr).toContain(`STORAGE_AZURE_CONNECTION_STRING (custom: ${reason})`);
      expect(stderr.toLowerCase()).not.toContain('secret-value');
      expect(stderr).not.toContain('required_with_provider_azure');
    }
  });

  it('gives a malformed connection string its own reason next to a malformed provider', () => {
    const { stderr } = parseInvalid({
      ...LOCAL,
      STORAGE_PROVIDER: 's3',
      STORAGE_AZURE_CONNECTION_STRING: 'no-such-format',
      STORAGE_AZURE_PUBLIC_BLOB_URL: 'secret-value',
    });
    expect(stderr).toContain('STORAGE_PROVIDER (invalid_value)');
    expect(stderr).toContain('STORAGE_AZURE_CONNECTION_STRING (custom: not_a_connection_string)');
    expect(stderr).toContain('STORAGE_AZURE_PUBLIC_BLOB_URL (custom: not_a_blob_url)');
    expect(stderr).not.toContain('secret-value');
  });

  describe.each([
    ['local', LOCAL],
    ['ci', CI],
  ])('in %s', (_name, base) => {
    it.each(['azurite:10000', 'localhost:10000', '127.0.0.1:10000'])(
      'takes the emulator over http on %s',
      (host) => {
        const string = `AccountName=devstoreaccount1;AccountKey=a2V5;BlobEndpoint=http://${host}/devstoreaccount1`;
        const env = parseEnv({ ...base, ...AZURE, STORAGE_AZURE_CONNECTION_STRING: string });
        expect(env.STORAGE_AZURE_CONNECTION_STRING?.blobEndpoint).toBe(
          `http://${host}/devstoreaccount1`,
        );
      },
    );

    it('takes compose.dev.yaml with its public URL', () => {
      expect(
        parseEnv({
          ...base,
          ...AZURE,
          STORAGE_AZURE_CONNECTION_STRING: COMPOSE_EMULATOR,
          STORAGE_AZURE_PUBLIC_BLOB_URL: 'http://localhost:10000/devstoreaccount1/',
        }).STORAGE_AZURE_PUBLIC_BLOB_URL,
      ).toBe('http://localhost:10000/devstoreaccount1');
    });

    it('wants https for everything but an emulator, also from a derived endpoint', () => {
      for (const string of [
        'AccountName=medibookerfiles;AccountKey=a2V5;BlobEndpoint=http://files.example.test',
        'DefaultEndpointsProtocol=http;AccountName=medibookerfiles;AccountKey=a2V5',
      ]) {
        expect(
          parseInvalid({ ...base, ...AZURE, STORAGE_AZURE_CONNECTION_STRING: string }).stderr,
        ).toContain('STORAGE_AZURE_CONNECTION_STRING (custom: https_required_outside_an_emulator)');
      }
      expect(
        parseInvalid({
          ...base,
          ...AZURE,
          STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT,
          STORAGE_AZURE_PUBLIC_BLOB_URL: 'http://files.example.test',
        }).stderr,
      ).toContain('STORAGE_AZURE_PUBLIC_BLOB_URL (custom: https_required_outside_an_emulator)');
    });
  });

  describe.each([
    ['staging', STAGING],
    ['production', PRODUCTION],
  ])('in %s', (_name, deployed) => {
    it("refuses the emulator's account, also on a real host over https", () => {
      for (const string of [
        COMPOSE_EMULATOR,
        'AccountName=devstoreaccount1;AccountKey=a2V5;BlobEndpoint=https://files.example.test',
      ]) {
        expect(
          parseInvalid({ ...deployed, ...AZURE, STORAGE_AZURE_CONNECTION_STRING: string }).stderr,
        ).toContain(
          'STORAGE_AZURE_CONNECTION_STRING (custom: emulator_not_allowed_in_staging_and_production)',
        );
      }
    });

    it.each(['azurite', 'localhost', '127.0.0.1'])(
      'refuses the local host %s, also over https',
      (host) => {
        for (const protocol of ['http', 'https']) {
          const string = `AccountName=medibookerfiles;AccountKey=a2V5;BlobEndpoint=${protocol}://${host}:10000`;
          expect(
            parseInvalid({ ...deployed, ...AZURE, STORAGE_AZURE_CONNECTION_STRING: string }).stderr,
          ).toContain(
            'STORAGE_AZURE_CONNECTION_STRING (custom: emulator_not_allowed_in_staging_and_production)',
          );
          expect(
            parseInvalid({
              ...deployed,
              ...AZURE,
              STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT,
              STORAGE_AZURE_PUBLIC_BLOB_URL: `${protocol}://${host}:10000/devstoreaccount1`,
            }).stderr,
          ).toContain(
            'STORAGE_AZURE_PUBLIC_BLOB_URL (custom: emulator_not_allowed_in_staging_and_production)',
          );
        }
      },
    );

    it('wants https everywhere else', () => {
      const { stderr } = parseInvalid({
        ...deployed,
        ...AZURE,
        STORAGE_AZURE_CONNECTION_STRING:
          'DefaultEndpointsProtocol=http;AccountName=medibookerfiles;AccountKey=a2V5',
        STORAGE_AZURE_PUBLIC_BLOB_URL: 'http://files.example.test',
      });
      expect(stderr).toContain(
        'STORAGE_AZURE_CONNECTION_STRING (custom: https_required_outside_an_emulator)',
      );
      expect(stderr).toContain(
        'STORAGE_AZURE_PUBLIC_BLOB_URL (custom: https_required_outside_an_emulator)',
      );
    });

    it('takes a public URL over https', () => {
      expect(
        parseEnv({
          ...deployed,
          ...AZURE,
          STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT,
          STORAGE_AZURE_PUBLIC_BLOB_URL: 'https://files.example.test',
        }).STORAGE_AZURE_PUBLIC_BLOB_URL,
      ).toBe('https://files.example.test');
    });
  });

  it('takes a public URL without a query, a fragment or a login, and shows none of it', () => {
    for (const url of [
      'https://files.example.test/?secret-value',
      'https://files.example.test/#secret-value',
      'https://secret-value:x@files.example.test',
      'ftp://files.example.test/secret-value',
      'secret-value',
    ]) {
      const { stderr } = parseInvalid({
        ...LOCAL,
        ...AZURE,
        STORAGE_AZURE_CONNECTION_STRING: REAL_ACCOUNT,
        STORAGE_AZURE_PUBLIC_BLOB_URL: url,
      });
      expect(stderr).toContain('STORAGE_AZURE_PUBLIC_BLOB_URL (custom: not_a_blob_url)');
      expect(stderr).not.toContain('secret-value');
    }
  });
});
