/**
 * The patients of a demo practice with their visits and what the audit log says about both (the
 * user's wish of 2027-01-01): who (seed-patient-data.ts), when and how (seed-visits.ts), and who did
 * what (seed-visit-log.ts). This file reads which times are free in the practice and writes it all
 * in one transaction, sealed with the practice's own key, as the API does it.
 *
 * The one part of the demo data that reads the clock: visits lie around the day of the fill. It
 * happens once per practice. Later runs leave the patients as they are, and whoever wants today's
 * list full again resets the local databases and fills them anew.
 */
import type { SecretStore } from '@medibooker/db-migrate';
import { PRIVACY_NOTICE_VERSION } from '@medibooker/i18n';
import type { Client } from 'pg';
import type { SecretStore as KeyStore } from '../src/common/database/secret-store.js';
import { fieldKeyOf, keyedHashOf, sealField } from '../src/common/security/field-crypto.js';
import type { PracticeSealing } from '../src/common/tenancy/practice-keys.js';
import { accountNumberContextOf } from '../src/modules/account-profile/account-number.js';
import { insuranceNumberEnd } from '../src/modules/account-profile/domain/profile.rules.js';
import {
  cancelReasonContextOf,
  limitOverrideReasonContextOf,
  noteContextOf,
} from '../src/modules/appointments/appointment-texts.js';
import { hashPassword } from '../src/modules/auth/domain/password.js';
import { sealedInsuranceNumber } from '../src/modules/patients/insurance-number.js';
import { generateSlots, type SlotRule } from '../src/modules/scheduling/domain/slots.rules.js';
import { demoPasswordOf, type SeedAccount } from './seed-accounts.js';
import type { SeedPatient, SeedPatients } from './seed-patient-data.js';
import { rowId } from './seed-practices.js';
import { type KnownPatient, type LogEntry, planLog } from './seed-visit-log.js';
import { type FreeTime, pick, planVisits, type Visit, workingDaysOf } from './seed-visits.js';

const APPOINTMENT = 11;

/** Enough days of the calendar for every working day of the plan, and for bookings before the first. */
const DAYS_BACK = 84;
const DAYS_AHEAD = 35;
/** Every third booking at home comes with a note. */
const NOTES = 3;

/** What seals the patients' fields: the store and the references of the API, which opens them. */
export interface SeedKeys {
  readonly store: KeyStore;
  /** FIELD_ENCRYPTION_KEY_REFS: the first seals. */
  readonly fieldKeyRefs: readonly string[];
  /** BLIND_INDEX_KEY_REF. */
  readonly blindIndexKeyRef: string;
}

export interface FillPatientsOptions {
  readonly platform: Client;
  /** The practice's database, as its owner. */
  readonly owner: Client;
  readonly practiceId: string;
  /** The language of the patients' e-mails. */
  readonly locale: string;
  readonly people: SeedPatients;
  /** The accounts of the practice's team. */
  readonly team: readonly SeedAccount[];
  /** Where the passwords of the demo accounts derive. */
  readonly secretStore: SecretStore;
  readonly keys: SeedKeys;
  readonly now: Temporal.Instant;
}

/** What is open in the practice, as its own working hours say. */
interface PracticeTimes {
  readonly timeZone: string;
  readonly maxUpcoming: number;
  readonly times: readonly FreeTime[];
  readonly minutes: ReadonlyMap<string, number>;
  readonly firstServiceId: string;
}

interface RuleRow {
  readonly id: string;
  readonly provider_id: string;
  readonly weekday: number;
  readonly start_minute: number;
  readonly end_minute: number;
  readonly slot_minutes: number;
  readonly valid_from: string;
  readonly valid_to: string | null;
  readonly service_ids: readonly string[];
}

interface TimeRow {
  readonly provider_id: string;
  readonly starts_at: Date;
  readonly ends_at: Date;
  readonly is_open: boolean;
}

function instantOf(date: Date): Temporal.Instant {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime());
}

/**
 * The seals of a practice, as `PracticeKeys` makes them in the API: its data key from the registry,
 * and the keyed hash that a search compares.
 */
async function sealingOf(
  platform: Client,
  practiceId: string,
  { store, blindIndexKeyRef }: SeedKeys,
): Promise<PracticeSealing> {
  const { rows } = await platform.query<{ refs: readonly string[] }>(
    'SELECT field_key_refs AS refs FROM practices WHERE id = $1',
    [practiceId],
  );
  const key = await fieldKeyOf(store, pick(rows[0]?.refs ?? [], 0));
  const deploymentKey = Buffer.from(await store.get(blindIndexKeyRef), 'base64url');
  return {
    encrypt: (_, plaintext, context) => Promise.resolve(sealField(key, plaintext, context)),
    keyedHash: (id, purpose, value) =>
      Promise.resolve(keyedHashOf(deploymentKey, id, purpose, value)),
  };
}

function ruleOf(row: RuleRow): SlotRule {
  return {
    id: row.id,
    providerId: row.provider_id,
    weekday: row.weekday,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    slotMinutes: row.slot_minutes,
    validFrom: Temporal.PlainDate.from(row.valid_from),
    validTo: row.valid_to === null ? null : Temporal.PlainDate.from(row.valid_to),
  };
}

/**
 * The times that are free in the practice as it is now, also when somebody has changed its hours or
 * booked something since it was filled: what its rules give, without what is taken or cut otherwise.
 * Only services that fit into one time of their rule.
 */
async function practiceTimesOf(owner: Client, now: Temporal.Instant): Promise<PracticeTimes> {
  const settings = await owner.query<{
    readonly time_zone: string;
    readonly weekend_days: readonly number[];
    readonly max_upcoming: number;
  }>(
    `SELECT time_zone, weekend_days, max_future_appointments_per_patient AS max_upcoming
     FROM practice_settings`,
  );
  const { time_zone: timeZone, weekend_days, max_upcoming } = pick(settings.rows, 0);
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const from = today.subtract({ days: DAYS_BACK });
  const to = today.add({ days: DAYS_AHEAD });
  const rules = await owner.query<RuleRow>(
    `SELECT r.id, r.provider_id, r.weekday, r.start_minute, r.end_minute, r.slot_minutes,
       r.valid_from::text, r.valid_to::text, array_agg(s.id ORDER BY s.sort_order, s.id) AS service_ids
     FROM availability_rules r
     JOIN staff_members p ON p.id = r.provider_id AND p.is_provider
     JOIN availability_rule_services rs ON rs.rule_id = r.id
     JOIN services s ON s.id = rs.service_id AND s.active AND s.is_bookable_online
       AND s.duration_minutes + s.buffer_minutes <= r.slot_minutes
     GROUP BY r.id ORDER BY r.id`,
  );
  const absences = await owner.query<Omit<TimeRow, 'is_open'>>(
    'SELECT provider_id, starts_at, ends_at FROM availability_exceptions',
  );
  const closed = await owner.query<{ readonly date: string }>(
    'SELECT date::text FROM special_days WHERE closed',
  );
  const services = await owner.query<{ readonly id: string; readonly minutes: number }>(
    'SELECT id, duration_minutes AS minutes FROM services ORDER BY sort_order, id',
  );
  const existing = await owner.query<TimeRow>(
    `SELECT provider_id, starts_at, ends_at, status = 'OPEN' AS is_open FROM slots
     WHERE ends_at > $1::date - 1 AND starts_at < $2::date + 2`,
    [from.toString(), to.toString()],
  );
  const offered = new Map(rules.rows.map((rule) => [rule.id, rule.service_ids]));
  const isTaken = (time: Omit<FreeTime, 'serviceIds' | 'ruleId'>): boolean =>
    existing.rows.some((slot) => {
      if (slot.provider_id !== time.providerId) return false;
      const start = slot.starts_at.getTime();
      const end = slot.ends_at.getTime();
      const overlaps =
        start < time.endsAt.epochMilliseconds && time.startsAt.epochMilliseconds < end;
      const isSame =
        start === time.startsAt.epochMilliseconds && end === time.endsAt.epochMilliseconds;
      return overlaps && !(isSame && slot.is_open);
    });
  const times = generateSlots({
    rules: rules.rows.map(ruleOf),
    absences: absences.rows.map((absence) => ({
      providerId: absence.provider_id,
      startsAt: instantOf(absence.starts_at),
      endsAt: instantOf(absence.ends_at),
    })),
    closedDays: new Set(closed.rows.map(({ date }) => date)),
    weekendDays: weekend_days,
    timeZone,
    from,
    to,
  })
    .filter((time) => !isTaken(time))
    .map((time) => ({ ...time, serviceIds: offered.get(time.ruleId) ?? [] }))
    .toSorted(
      (a, b) =>
        Temporal.Instant.compare(a.startsAt, b.startsAt) ||
        a.providerId.localeCompare(b.providerId),
    );
  return {
    timeZone,
    maxUpcoming: max_upcoming,
    times,
    minutes: new Map(services.rows.map(({ id, minutes }) => [id, minutes])),
    firstServiceId: pick(services.rows, 0).id,
  };
}

/**
 * Since when the practice knows each patient: shortly before the first booking, which most make
 * right after signing up. Who has nothing booked signed up yesterday.
 */
function knownSince(
  patients: readonly SeedPatient[],
  visits: readonly Visit[],
  now: Temporal.Instant,
): readonly Temporal.Instant[] {
  return patients.map(({ account }, place) => {
    const [first] = visits
      .filter(({ patient }) => patient === place)
      .toSorted((a, b) => Temporal.Instant.compare(a.bookedAt, b.bookedAt));
    if (first === undefined) return now.subtract({ hours: 20 });
    const calledInstead = account !== null && !first.bookedOnline;
    return first.bookedAt.subtract(calledInstead ? { hours: 48 } : { minutes: 4 });
  });
}

/** The accounts of the patients who have one, confirmed and with the details of their sign-up. */
async function fillPatientAccounts(
  { platform, people, locale, secretStore, keys }: FillPatientsOptions,
  since: readonly Temporal.Instant[],
): Promise<void> {
  const fieldKey = await fieldKeyOf(keys.store, pick(keys.fieldKeyRefs, 0));
  // The hashes take the time, so they are made together.
  const accounts = await Promise.all(
    people.patients.flatMap((patient, place) => {
      const { account } = patient;
      if (account === null) return [];
      const at = pick(since, place).subtract({ minutes: 3 }).toString();
      return [
        demoPasswordOf(secretStore, account)
          .then(hashPassword)
          .then((passwordHash) => ({ ...patient, account, passwordHash, at })),
      ];
    }),
  );
  for (const { account, passwordHash, at, insurance, ...person } of accounts) {
    await platform.query(
      `INSERT INTO users (id, email, password_hash, locale, email_verified_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $5, $5) ON CONFLICT DO NOTHING`,
      [account.id, account.email, passwordHash, locale, at],
    );
    await platform.query(
      `INSERT INTO account_consents (user_id, type, text_version, given_at)
       SELECT $1, 'PRIVACY_NOTICE', $2, $3
       WHERE NOT EXISTS (SELECT 1 FROM account_consents WHERE user_id = $1)`,
      [account.id, PRIVACY_NOTICE_VERSION, at],
    );
    await platform.query(
      `INSERT INTO account_profiles (user_id, first_name, last_name, date_of_birth, phone,
         insurance_type, insurance_provider, insurance_number_encrypted, insurance_number_end,
         updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::insurance_type, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
      [
        account.id,
        person.firstName,
        person.lastName,
        person.dateOfBirth,
        person.phone,
        insurance?.type ?? 'SELF_PAY',
        insurance?.provider ?? null,
        insurance === null
          ? null
          : sealField(fieldKey, insurance.number, accountNumberContextOf(account.id)),
        insurance === null ? null : insuranceNumberEnd(insurance.number),
        at,
      ],
    );
  }
}

async function insertPatient(
  owner: Client,
  practiceId: string,
  sealing: PracticeSealing,
  { id, firstName, lastName, dateOfBirth, phone, insurance, account }: SeedPatient,
  since: Temporal.Instant,
  addedById: string,
): Promise<void> {
  const number =
    insurance === null
      ? undefined
      : await sealedInsuranceNumber(sealing, practiceId, id, insurance.number);
  await owner.query(
    `INSERT INTO patients (id, user_id, added_by_id, relationship, first_name, last_name,
       date_of_birth, contact_phone, insurance_type, insurance_provider, insurance_number_encrypted,
       insurance_number_end, insurance_number_index, created_at, updated_at)
     VALUES ($1, $2, $3, 'SELF', $4, $5, $6, $7, $8::insurance_type, $9, $10, $11, $12, $13, $13)`,
    [
      id,
      account?.id ?? null,
      account === null ? addedById : null,
      firstName,
      lastName,
      dateOfBirth,
      phone,
      insurance?.type ?? 'SELF_PAY',
      insurance?.provider ?? null,
      number?.insuranceNumberEncrypted ?? null,
      number?.insuranceNumberEnd ?? null,
      number?.insuranceNumberIndex ?? null,
      since.toString(),
    ],
  );
}

/** The slot of a visit: there already when the API has made the free times, otherwise added. */
async function slotOf(
  owner: Client,
  { providerId, ruleId, startsAt, endsAt }: FreeTime,
): Promise<string> {
  await owner.query(
    `INSERT INTO slots (provider_id, starts_at, ends_at, rule_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    [providerId, startsAt.toString(), endsAt.toString(), ruleId],
  );
  const { rows } = await owner.query<{ readonly id: string }>(
    `SELECT id FROM slots WHERE provider_id = $1 AND starts_at = $2 AND status = 'OPEN' FOR UPDATE`,
    [providerId, startsAt.toString()],
  );
  return pick(rows, 0).id;
}

interface VisitPeople {
  readonly patients: readonly SeedPatient[];
  readonly texts: SeedPatients['texts'];
  readonly reception: string;
}

async function insertVisit(
  owner: Client,
  practiceId: string,
  sealing: PracticeSealing,
  { patients, texts, reception }: VisitPeople,
  visits: readonly Visit[],
  visitIds: readonly string[],
  place: number,
): Promise<void> {
  const visit = pick(visits, place);
  const id = pick(visitIds, place);
  const patient = pick(patients, visit.patient);
  const ownAccount = patient.account?.id ?? reception;
  const seal = (text: string | undefined, context: string): Promise<string | null> =>
    text === undefined ? Promise.resolve(null) : sealing.encrypt(practiceId, text, context);
  const note =
    visit.bookedOnline && place % NOTES === 0 ? pick(texts.notes, place / NOTES) : undefined;
  const reason = visit.cancelled?.online === false ? pick(texts.cancelReasons, place) : undefined;
  const override = visit.pastLimit ? texts.limitOverrideReason : undefined;
  const slotId = await slotOf(owner, visit.time);
  await owner.query(
    `INSERT INTO appointments (id, patient_id, slot_id, ends_at, service_id, status,
       patient_note_encrypted, booked_by_id, booked_at, cancelled_at, cancelled_by_id,
       cancel_reason_encrypted, limit_override_reason_encrypted, checked_in_at, completed_at,
       rescheduled_from_id)
     VALUES ($1, $2, $3, $4, $5, $6::appointment_status, $7, $8, $9, $10, $11, $12, $13, $14, $15,
       $16)`,
    [
      id,
      patient.id,
      slotId,
      visit.endsAt.toString(),
      visit.serviceId,
      visit.status,
      await seal(note, noteContextOf(id)),
      visit.bookedOnline ? ownAccount : reception,
      visit.bookedAt.toString(),
      visit.cancelled?.at.toString() ?? null,
      visit.cancelled === null ? null : visit.cancelled.online ? ownAccount : reception,
      await seal(reason, cancelReasonContextOf(id)),
      await seal(override, limitOverrideReasonContextOf(id)),
      visit.checkedInAt?.toString() ?? null,
      visit.completedAt?.toString() ?? null,
      visit.movedFrom === null ? null : pick(visitIds, visit.movedFrom),
    ],
  );
  if (visit.status === 'CANCELLED') return;
  await owner.query(`UPDATE slots SET status = 'BOOKED', held_by_id = $2 WHERE id = $1`, [
    slotId,
    id,
  ]);
}

async function insertLog(owner: Client, entries: readonly LogEntry[]): Promise<void> {
  await owner.query(
    `INSERT INTO audit_events (at, actor, action, subject_id)
     SELECT * FROM unnest($1::timestamptz[], $2::text[], $3::text[], $4::uuid[])`,
    [
      entries.map(({ at }) => at.toString()),
      entries.map(({ userId }) => `user:${userId}`),
      entries.map(({ action }) => action),
      entries.map(({ subjectId }) => subjectId),
    ],
  );
}

/** Whether the practice has its demo patients: they come all at once, so one stands for all. */
async function hasPatients(owner: Client, patients: readonly SeedPatient[]): Promise<boolean> {
  const { rowCount } = await owner.query(
    'SELECT 1 FROM patients WHERE id = ANY($1::uuid[]) LIMIT 1',
    [patients.map(({ id }) => id)],
  );
  return rowCount !== 0;
}

/** The practice among those of each account, as joining it with the account leaves it. */
async function insertAccess(
  platform: Client,
  practiceId: string,
  patients: readonly SeedPatient[],
  since: readonly Temporal.Instant[],
): Promise<void> {
  for (const [place, { account }] of patients.entries()) {
    if (account === null) continue;
    await platform.query(
      `INSERT INTO practice_access
         (user_id, practice_id, capacity, active, source_version, created_at, updated_at)
       VALUES ($1, $2, 'PATIENT', true, 0, $3, $3)
       ON CONFLICT (user_id, practice_id, capacity) DO NOTHING`,
      [account.id, practiceId, pick(since, place).toString()],
    );
  }
}

/**
 * Adds the patients of a demo practice, and says how many: none when they are there. Patients that
 * somebody added by hand stay and do not stop it. The practice's own rows are committed last, after
 * everything in the platform database, so that a run that broke off is simply repeated.
 */
export async function fillPatients(options: FillPatientsOptions): Promise<number> {
  const { platform, owner, practiceId, people, team, keys, now } = options;
  const { patients, texts } = people;
  if (await hasPatients(owner, patients)) return 0;
  const practice = await practiceTimesOf(owner, now);
  const { timeZone, times, maxUpcoming } = practice;
  const visits = planVisits({
    now,
    timeZone,
    times,
    minutesOf: (serviceId) => practice.minutes.get(serviceId) ?? 0,
    patients: patients.map(({ account, isNew }) => ({ hasAccount: account !== null, isNew })),
    maxUpcoming,
  });
  const visitIds = visits.map((_, place) => rowId(people.practice, APPOINTMENT, place + 1));
  const since = knownSince(patients, visits, now);
  await fillPatientAccounts(options, since);

  const management = pick(
    team.filter(({ role }) => role === 'MANAGEMENT'),
    0,
  ).id;
  const reception = team.find(({ role }) => role === 'TEAM')?.id ?? management;
  const log = planLog({
    now,
    timeZone,
    practiceId,
    days: workingDaysOf({ now, timeZone, times }),
    visits,
    visitIds,
    patients: patients.map(({ id, account }, place): KnownPatient => ({
      id,
      userId: account?.id ?? null,
      since: pick(since, place),
    })),
    serviceId: practice.firstServiceId,
    team: {
      management,
      reception,
      doctorOf: (providerId) =>
        team.find(({ staffMemberId }) => staffMemberId === providerId)?.id ?? management,
    },
  });
  const sealing = await sealingOf(platform, practiceId, keys);
  await owner.query('BEGIN');
  try {
    for (const [place, patient] of patients.entries()) {
      await insertPatient(owner, practiceId, sealing, patient, pick(since, place), reception);
    }
    const visitPeople = { patients, texts, reception };
    for (const place of visits.keys()) {
      await insertVisit(owner, practiceId, sealing, visitPeople, visits, visitIds, place);
    }
    await insertLog(owner, log);
    await insertAccess(platform, practiceId, patients, since);
    await owner.query('COMMIT');
  } catch (error) {
    await owner.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
  return patients.length;
}
