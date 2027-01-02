/**
 * `pnpm db:demo-accounts`, the menu's "Zugangsdaten aller Demo-Konten anzeigen" and the end of its
 * "Demo-Daten einspielen" (the user's wish of 2027-01-02): who can sign in to the demo practices
 * that `pnpm db:seed` added, where, and with which password, in the terminal of whoever runs the
 * installation.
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
import { patientLabel, SEED_PATIENTS } from './seed-patient-data.js';
import { SEED_PRACTICES } from './seed-practices.js';

const ROLE: Readonly<Record<SeedAccountRole, string>> = {
  MANAGEMENT: 'Praxisverwaltung',
  DOCTOR: 'Arzt/Ärztin',
  TEAM: 'Praxisteam',
};

/** One account as the list shows it. */
export interface DemoAccount {
  readonly id: string;
  readonly role: string;
  readonly email: string;
  readonly label: string;
}

export interface DemoPractice {
  readonly slug: string;
  readonly name: string;
  readonly team: readonly DemoAccount[];
  readonly patients: readonly DemoAccount[];
  /** Patients the team keeps, who cannot sign in. */
  readonly withoutAccount: number;
}

/** The installation the list is for. */
export interface Installation {
  /** `PRACTICE_SLUG`: the practice its pages show (ADR 0016). */
  readonly slug: string;
  /** Where its pages are. */
  readonly webUrl: string;
}

/** The demo practices with their accounts; the one the installation shows comes last, at the prompt. */
export function demoPracticesFor(shownSlug: string): readonly DemoPractice[] {
  const practices = SEED_PRACTICES.map(({ slug, name }): DemoPractice => {
    const patients = SEED_PATIENTS[slug]?.patients ?? [];
    return {
      slug,
      name: name.en,
      team: (SEED_ACCOUNTS[slug] ?? []).map(({ id, role, email, label }) => ({
        id,
        role: ROLE[role],
        email,
        label,
      })),
      patients: patients.flatMap((patient) =>
        patient.account === null
          ? []
          : [{ ...patient.account, role: 'Patient/in', label: patientLabel(patient) }],
      ),
      withoutAccount: patients.filter(({ account }) => account === null).length,
    };
  });
  const isShown = ({ slug }: DemoPractice): boolean => slug === shownSlug;
  return [...practices.filter((practice) => !isShown(practice)), ...practices.filter(isShown)];
}

/** What the list says about one practice; an account without a password here does not exist (yet). */
export function linesOf(
  practice: DemoPractice,
  { slug, webUrl }: Installation,
  passwords: ReadonlyMap<string, string>,
): readonly string[] {
  const linesOfAccounts = (accounts: readonly DemoAccount[]): readonly string[] =>
    accounts.flatMap(({ id, role, email, label }) => {
      const password = passwords.get(id);
      return password === undefined
        ? []
        : [`    ${role.padEnd(18)} ${email.padEnd(32)} ${password}  ${label}`];
    });
  const team = linesOfAccounts(practice.team);
  const patients = linesOfAccounts(practice.patients);
  if (team.length + patients.length === 0) return [];
  return [
    `${practice.name} (${practice.slug})`,
    practice.slug === slug
      ? '  Diese Praxis zeigt die Installation gerade.'
      : `  Gerade nicht zu sehen: erst mit PRACTICE_SLUG=${practice.slug} in .env (prod: .env.prod) und "Starten".`,
    ...(team.length === 0
      ? []
      : [
          `  Praxisteam: ${webUrl}/dashboard (beim ersten Anmelden eine Authenticator-App einrichten)`,
          ...team,
        ]),
    ...(patients.length === 0
      ? []
      : [
          `  Patienten: ${webUrl}/sign-in (Adresse und Passwort genügen)`,
          ...patients,
          `    Dazu ${String(practice.withoutAccount)} ohne Konto, nur in der Patientenliste des Praxisteams.`,
        ]),
  ];
}

/** A setting of the stack; a blank one counts as not set, as for the API. */
function settingOf(value: string | undefined, fallback: string): string {
  return value === undefined || value === '' ? fallback : value;
}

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
  // As the stacks set them; the same values when nothing names any.
  const installation: Installation = {
    slug: settingOf(process.env.PRACTICE_SLUG, 'al-noor'),
    webUrl: settingOf(process.env.PUBLIC_WEB_URL, 'http://localhost:3000').replace(/\/$/, ''),
  };
  const practices = demoPracticesFor(installation.slug);
  const accounts = practices.flatMap(({ team, patients }) => [...team, ...patients]);
  const platform = new Client({
    connectionString: env.platformUrl,
    application_name: 'medibooker-demo-accounts',
  });
  platform.on('error', () => undefined);
  await platform.connect();
  try {
    const found = await platform.query<{ id: string }>(
      'SELECT id FROM users WHERE id = ANY($1::uuid[])',
      [accounts.map(({ id }) => id)],
    );
    const existing = new Set(found.rows.map(({ id }) => id));
    if (existing.size === 0) {
      line('Noch keine Demo-Daten: zuerst im Menü „Demo-Daten einspielen“.');
      return 0;
    }
    const passwords = new Map<string, string>();
    for (const account of accounts) {
      if (existing.has(account.id)) {
        passwords.set(account.id, await demoPasswordOf(secretStore, account));
      }
    }
    line();
    line('Zugangsdaten der Demo-Konten (alle Personen sind erfunden, nur auf diesem Rechner)');
    line('Ein im Konto geändertes Passwort bleibt; dann gilt das neue, nicht das hier gezeigte.');
    for (const practice of practices) {
      const lines = linesOf(practice, installation, passwords);
      if (lines.length === 0) continue;
      line();
      for (const text of lines) line(text);
    }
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
