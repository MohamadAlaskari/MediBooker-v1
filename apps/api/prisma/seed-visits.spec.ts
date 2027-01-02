import { describe, expect, it } from 'vitest';
import {
  categoryOf,
  EXPORT_ACTIONS,
  LIST_ACTIONS,
  RECORD_OPENED_ACTION,
  RECORDS_OPENED_ACTIONS,
} from '../src/modules/audit-log/domain/audit-log.rules.js';
import { generateSlots } from '../src/modules/scheduling/domain/slots.rules.js';
import { SEED_PATIENTS } from './seed-patient-data.js';
import { SEED_PRACTICES } from './seed-practices.js';
import { type LogEntry, planLog } from './seed-visit-log.js';
import {
  type FreeTime,
  planVisits,
  type Visit,
  type VisitWorld,
  workingDaysOf,
} from './seed-visits.js';

const compare = (a: Temporal.Instant, b: Temporal.Instant): number =>
  Temporal.Instant.compare(a, b);
const MAX_UPCOMING = 2;
const DAY_MS = 86_400_000;

type Slug = (typeof SEED_PRACTICES)[number]['slug'];

function practiceOf(slug: Slug): (typeof SEED_PRACTICES)[number] {
  const practice = SEED_PRACTICES.find((candidate) => candidate.slug === slug);
  if (practice === undefined) throw new Error('no such seed practice');
  return practice;
}

/** What the seed reads from a practice it has just filled, at a moment. */
function worldAt(slug: Slug, at: string): VisitWorld {
  const now = Temporal.Instant.from(at);
  const { data, timeZone } = practiceOf(slug);
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const offered = new Map(data.availabilityRules.map(({ id, serviceIds }) => [id, serviceIds]));
  const minutes = new Map(data.services.map(({ id, durationMinutes }) => [id, durationMinutes]));
  const times: FreeTime[] = generateSlots({
    rules: data.availabilityRules.map((rule) => ({
      ...rule,
      validFrom: Temporal.PlainDate.from('2026-01-01'),
      validTo: null,
    })),
    absences: data.availabilityExceptions.map(({ providerId, startsAt, endsAt }) => ({
      providerId,
      startsAt: Temporal.Instant.from(startsAt),
      endsAt: Temporal.Instant.from(endsAt),
    })),
    closedDays: new Set(data.specialDays.filter(({ closed }) => closed).map(({ date }) => date)),
    weekendDays: data.settings.weekendDays,
    timeZone,
    from: today.subtract({ days: 84 }),
    to: today.add({ days: 35 }),
  })
    .map((slot) => ({ ...slot, serviceIds: offered.get(slot.ruleId) ?? [] }))
    .toSorted(
      (a, b) => compare(a.startsAt, b.startsAt) || a.providerId.localeCompare(b.providerId),
    );
  return {
    now,
    timeZone,
    times,
    minutesOf: (serviceId) => minutes.get(serviceId) ?? 0,
    patients: (SEED_PATIENTS[slug]?.patients ?? []).map(({ account, isNew }) => ({
      hasAccount: account !== null,
      isNew,
    })),
    maxUpcoming: MAX_UPCOMING,
  };
}

/** Days and times of day on which somebody can fill in the demo data. */
const MOMENTS: readonly (readonly [moment: string, slug: Slug, at: string])[] = [
  ['a Friday evening, on which the practice is closed', 'al-noor', '2027-01-01T20:25:00Z'],
  ['a working day before the practice opens', 'al-noor', '2027-01-03T04:00:00Z'],
  ['the middle of a working day', 'al-noor', '2027-01-03T08:20:00Z'],
  ['the evening of a working day', 'al-noor', '2027-01-03T20:30:00Z'],
  ['noon in Berlin', 'lindenhof', '2027-01-04T10:40:00Z'],
  ['the week after the clocks went forward', 'lindenhof', '2027-03-30T09:10:00Z'],
  ['midnight in Berlin', 'lindenhof', '2027-01-05T23:00:00Z'],
];

function isUpcoming({ status, time }: Visit, now: Temporal.Instant): boolean {
  return status === 'BOOKED' && compare(time.startsAt, now) > 0;
}

describe.each(MOMENTS)('the visits of a demo practice, filled in on %s', (_moment, slug, at) => {
  const world = worldAt(slug, at);
  const { now, patients } = world;
  const visits = planVisits(world);
  const active = visits.filter(({ status }) => status !== 'CANCELLED');
  const ofPatient = (place: number): readonly Visit[] =>
    active
      .filter(({ patient }) => patient === place)
      .toSorted((a, b) => compare(a.time.startsAt, b.time.startsAt));

  it('are the same whenever they are planned for that moment', () => {
    expect(planVisits(world)).toEqual(visits);
  });

  it('go every way a visit can go, before today and after it', () => {
    expect(visits.length).toBeGreaterThan(90);
    const before = visits.filter(({ time }) => compare(time.startsAt, now) < 0);
    expect(new Set(before.map(({ status }) => status))).toEqual(
      new Set([
        'COMPLETED',
        'NO_SHOW',
        'CANCELLED',
        ...before.filter(({ status }) => status === 'CHECKED_IN').map(({ status }) => status),
      ]),
    );
    expect(visits.filter((visit) => isUpcoming(visit, now)).length).toBeGreaterThan(25);
    expect(visits.some(({ movedFrom }) => movedFrom !== null)).toBe(true);
    expect(visits.some(({ cancelled }) => cancelled?.online === true)).toBe(true);
    expect(visits.some(({ cancelled }) => cancelled?.online === false)).toBe(true);
  });

  it('give no time twice, and put nobody in two places at once (BR-01, BR-25)', () => {
    expect(new Set(active.map(({ time }) => time)).size).toBe(active.length);
    const overlapping = [...patients.keys()].flatMap((place) => {
      const own = ofPatient(place);
      return own.filter((visit, index) => {
        const next = own[index + 1];
        return next !== undefined && compare(visit.endsAt, next.time.startsAt) > 0;
      });
    });
    expect(overlapping).toEqual([]);
  });

  it('leave only the one who has just joined without any', () => {
    const without = [...patients.keys()].filter((place) => ofPatient(place).length === 0);
    expect(without).toEqual([patients.findIndex(({ isNew }) => isNew)]);
  });

  it('keep the limit of upcoming visits, but for the one the team gave a reason for (BR-02)', () => {
    const upcoming = [...patients.keys()].map(
      (place) => ofPatient(place).filter((visit) => isUpcoming(visit, now)).length,
    );
    expect(Math.max(...upcoming)).toBe(MAX_UPCOMING + 1);
    expect(upcoming.filter((count) => count > MAX_UPCOMING)).toHaveLength(1);
    expect(visits.filter(({ pastLimit }) => pastLimit)).toMatchObject([
      { status: 'BOOKED', bookedOnline: false },
    ]);
  });

  it('happened in their order: nothing was done ahead of time', () => {
    const isDone = (moment: Temporal.Instant | null | undefined): boolean =>
      moment === null || moment === undefined || compare(moment, now) <= 0;
    for (const visit of visits) {
      const { time, bookedAt, cancelled, checkedInAt, completedAt, status } = visit;
      expect(compare(bookedAt, now)).toBeLessThan(0);
      expect(compare(bookedAt, time.startsAt)).toBeLessThan(0);
      expect([cancelled?.at, checkedInAt, completedAt].every(isDone)).toBe(true);
      // As the database wants it: its CHECKs on the desk's times and on a cancel.
      expect(cancelled !== null).toBe(status === 'CANCELLED');
      expect(checkedInAt !== null).toBe(status === 'CHECKED_IN' || status === 'COMPLETED');
      expect(completedAt !== null).toBe(status === 'COMPLETED');
    }
    const forgotten = visits.filter(
      ({ status, time }) => status === 'BOOKED' && compare(time.startsAt, now) < 0,
    );
    expect(forgotten).toEqual([]);
  });

  it('were booked, moved and cancelled at home only by people with an account, in time (BR-04)', () => {
    const atHome = visits.filter(
      ({ bookedOnline, cancelled }) => bookedOnline || cancelled?.online === true,
    );
    expect(atHome.every(({ patient }) => patients[patient]?.hasAccount)).toBe(true);

    const cancels = visits.flatMap(({ cancelled, bookedAt, time }) =>
      cancelled === null ? [] : [{ ...cancelled, bookedAt, startsAt: time.startsAt }],
    );
    expect(cancels.filter((cancel) => compare(cancel.at, cancel.bookedAt) <= 0)).toEqual([]);
    const tooLate = cancels.filter(
      (cancel) =>
        cancel.online && cancel.startsAt.epochMilliseconds - cancel.at.epochMilliseconds < DAY_MS,
    );
    expect(tooLate).toEqual([]);

    const moves = visits.flatMap(({ patient, bookedAt, movedFrom }) =>
      movedFrom === null ? [] : [{ patient, bookedAt, before: visits[movedFrom] }],
    );
    expect(moves.length).toBeGreaterThan(0);
    for (const { patient, bookedAt, before } of moves) {
      expect(before).toMatchObject({ patient, status: 'CANCELLED' });
      expect(before?.cancelled?.at).toEqual(bookedAt);
    }
  });

  it('leave a log without a gap in it and with something to notice', () => {
    const { timeZone } = world;
    const id = (place: number): string => `patient-${String(place)}`;
    const entries: readonly LogEntry[] = planLog({
      now,
      timeZone,
      practiceId: 'practice',
      days: workingDaysOf(world),
      visits,
      visitIds: visits.map((_, place) => `visit-${String(place)}`),
      patients: patients.map(({ hasAccount }, place) => ({
        id: id(place),
        userId: hasAccount ? `account-${String(place)}` : null,
        since: now.subtract({ hours: 24 * 90 }),
      })),
      serviceId: 'service',
      team: { management: 'management', reception: 'reception', doctorOf: () => 'doctor' },
    });
    const actions = new Set(entries.map(({ action }) => action));
    // A group each, so that the page names and filters them.
    expect([...actions].filter((action) => categoryOf(action) === null)).toEqual([]);
    for (const action of [...LIST_ACTIONS, ...EXPORT_ACTIONS, ...RECORDS_OPENED_ACTIONS]) {
      expect(actions).toContain(action);
    }
    expect(entries.every(({ at }) => compare(at, now) <= 0)).toBe(true);
    expect(entries.filter(({ action }) => action === 'patient.join')).toHaveLength(
      patients.filter(({ hasAccount }) => hasAccount).length,
    );
    const late = entries.filter(
      ({ at, userId }) =>
        userId === 'doctor' && at.toZonedDateTimeISO(timeZone).toPlainTime().hour === 22,
    );
    expect(late.map(({ action, subjectId }) => ({ action, subjectId }))).toEqual(
      [0, 1, 2].map((place) => ({ action: RECORD_OPENED_ACTION, subjectId: id(place) })),
    );
  });
});

describe('the first day somebody looks at the demo data', () => {
  const visitsOn = (slug: Slug, at: string, date: string): number => {
    const world = worldAt(slug, at);
    return planVisits(world).filter(
      ({ time }) =>
        time.startsAt.toZonedDateTimeISO(world.timeZone).toPlainDate().toString() === date,
    ).length;
  };

  it('has a full list: today', () => {
    expect(visitsOn('al-noor', '2027-01-03T08:20:00Z', '2027-01-03')).toBeGreaterThanOrEqual(6);
  });

  it('has a full list: the next working day, when the practice is closed today', () => {
    // Saturday in Riyadh: closed on Fridays and Saturdays.
    expect(visitsOn('al-noor', '2027-01-02T08:00:00Z', '2027-01-02')).toBe(0);
    expect(visitsOn('al-noor', '2027-01-02T08:00:00Z', '2027-01-03')).toBeGreaterThanOrEqual(6);
    expect(visitsOn('lindenhof', '2027-01-02T08:00:00Z', '2027-01-04')).toBeGreaterThanOrEqual(6);
  });
});

describe('a demo practice that somebody has closed', () => {
  it('has no visits, and its log only says since when it knows its patients', () => {
    const world = { ...worldAt('al-noor', '2027-01-03T08:20:00Z'), times: [] };
    expect(planVisits(world)).toEqual([]);
    expect(workingDaysOf(world)).toEqual([]);
    const since = world.now.subtract({ hours: 20 });
    const log = planLog({
      ...world,
      practiceId: 'practice',
      days: [],
      visits: [],
      visitIds: [],
      patients: [
        { id: 'with-account', userId: 'account', since },
        { id: 'without', userId: null, since },
      ],
      serviceId: 'service',
      team: { management: 'management', reception: 'reception', doctorOf: () => 'doctor' },
    });
    expect(log).toEqual([
      { at: since, userId: 'account', action: 'patient.join', subjectId: 'with-account' },
      { at: since, userId: 'reception', action: 'patient.add_by_practice', subjectId: 'without' },
    ]);
  });
});

describe('the patients of the demo practices', () => {
  it.each(Object.entries(SEED_PATIENTS))('are 20 in %s, each once', (slug, { patients }) => {
    expect(patients).toHaveLength(20);
    expect(patients.filter(({ account }) => account !== null)).toHaveLength(14);
    expect(patients.filter(({ isNew }) => isNew)).toHaveLength(1);
    for (const field of ['id', 'phone'] as const) {
      expect(new Set(patients.map((patient) => patient[field])).size).toBe(20);
    }
    const numbers = patients.flatMap(({ insurance }) => insurance?.number ?? []);
    expect(new Set(numbers).size).toBe(numbers.length);
    // No e-mail can reach an address under .test (RFC 2606).
    const addresses = patients.flatMap(({ account }) => account?.email ?? []);
    const allowed = new RegExp(`^[a-z]+@${slug}\\.example\\.test$`);
    expect(addresses.filter((address) => !allowed.test(address))).toEqual([]);
    // Landlines that go on with 0, never a mobile range: nobody is called by accident.
    const phones = patients.map(({ phone }) => phone);
    expect(phones.filter((phone) => !/^\+(?:966 11|49 30) 0[\d ]+$/.test(phone))).toEqual([]);
  });
});
