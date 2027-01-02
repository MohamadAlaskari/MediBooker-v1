/**
 * `pnpm db:seed` (02 §9, 07 §2): provisions the two seed practices with the real provisioning
 * code, as medibooker_provisioner and never as the superuser, fills their databases, adds their
 * demo accounts (management, doctors, practice team; seed-accounts.ts), registers and publishes
 * them, adds 20 patients with their visits (seed-patients.ts) and the pictures where there is a file
 * storage to keep them in (seed-pictures.ts), and keeps a migrated practice_template for the test
 * copies. Only on request: an installation starts empty, and the menu's "Demo-Daten einspielen" runs
 * it (2026-12-01). Synthetic, with fixed ids: a second run changes no row count. Everything but the
 * visits is the same on every day; those lie around the day of the first run. Local and CI only; run
 * by tsx after `pnpm db:migrate`.
 * Prints JSON lines only, never a host, user, connection string or password.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDevSecretStore,
  DEFAULT_CONNECTION_LIMITS,
  DEFAULT_MIGRATION_TIMEOUT_MS,
  DEFAULT_PRISMA_ROOT,
  isLocalOrCi,
  jsonLineSink,
  newestMigration,
  parseToolEnvironment,
  toErrorCode,
  ToolError,
  type AppEnv,
  type ClusterEndpoints,
  type ConnectionLimits,
  type ErrorCode,
  type OutputSink,
  type SecretStore,
} from '@medibooker/db-migrate';
import {
  ensurePracticeTemplate,
  loadWorkspaceEnv,
  openPractice,
  provisionPractice,
} from '@medibooker/db-migrate/testing';
import { Client } from 'pg';
import { secretStoreFor } from '../src/common/database/secret-store.js';
import type { Clock } from '../src/common/time/clock.js';
import { SystemClock } from '../src/common/time/system-clock.js';
import { type Env, parseEnv } from '../src/config/env.schema.js';
import { objectStorageFor } from '../src/modules/storage/object-storage.factory.js';
import { type ObjectStorage, ObjectStorageError } from '../src/modules/storage/object-storage.js';
import { fillAccounts, hasAccounts, SEED_ACCOUNTS } from './seed-accounts.js';
import { SEED_PATIENTS } from './seed-patient-data.js';
import { fillPatients, type SeedKeys } from './seed-patients.js';
import { fillPictures, SEED_PICTURES } from './seed-pictures.js';
import { fillPractice, SEED_PRACTICES } from './seed-practices.js';

export { SEED_PRACTICES } from './seed-practices.js';

/** A fixed publication time, as for every row that says nothing about a visit. */
const SEED_PUBLISHED_AT = '2026-11-01T00:00:00.000Z';

export interface SeedOptions {
  readonly appEnv: AppEnv;
  /** PLATFORM_MIGRATION_URL: the registry and the slugs, as platform_owner. */
  readonly platformUrl: string;
  /** PROVISIONER_DATABASE_URL: registers the cluster `local` when none exists. */
  readonly provisionerUrl: string;
  /** DATABASE_ADMIN_URL: the cluster superuser, only for practice_template. */
  readonly adminUrl: string;
  readonly secretStore: SecretStore;
  readonly keys: SeedKeys;
  /** The patients' visits lie around its now. */
  readonly clock?: Clock;
  /** Where the pictures go; without one, or with one that keeps nothing, the practices have none. */
  readonly storage?: ObjectStorage;
  readonly prismaRoot?: string;
  readonly clusterEndpoints?: ClusterEndpoints;
  readonly connectionLimits?: ConnectionLimits;
  readonly migrationTimeoutMs?: number;
  /** Where provisioning writes its JSON lines; by default nowhere. */
  readonly output?: OutputSink;
}

export interface SeedResult {
  /** Practices this run provisioned; 0 when both were already current. */
  readonly provisioned: number;
  /** Patients this run added; 0 when both practices had theirs. */
  readonly patients: number;
  /** Pictures this run added; null without a file storage. */
  readonly pictures: number | null;
  readonly templateRefreshed: boolean;
}

async function withPlatform<T>(
  platformUrl: string,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: platformUrl, application_name: 'medibooker-seed' });
  // An error on the idle connection surfaces through the next query, never as a crash.
  client.on('error', () => undefined);
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Whether the practice is ACTIVE at the newest migration, has a data key and is published. */
async function isCurrent(
  platformUrl: string,
  practiceId: string,
  newest: string,
): Promise<boolean> {
  return withPlatform(platformUrl, async (client) => {
    const result = await client.query<{ current: boolean }>(
      `SELECT status = 'ACTIVE' AND schema_version = $2 AND published_at IS NOT NULL
         AND cardinality(field_key_refs) > 0 AS current
       FROM practices WHERE id = $1`,
      [practiceId, newest],
    );
    return result.rows[0]?.current === true;
  });
}

async function registerSlug(platformUrl: string, practiceId: string, slug: string): Promise<void> {
  await withPlatform(platformUrl, (client) =>
    client.query(
      'INSERT INTO practice_slugs (slug, practice_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [slug, practiceId],
    ),
  );
}

/** Publishes a practice under its name: the last step, so a run that stopped before is repeated. */
async function publishPractice(
  platformUrl: string,
  practiceId: string,
  name: Readonly<Record<string, string>>,
): Promise<void> {
  await withPlatform(platformUrl, (client) =>
    client.query('UPDATE practices SET name = $2, published_at = $3 WHERE id = $1', [
      practiceId,
      name,
      SEED_PUBLISHED_AT,
    ]),
  );
}

/**
 * Seeds one cluster with explicit connections, so the integration harness can run it against
 * its own cluster. A practice that is ACTIVE at the newest migration, published and with its demo
 * accounts is left alone, so a second run writes nothing, not even audit rows; any other practice
 * is provisioned and filled again, which migrates it and adds what is missing. Patients and pictures
 * come after that and on their own, so a practice of before there were any gets them too; one whose
 * files cannot be stored is complete without them.
 */
export async function seed(options: SeedOptions): Promise<SeedResult> {
  if (!isLocalOrCi(options.appEnv)) throw new ToolError('LOCAL_ONLY');
  const prismaRoot = options.prismaRoot ?? DEFAULT_PRISMA_ROOT;
  const migrationTimeoutMs = options.migrationTimeoutMs ?? DEFAULT_MIGRATION_TIMEOUT_MS;
  const newest = newestMigration(prismaRoot, 'practice');
  const storage = options.storage?.configured === true ? options.storage : undefined;
  const now = (options.clock ?? new SystemClock()).now();
  let provisioned = 0;
  let patients = 0;
  let pictures = 0;
  for (const practice of SEED_PRACTICES) {
    const accounts = SEED_ACCOUNTS[practice.slug] ?? [];
    const current =
      (await isCurrent(options.platformUrl, practice.id, newest)) &&
      (await withPlatform(options.platformUrl, (platform) =>
        hasAccounts(platform, practice.id, accounts),
      ));
    const place = {
      practiceId: practice.id,
      appEnv: options.appEnv,
      platformUrl: options.platformUrl,
      secretStore: options.secretStore,
      clusterEndpoints: options.clusterEndpoints ?? new Map(),
    };
    const { connectAsOwner } = current
      ? await openPractice(place)
      : await provisionPractice({
          ...place,
          market: practice.market,
          timeZone: practice.timeZone,
          defaultLocale: practice.defaultLocale,
          supportedLocales: practice.supportedLocales,
          provisionerUrl: options.provisionerUrl,
          prismaRoot,
          connectionLimits: options.connectionLimits ?? DEFAULT_CONNECTION_LIMITS,
          migrationTimeoutMs,
          ...(options.output === undefined ? {} : { output: options.output }),
        });
    const owner = await connectAsOwner();
    try {
      if (!current) {
        await fillPractice(owner, practice.data);
        await withPlatform(options.platformUrl, (platform) =>
          fillAccounts(platform, owner, practice.id, accounts, options.secretStore),
        );
        await registerSlug(options.platformUrl, practice.id, practice.slug);
        await publishPractice(options.platformUrl, practice.id, practice.name);
        provisioned += 1;
      }
      const people = SEED_PATIENTS[practice.slug];
      if (people !== undefined) {
        patients += await withPlatform(options.platformUrl, (platform) =>
          fillPatients({
            platform,
            owner,
            practiceId: practice.id,
            locale: practice.defaultLocale,
            people,
            team: accounts,
            secretStore: options.secretStore,
            keys: options.keys,
            now,
          }),
        );
      }
      if (storage !== undefined) {
        const examples = SEED_PICTURES[practice.slug] ?? [];
        pictures += await fillPictures(owner, practice.id, examples, storage);
      }
    } finally {
      await owner.end().catch(() => undefined);
    }
  }
  const template = await ensurePracticeTemplate({
    appEnv: options.appEnv,
    adminUrl: options.adminUrl,
    prismaRoot,
    migrationTimeoutMs,
  });
  return {
    provisioned,
    patients,
    pictures: storage === undefined ? null : pictures,
    templateRefreshed: template.refreshed,
  };
}

/** Which keys seal a field, and where they are. */
const KEY_SETTINGS: readonly string[] = [
  'SECRET_STORE',
  'DEV_SECRET_SEED',
  'FIELD_ENCRYPTION_KEY_REFS',
  'BLIND_INDEX_KEY_REF',
];

/**
 * The file storage and the keys as the API reads them from the same environment. Nothing else of the
 * environment is checked, so a mistake elsewhere does not stop the demo data; one in these ends the
 * run as it ends the start of the API, with the names of the variables alone.
 */
function apiEnvironmentOf(appEnv: AppEnv, platformUrl: string): Env {
  const settings = Object.entries(process.env).filter(
    ([name]) => name.startsWith('STORAGE_') || KEY_SETTINGS.includes(name),
  );
  return parseEnv({
    ...Object.fromEntries(settings),
    APP_ENV: appEnv,
    PLATFORM_DATABASE_URL: platformUrl,
  });
}

/** Why a run failed: only the code, never the error itself, whose message could name a host or a role. */
function codeOf(error: unknown): ErrorCode {
  return error instanceof ObjectStorageError ? 'STORAGE_FAILED' : toErrorCode(error);
}

/** `tsx prisma/seed.ts`: the root .env and the environment, then one summary line. */
async function main(): Promise<number> {
  const output = jsonLineSink((text) => {
    process.stdout.write(text);
  });
  const start = performance.now();
  const summary = (
    errorCode: ErrorCode | null,
    practices: number,
    more: Partial<Pick<SeedResult, 'patients' | 'pictures'>> & {
      readonly invalidKeys?: readonly string[];
    } = {},
  ): number => {
    output.write({
      command: 'seed',
      practices,
      failed: errorCode === null ? 0 : 1,
      durationMs: Math.round(performance.now() - start),
      errorCode,
      ...more,
    });
    return errorCode === null ? 0 : 1;
  };
  try {
    loadWorkspaceEnv();
    const parsed = parseToolEnvironment(process.env);
    if (!parsed.ok) return summary('ENVIRONMENT_INVALID', 0, { invalidKeys: parsed.invalidKeys });
    const env = parsed.value;
    if (!isLocalOrCi(env.appEnv)) return summary('LOCAL_ONLY', 0);
    const { platformUrl, provisionerUrl, adminUrl } = env;
    if (
      platformUrl === undefined ||
      provisionerUrl === undefined ||
      adminUrl === undefined ||
      env.secretStore !== 'dev'
    ) {
      const missing = [
        platformUrl === undefined ? 'PLATFORM_MIGRATION_URL' : '',
        provisionerUrl === undefined ? 'PROVISIONER_DATABASE_URL' : '',
        adminUrl === undefined ? 'DATABASE_ADMIN_URL' : '',
        env.secretStore === 'dev' ? '' : 'SECRET_STORE',
      ].filter((key) => key !== '');
      return summary('ENVIRONMENT_INVALID', 0, { invalidKeys: missing });
    }
    const api = apiEnvironmentOf(env.appEnv, platformUrl);
    const result = await seed({
      appEnv: env.appEnv,
      platformUrl,
      provisionerUrl,
      adminUrl,
      secretStore: createDevSecretStore({
        appEnv: env.appEnv,
        seed: env.devSecretSeed,
        environment: process.env,
      }),
      keys: {
        store: secretStoreFor(api),
        fieldKeyRefs: api.FIELD_ENCRYPTION_KEY_REFS,
        blindIndexKeyRef: api.BLIND_INDEX_KEY_REF,
      },
      storage: objectStorageFor(api, new SystemClock()),
      prismaRoot: env.prismaRoot,
      clusterEndpoints: env.clusterEndpoints,
      connectionLimits: env.connectionLimits,
      migrationTimeoutMs: env.migrationTimeoutMs,
      output,
    });
    const { patients, pictures } = result;
    return summary(null, result.provisioned, { patients, pictures });
  } catch (error) {
    return summary(codeOf(error), 0);
  }
}

// tsx leaves import.meta.main unset, so the entry is recognised by its path; the integration
// harness imports seed() without running it.
const isEntry =
  path.relative(path.resolve(process.argv[1] ?? ''), fileURLToPath(import.meta.url)) === '';
if (isEntry) process.exitCode = await main();
