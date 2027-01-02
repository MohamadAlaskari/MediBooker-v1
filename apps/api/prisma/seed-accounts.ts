/**
 * The synthetic accounts of the demo practices' teams (the user's wish of 2026-12-01: an
 * installation starts empty, and the menu's "Demo-Daten einspielen" adds a practice with its
 * management and its doctors; its patients are in `seed-patients.ts`). Each account is confirmed,
 * has its place in the practice's team and sets up its authenticator app at its first sign-in, as
 * every member of a team does (A04).
 *
 * Passwords are no constants: each derives from DEV_SECRET_SEED (`dev:` secrets of the development
 * secret store, local and CI only), so none is in git, the seed prints none, and the same
 * installation always derives the same. Only the menu shows them, in the terminal of whoever runs
 * the installation (`demo-accounts.ts`).
 */
import type { SecretStore } from '@medibooker/db-migrate';
import { PRIVACY_NOTICE_VERSION } from '@medibooker/i18n';
import type { Client } from 'pg';
import { hashPassword } from '../src/modules/auth/domain/password.js';
import { seedStaffId } from './seed-practices.js';

/** A fixed time: the seed never reads the clock, so its rows are the same on every run. */
const SEED_ACCOUNTS_AT = '2026-11-01T00:00:00.000Z';
/** Long enough for any rule of a password (A01), short enough to type. */
const PASSWORD_LENGTH = 24;

export type SeedAccountRole = 'MANAGEMENT' | 'DOCTOR' | 'TEAM';

export interface SeedAccount {
  /** `users.id`, fixed. */
  readonly id: string;
  /** `memberships.id` in the practice, fixed. */
  readonly membershipId: string;
  readonly email: string;
  /** The language of its e-mails. */
  readonly locale: string;
  readonly role: SeedAccountRole;
  /** The doctor this account is (M04), for a doctor's account. */
  readonly staffMemberId?: string;
  /** How the menu names the person, never a real name. */
  readonly label: string;
}

/** The fixed ids of the accounts of seed practice `practice` (1 or 2). */
function accountIds(practice: number, number: number): { id: string; membershipId: string } {
  const suffix = String(number).padStart(12, '0');
  return {
    id: `00000000-0000-4000-8a0${String(practice)}-${suffix}`,
    membershipId: `00000000-0000-4000-8b0${String(practice)}-${suffix}`,
  };
}

/** The accounts of each seed practice, by its slug. */
export const SEED_ACCOUNTS: Readonly<Record<string, readonly SeedAccount[]>> = {
  'al-noor': [
    {
      ...accountIds(1, 1),
      email: 'admin@al-noor.example.test',
      locale: 'ar',
      role: 'MANAGEMENT',
      label: 'Team, Leistungen, Zeiten, Export',
    },
    {
      ...accountIds(1, 2),
      email: 'sara@al-noor.example.test',
      locale: 'ar',
      role: 'DOCTOR',
      staffMemberId: seedStaffId(1, 1),
      label: 'Ärztin, öffentliches Profil',
    },
    {
      ...accountIds(1, 3),
      email: 'omar@al-noor.example.test',
      locale: 'ar',
      role: 'DOCTOR',
      staffMemberId: seedStaffId(1, 2),
      label: 'Arzt, Einwilligung widerrufen',
    },
    {
      ...accountIds(1, 4),
      email: 'lina@al-noor.example.test',
      locale: 'ar',
      role: 'TEAM',
      label: 'Empfang, plant alle Ärzte',
    },
  ],
  lindenhof: [
    {
      ...accountIds(2, 1),
      email: 'admin@lindenhof.example.test',
      locale: 'de',
      role: 'MANAGEMENT',
      label: 'Team, Leistungen, Zeiten, Export',
    },
    {
      ...accountIds(2, 2),
      email: 'anna@lindenhof.example.test',
      locale: 'de',
      role: 'DOCTOR',
      staffMemberId: seedStaffId(2, 1),
      label: 'Ärztin, öffentliches Profil',
    },
    {
      ...accountIds(2, 3),
      email: 'jonas@lindenhof.example.test',
      locale: 'de',
      role: 'DOCTOR',
      staffMemberId: seedStaffId(2, 2),
      label: 'Arzt, Profil verborgen',
    },
  ],
};

/** The password of a demo account: derived, so never stored anywhere but as its hash. */
export async function demoPasswordOf(
  secretStore: SecretStore,
  account: Pick<SeedAccount, 'id'>,
): Promise<string> {
  const name = `demo_account_${account.id.replaceAll('-', '')}`;
  return (await secretStore.get(`dev:${name}`)).slice(0, PASSWORD_LENGTH);
}

/** Whether every account of the practice exists with its place in the index. */
export async function hasAccounts(
  platform: Client,
  practiceId: string,
  accounts: readonly SeedAccount[],
): Promise<boolean> {
  const result = await platform.query<{ found: string }>(
    `SELECT count(*) AS found FROM practice_access
     WHERE practice_id = $1 AND capacity = 'STAFF' AND active AND user_id = ANY($2::uuid[])`,
    [practiceId, accounts.map(({ id }) => id)],
  );
  return Number(result.rows[0]?.found ?? 0) === accounts.length;
}

/**
 * The accounts of one practice, idempotent: what exists stays as it is (a password changed in the
 * app is kept), what is missing is added. The account and its index row in the platform, its place
 * in the team in the practice; a doctor another account is already stays with that account.
 */
export async function fillAccounts(
  platform: Client,
  owner: Client,
  practiceId: string,
  accounts: readonly SeedAccount[],
  secretStore: SecretStore,
): Promise<void> {
  for (const account of accounts) {
    const existing = await platform.query('SELECT 1 FROM users WHERE id = $1', [account.id]);
    if (existing.rowCount === 0) {
      const passwordHash = await hashPassword(await demoPasswordOf(secretStore, account));
      await platform.query(
        `INSERT INTO users (id, email, password_hash, locale, email_verified_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5, $5) ON CONFLICT DO NOTHING`,
        [account.id, account.email, passwordHash, account.locale, SEED_ACCOUNTS_AT],
      );
      await platform.query(
        `INSERT INTO account_consents (user_id, type, text_version, given_at)
         SELECT $1, 'PRIVACY_NOTICE', $2, $3
         WHERE NOT EXISTS (SELECT 1 FROM account_consents WHERE user_id = $1)`,
        [account.id, PRIVACY_NOTICE_VERSION, SEED_ACCOUNTS_AT],
      );
    }
    await owner.query(
      `INSERT INTO memberships
         (id, user_id, staff_member_id, role, manages_practice, status, created_at, updated_at)
       SELECT $1, $2, $3, $4::staff_role, $5, 'ACTIVE', $6, $6
       WHERE $3::uuid IS NULL
          OR NOT EXISTS (SELECT 1 FROM memberships WHERE staff_member_id = $3::uuid)
       ON CONFLICT DO NOTHING`,
      [
        account.membershipId,
        account.id,
        account.staffMemberId ?? null,
        account.role === 'DOCTOR' ? 'DOCTOR' : 'STAFF',
        account.role === 'MANAGEMENT',
        SEED_ACCOUNTS_AT,
      ],
    );
    await platform.query(
      `INSERT INTO practice_access
         (user_id, practice_id, capacity, active, source_version, created_at, updated_at)
       VALUES ($1, $2, 'STAFF', true, 0, $3, $3)
       ON CONFLICT (user_id, practice_id, capacity) DO NOTHING`,
      [account.id, practiceId, SEED_ACCOUNTS_AT],
    );
  }
}
