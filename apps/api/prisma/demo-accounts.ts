/**
 * `pnpm db:demo-accounts`, the menu's "Demo-Konten mit Passwörtern anzeigen": the demo accounts
 * that `pnpm db:seed` added, with their passwords, in the terminal of whoever runs the installation.
 * Local and CI only, like the seed, and never part of a pipeline: the passwords derive from
 * DEV_SECRET_SEED (seed-accounts.ts) and are printed here on purpose, so that someone can sign in.
 * Synthetic accounts only (example.test).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDevSecretStore, isLocalOrCi, parseToolEnvironment } from '@medibooker/db-migrate';
import { loadWorkspaceEnv } from '@medibooker/db-migrate/testing';
import { Client } from 'pg';
import { demoPasswordOf, SEED_ACCOUNTS, type SeedAccountRole } from './seed-accounts.js';
import { SEED_PRACTICES } from './seed-practices.js';

const ROLE: Readonly<Record<SeedAccountRole, string>> = {
  MANAGEMENT: 'Praxisverwaltung',
  DOCTOR: 'Arzt/Ärztin',
  TEAM: 'Praxisteam',
};

function line(text = ''): void {
  process.stdout.write(`${text}\n`);
}

async function main(): Promise<number> {
  loadWorkspaceEnv();
  const parsed = parseToolEnvironment(process.env);
  if (!parsed.ok) {
    line(`Umgebung unvollständig: ${parsed.invalidKeys.join(', ')}`);
    return 1;
  }
  const env = parsed.value;
  if (!isLocalOrCi(env.appEnv) || env.secretStore !== 'dev' || env.platformUrl === undefined) {
    line('Demo-Konten gibt es nur in den lokalen Betrieben (APP_ENV local, SECRET_STORE dev).');
    return 1;
  }
  const secretStore = createDevSecretStore({
    appEnv: env.appEnv,
    seed: env.devSecretSeed,
    environment: process.env,
  });
  const platform = new Client({
    connectionString: env.platformUrl,
    application_name: 'medibooker-demo-accounts',
  });
  platform.on('error', () => undefined);
  await platform.connect();
  try {
    const ids = Object.values(SEED_ACCOUNTS).flatMap((accounts) => accounts.map(({ id }) => id));
    const found = await platform.query<{ id: string }>(
      'SELECT id FROM users WHERE id = ANY($1::uuid[])',
      [ids],
    );
    const existing = new Set(found.rows.map(({ id }) => id));
    if (existing.size === 0) {
      line('Noch keine Demo-Daten: zuerst im Menü „Demo-Daten einspielen“.');
      return 0;
    }
    line('Demo-Konten (synthetisch, nur auf diesem Rechner). Jedes Konto richtet beim ersten');
    line('Anmelden die Zwei-Faktor-Anmeldung mit einer Authenticator-App ein.');
    for (const practice of SEED_PRACTICES) {
      const accounts = (SEED_ACCOUNTS[practice.slug] ?? []).filter(({ id }) => existing.has(id));
      if (accounts.length === 0) continue;
      line();
      line(`${practice.slug} (${practice.name.en})`);
      for (const account of accounts) {
        const password = await demoPasswordOf(secretStore, account);
        line(
          `  ${ROLE[account.role].padEnd(18)} ${account.email.padEnd(32)} ${password}  ${account.label}`,
        );
      }
    }
    line();
    line('Die Installation zeigt die Praxis aus PRACTICE_SLUG in .env (ohne Angabe: al-noor).');
    line('Ein im Konto geändertes Passwort bleibt; dann gilt das neue, nicht das hier gezeigte.');
    return 0;
  } finally {
    await platform.end().catch(() => undefined);
  }
}

const isEntry =
  path.relative(path.resolve(process.argv[1] ?? ''), fileURLToPath(import.meta.url)) === '';
if (isEntry) {
  try {
    process.exitCode = await main();
  } catch {
    // Never the error itself: its message could name a host or a role.
    line('Demo-Konten konnten nicht gelesen werden: läuft die Datenbank?');
    process.exitCode = 1;
  }
}
