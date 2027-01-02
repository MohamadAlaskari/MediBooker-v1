/**
 * What the audit log of a demo practice says about its last weeks (W18, M03 part 3c): each visit from
 * its booking to its end, who opened the lists of the day and the records, a few changes by practice
 * management, and something to notice: three records opened late in the evening. Pure, like the plan
 * of the visits it is about. Nothing stands in it that lies ahead.
 */
import { PAST_DAYS, pick, type Visit, type WorkingDay } from './seed-visits.js';

export interface LogEntry {
  readonly at: Temporal.Instant;
  /** The account that did it. */
  readonly userId: string;
  readonly action: string;
  readonly subjectId: string | null;
}

/** A patient as the log knows them: with the moment the practice got to know them. */
export interface KnownPatient {
  readonly id: string;
  /** Null for a patient the team keeps. */
  readonly userId: string | null;
  readonly since: Temporal.Instant;
}

export interface LogWorld {
  readonly now: Temporal.Instant;
  readonly timeZone: string;
  readonly practiceId: string;
  readonly days: readonly WorkingDay[];
  readonly visits: readonly Visit[];
  /** `appointments.id` of each visit, by its place. */
  readonly visitIds: readonly string[];
  readonly patients: readonly KnownPatient[];
  readonly serviceId: string;
  readonly team: {
    readonly management: string;
    readonly reception: string;
    /** The account of a doctor, by the id the free times name. */
    readonly doctorOf: (providerId: string) => string;
  };
}

/** Practice management's changes: so many working days before today, what, and to what. */
const CHANGES: readonly (readonly [
  daysAgo: number,
  action: string,
  subject: 'PRACTICE' | 'SERVICE' | 'DOCTOR',
])[] = [
  [31, 'settings.update', 'PRACTICE'],
  [24, 'practice_page.update', 'PRACTICE'],
  [17, 'service.update', 'SERVICE'],
  [11, 'working_hours.replace', 'DOCTOR'],
  [6, 'opening_hours.replace', 'PRACTICE'],
  [3, 'theme.update', 'PRACTICE'],
];

/** Practice management looks into the log once in so many working days, and saves it as a file. */
const LOG_READ_DAYS = 5;
const LOG_EXPORT_DAYS = 20;
/** A patient asks for their copy (Art. 15). */
const PATIENT_EXPORT_DAYS = 13;
/** So many working days ago a doctor opened records late in the evening: for the figure of W18. */
const LATE_DAYS_AGO = 2;
const LATE_MINUTES = [1367, 1369, 1373];
const NO_SHOW_MINUTES = 20;
const SEARCHED_PATIENTS = 3;

function after(instant: Temporal.Instant, minutes: number): Temporal.Instant {
  return instant.add({ minutes });
}

/** From the booking to the end of the visit. */
function visitEntries(world: LogWorld, place: number): readonly LogEntry[] {
  const { team, patients, visits, visitIds } = world;
  const visit = pick(visits, place);
  const id = pick(visitIds, place);
  const patient = pick(patients, visit.patient);
  const doctor = team.doctorOf(visit.time.providerId);
  const ownAccount = patient.userId ?? team.reception;
  const { startsAt } = visit.time;
  const entry = (at: Temporal.Instant, userId: string, action: string): LogEntry => ({
    at,
    userId,
    action,
    subjectId: id,
  });
  const booked = visit.bookedOnline
    ? entry(
        visit.bookedAt,
        ownAccount,
        visit.movedFrom === null ? 'appointment.book' : 'appointment.reschedule',
      )
    : entry(
        visit.bookedAt,
        team.reception,
        visit.pastLimit
          ? 'appointment.book_by_practice_over_limit'
          : 'appointment.book_by_practice',
      );
  const entries = [booked];
  if (visit.cancelled !== null) {
    const { at, online } = visit.cancelled;
    entries.push(
      online
        ? entry(at, ownAccount, 'appointment.cancel')
        : entry(at, team.reception, 'appointment.cancel_by_practice'),
    );
  }
  if (visit.checkedInAt !== null) {
    entries.push(
      entry(visit.checkedInAt, team.reception, 'appointment.check_in'),
      entry(after(startsAt, 1), doctor, 'appointment.read'),
      { at: after(startsAt, 1), userId: doctor, action: 'patient.read', subjectId: patient.id },
    );
  }
  if (visit.completedAt !== null)
    entries.push(entry(visit.completedAt, doctor, 'appointment.complete'));
  if (visit.status === 'NO_SHOW') {
    entries.push(entry(after(startsAt, NO_SHOW_MINUTES), team.reception, 'appointment.no_show'));
  }
  return entries;
}

/** Who opened the lists of a day: a row for every name in them (BR-18). */
function listEntries(world: LogWorld, { distance, times }: WorkingDay): readonly LogEntry[] {
  const { team, patients, visits, visitIds } = world;
  const own = new Set(times);
  const shown = visits.flatMap((visit, place) =>
    own.has(visit.time) ? [{ id: pick(visitIds, place), providerId: visit.time.providerId }] : [],
  );
  const opening = pick(times, 0).startsAt;
  const midday = pick(times, Math.floor(times.length / 2)).startsAt;
  const list = (at: Temporal.Instant, userId: string, ids: readonly string[]): LogEntry[] =>
    ids.map((subjectId) => ({ at, userId, action: 'appointment.list', subjectId }));
  const ids = shown.map(({ id }) => id);
  return [
    ...list(after(opening, -10), team.reception, ids),
    ...list(after(midday, 2), team.reception, ids),
    ...shown.flatMap(({ id, providerId }) =>
      list(after(opening, -4), team.doctorOf(providerId), [id]),
    ),
    ...Array.from({ length: SEARCHED_PATIENTS }, (_, index) => ({
      at: after(opening, 95),
      userId: team.reception,
      action: 'patient.list',
      subjectId: pick(patients, Math.abs(distance) * SEARCHED_PATIENTS + index).id,
    })),
  ];
}

/** Practice management on a day: changes, the log itself, a patient's copy. */
function managementEntries(world: LogWorld, day: WorkingDay): readonly LogEntry[] {
  const { team, practiceId, serviceId, patients, visits, visitIds } = world;
  const daysAgo = -day.distance;
  const at = after(pick(day.times, 2).startsAt, 21);
  const entry = (action: string, subjectId: string | null): LogEntry => ({
    at,
    userId: team.management,
    action,
    subjectId,
  });
  const subjects = {
    PRACTICE: practiceId,
    SERVICE: serviceId,
    DOCTOR: pick(day.times, 0).providerId,
  };
  const entries = CHANGES.filter(([ago]) => ago === daysAgo).map(([, action, subject]) =>
    entry(action, subjects[subject]),
  );
  if (daysAgo % LOG_READ_DAYS === 1) entries.push(entry('audit.read', null));
  if (daysAgo % LOG_EXPORT_DAYS === 1) entries.push(entry('audit.export', null));
  if (daysAgo % PATIENT_EXPORT_DAYS === 1) {
    const place = daysAgo % patients.length;
    entries.push(
      entry('patient.export', pick(patients, place).id),
      ...visits.flatMap((visit, index) =>
        visit.patient === place && Temporal.Instant.compare(visit.bookedAt, at) < 0
          ? [entry('appointment.export', pick(visitIds, index))]
          : [],
      ),
    );
  }
  return entries;
}

/** Three records, one after the other, long after the practice closed. */
function lateEntries(
  { timeZone, team, patients }: LogWorld,
  { date, times }: WorkingDay,
): readonly LogEntry[] {
  const doctor = team.doctorOf(pick(times, 0).providerId);
  return LATE_MINUTES.map((minute, index) => ({
    at: date
      .toZonedDateTime({
        timeZone,
        plainTime: new Temporal.PlainTime(Math.floor(minute / 60), minute % 60),
      })
      .toInstant(),
    userId: doctor,
    action: 'patient.read',
    subjectId: pick(patients, index).id,
  }));
}

/** The whole log up to now, the oldest first. */
export function planLog(world: LogWorld): readonly LogEntry[] {
  const { now, days, visits, patients, team } = world;
  const entries = [
    ...patients.map(({ id, userId, since }) => ({
      at: since,
      userId: userId ?? team.reception,
      action: userId === null ? 'patient.add_by_practice' : 'patient.join',
      subjectId: id,
    })),
    ...visits.flatMap((_, place) => visitEntries(world, place)),
    ...days
      .filter(({ distance }) => distance >= -PAST_DAYS && distance <= 0)
      .flatMap((day) => [
        ...listEntries(world, day),
        ...(day.distance < 0 ? managementEntries(world, day) : []),
        ...(day.distance === -LATE_DAYS_AGO ? lateEntries(world, day) : []),
      ]),
  ];
  return entries
    .filter(({ at }) => Temporal.Instant.compare(at, now) <= 0)
    .toSorted((a, b) => Temporal.Instant.compare(a.at, b.at));
}
