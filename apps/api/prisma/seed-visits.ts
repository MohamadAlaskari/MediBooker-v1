/**
 * What happened at a demo practice with its patients, and what is to come: eight weeks of visits
 * before today, today itself, and the next weeks, with every way a visit can go. Pure: the same
 * moment and the same free times give the same plan. It is counted from the day of the fill, so that
 * "Today", the calendar and the diagrams of the audit log have something to show.
 */

/** A time a doctor works and has free. */
export interface FreeTime {
  readonly providerId: string;
  readonly ruleId: string;
  readonly startsAt: Temporal.Instant;
  readonly endsAt: Temporal.Instant;
  /** What can be booked at this time, at least one. */
  readonly serviceIds: readonly string[];
}

export type VisitStatus = 'BOOKED' | 'CHECKED_IN' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';

export interface Visit {
  /** The place of the patient in the list. */
  readonly patient: number;
  readonly time: FreeTime;
  readonly serviceId: string;
  /** The end of the visit: its start and the service's duration. */
  readonly endsAt: Temporal.Instant;
  readonly status: VisitStatus;
  /** By the patient's account; otherwise by the team. */
  readonly bookedOnline: boolean;
  readonly bookedAt: Temporal.Instant;
  readonly cancelled: { readonly at: Temporal.Instant; readonly online: boolean } | null;
  readonly checkedInAt: Temporal.Instant | null;
  readonly completedAt: Temporal.Instant | null;
  /** The place of the visit this one took the place of (BR-05), which stands before it. */
  readonly movedFrom: number | null;
  /** Booked by the team past the limit of BR-02. */
  readonly pastLimit: boolean;
}

export interface VisitWorld {
  readonly now: Temporal.Instant;
  readonly timeZone: string;
  /**
   * In the order of time. More days before today than `PAST_DAYS`: what the team books for the first
   * of them, it books on a working day before.
   */
  readonly times: readonly FreeTime[];
  readonly minutesOf: (serviceId: string) => number;
  readonly patients: readonly { readonly hasAccount: boolean; readonly isNew: boolean }[];
  /** BR-02. */
  readonly maxUpcoming: number;
}

/** Working days of the practice with visits, before today and after it. */
export const PAST_DAYS = 40;
export const COMING_DAYS = 18;

const VISITS_TODAY = 6;
const DAYS_OF_A_WEEK = 5;
/** The visit of today that nobody came to, once its time has passed. */
const MISSED_TODAY = 1;

type Course = 'VISIT' | 'NO_SHOW' | 'CANCELLED_BY_PATIENT' | 'CANCELLED_BY_PRACTICE' | 'MOVED';

/** How visits went, over and over: most took place. */
const PAST_COURSES: readonly Course[] = [
  'VISIT',
  'VISIT',
  'VISIT',
  'MOVED',
  'VISIT',
  'VISIT',
  'NO_SHOW',
  'VISIT',
  'VISIT',
  'VISIT',
  'CANCELLED_BY_PATIENT',
  'VISIT',
  'VISIT',
  'VISIT',
  'VISIT',
  'CANCELLED_BY_PRACTICE',
];

const COMING_COURSES: readonly Course[] = [
  'VISIT',
  'VISIT',
  'VISIT',
  'MOVED',
  'VISIT',
  'VISIT',
  'VISIT',
  'CANCELLED_BY_PATIENT',
  'VISIT',
  'VISIT',
  'VISIT',
  'VISIT',
  'CANCELLED_BY_PRACTICE',
];

/** When people book at home: minutes after midnight, mostly in the evening. */
const AT_HOME: readonly number[] = [1270, 455, 740, 1125, 1350, 560, 1210];

/** No common divisor with 20, so that everyone has a turn before anyone has two. */
const NEXT_PATIENT = 7;
/** A booking is at least so many days old at its visit, and up to eight more. */
const LEAD_DAYS = 3;
const MORE_LEAD_DAYS = 9;
/** What is to come was booked within the last two weeks. */
const RECENT_DAYS = 14;
/** The team books and cancels a little after a visit began: while the practice is open. */
const AT_THE_DESK_MINUTES = 12;
const CHECK_IN_MINUTES = 5;
/** A visit is over, at the latest, so many minutes after its time. */
const WRAP_UP_MINUTES = 12;
/** Of four bookings of someone with an account, the team takes one on the phone. */
const BY_PHONE = 4;

function isBefore(a: Temporal.Instant, b: Temporal.Instant): boolean {
  return Temporal.Instant.compare(a, b) < 0;
}

function earlier(a: Temporal.Instant, b: Temporal.Instant): Temporal.Instant {
  return isBefore(a, b) ? a : b;
}

export function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new RangeError('nothing to choose from');
  return item;
}

/**
 * How many visits a day has, so many working days from today. The fullest is the first day whose
 * list somebody can look at: today, or the next working day when the practice is closed today.
 */
function visitsOn(distance: number, firstDay: number): number {
  if (distance === firstDay) return VISITS_TODAY;
  if (distance > 0) return 2;
  return distance >= -DAYS_OF_A_WEEK ? 3 : 1 + (-distance % 2);
}

/** A working day, and how far from today it is: -1 is the last one before it. */
export interface WorkingDay {
  readonly date: Temporal.PlainDate;
  readonly distance: number;
  readonly times: readonly FreeTime[];
}

/** The working days of the plan; the day of the fill is one only if the practice is open on it. */
export function workingDaysOf({
  now,
  timeZone,
  times,
}: Pick<VisitWorld, 'now' | 'timeZone' | 'times'>): readonly WorkingDay[] {
  const dateOf = (instant: Temporal.Instant): Temporal.PlainDate =>
    instant.toZonedDateTimeISO(timeZone).toPlainDate();
  const today = dateOf(now);
  const days = [...Map.groupBy(times, ({ startsAt }) => dateOf(startsAt).toString())].map(
    ([date, own]) => ({ date: Temporal.PlainDate.from(date), times: own }),
  );
  const isPast = ({ date }: { readonly date: Temporal.PlainDate }): boolean =>
    Temporal.PlainDate.compare(date, today) < 0;
  const past = days.filter(isPast);
  const rest = days.filter((day) => !isPast(day));
  const isOpenToday = rest[0]?.date.equals(today) === true;
  return [
    ...past.map((day, index) => ({ ...day, distance: index - past.length })),
    ...rest.map((day, index) => ({ ...day, distance: isOpenToday ? index : index + 1 })),
  ];
}

/** One plan in the making: who has had a turn, which times are taken, and what there is so far. */
class VisitPlan {
  readonly visits: Visit[] = [];
  private turn = 0;
  private readonly taken = new Set<FreeTime>();
  private readonly busy = new Set<string>();
  private readonly upcoming: number[];
  private readonly today: Temporal.PlainDate;
  private readonly firstDay: number;

  constructor(
    private readonly world: VisitWorld,
    private readonly days: readonly WorkingDay[],
  ) {
    this.upcoming = world.patients.map(() => 0);
    this.today = world.now.toZonedDateTimeISO(world.timeZone).toPlainDate();
    this.firstDay = days.some(({ distance }) => distance === 0) ? 0 : 1;
  }

  /** The visits of a day, spread over its hours. */
  fill(day: WorkingDay): void {
    const { times, distance } = day;
    const count = Math.min(visitsOn(distance, this.firstDay), times.length);
    const shift = distance === 0 ? 0 : Math.abs(distance) * 3;
    const chosen = Array.from({ length: count }, (_, index) =>
      pick(times, Math.floor(((index + 0.5) * times.length) / count) + shift),
    );
    for (const time of chosen) this.taken.add(time);
    for (const [index, time] of chosen.entries()) this.plan(day, time, index);
  }

  /** One more for somebody who has as many as patients may have: the team says why (BR-02). */
  fillPastLimit(): void {
    const patient = this.upcoming.indexOf(this.world.maxUpcoming);
    const day = this.days.findLast(({ distance }) => distance > 0 && distance <= COMING_DAYS);
    const time = day?.times.find((free) => !this.taken.has(free));
    if (patient === -1 || time === undefined) return;
    this.taken.add(time);
    this.add(patient, time, { course: 'VISIT', online: false, pastLimit: true });
  }

  private plan(day: WorkingDay, time: FreeTime, index: number): void {
    const isToCome = isBefore(this.world.now, time.startsAt);
    const patient = this.nextPatient(day.date, isToCome);
    if (patient === undefined) return;
    this.busy.add(`${String(patient)}@${day.date.toString()}`);
    const number = this.visits.length;
    const hasAccount = pick(this.world.patients, patient).hasAccount;
    const online = hasAccount && number % BY_PHONE !== BY_PHONE - 1;
    const course = this.courseOf(day.distance, number, index);
    if (course === 'MOVED') {
      this.addMoved(patient, day, time, hasAccount);
    } else if (course === 'CANCELLED_BY_PATIENT' && !hasAccount) {
      this.add(patient, time, { course: 'CANCELLED_BY_PRACTICE', online });
    } else {
      this.add(patient, time, { course, online });
    }
  }

  private courseOf(distance: number, number: number, index: number): Course {
    if (distance === 0) return index === MISSED_TODAY ? 'NO_SHOW' : 'VISIT';
    return pick(distance < 0 ? PAST_COURSES : COMING_COURSES, number);
  }

  /** Whose turn it is, or the next one for whom the day and the limit of BR-02 leave room. */
  private nextPatient(date: Temporal.PlainDate, isToCome: boolean): number | undefined {
    const { patients, maxUpcoming } = this.world;
    const order = patients.map(
      (_, later) => ((this.turn + later) * NEXT_PATIENT) % patients.length,
    );
    const found = order.findIndex(
      (place) =>
        !pick(patients, place).isNew &&
        !this.busy.has(`${String(place)}@${date.toString()}`) &&
        (!isToCome || (this.upcoming[place] ?? 0) < maxUpcoming),
    );
    this.turn += found === -1 ? order.length : found + 1;
    return order[found];
  }

  /** Booked for the next working day first, and moved to this time by the patient (BR-05). */
  private addMoved(patient: number, day: WorkingDay, time: FreeTime, hasAccount: boolean): void {
    const next = this.days[this.days.indexOf(day) + 1];
    const before = next?.times.find((free) => !this.taken.has(free));
    if (!hasAccount || before === undefined) {
      this.add(patient, time, { course: 'VISIT', online: hasAccount });
      return;
    }
    this.taken.add(before);
    const movedAt = this.bookedAtOf(time, true);
    this.visits.push({
      ...this.visitOf(patient, before),
      status: 'CANCELLED',
      bookedOnline: true,
      bookedAt: movedAt.subtract({ hours: 24 * LEAD_DAYS }),
      cancelled: { at: movedAt, online: true },
    });
    this.add(patient, time, {
      course: 'VISIT',
      online: true,
      movedFrom: this.visits.length - 1,
      bookedAt: movedAt,
    });
  }

  private add(
    patient: number,
    time: FreeTime,
    {
      course,
      online,
      pastLimit = false,
      movedFrom = null,
      bookedAt = this.bookedAtOf(time, online),
    }: {
      readonly course: Exclude<Course, 'MOVED'>;
      readonly online: boolean;
      readonly pastLimit?: boolean;
      readonly movedFrom?: number | null;
      readonly bookedAt?: Temporal.Instant;
    },
  ): void {
    const visit = this.visitOf(patient, time);
    const cancelled = this.cancelledOf(course, bookedAt, time);
    const went = cancelled === null ? this.wentOf(visit, course) : { status: 'CANCELLED' as const };
    this.visits.push({
      ...visit,
      ...went,
      bookedOnline: online,
      bookedAt,
      cancelled,
      movedFrom,
      pastLimit,
    });
    if (went.status === 'BOOKED') this.upcoming[patient] = (this.upcoming[patient] ?? 0) + 1;
  }

  private visitOf(
    patient: number,
    time: FreeTime,
  ): Pick<Visit, 'patient' | 'time' | 'serviceId' | 'endsAt'> &
    Pick<Visit, 'checkedInAt' | 'completedAt' | 'movedFrom' | 'pastLimit'> {
    const serviceId = pick(time.serviceIds, this.visits.length);
    return {
      patient,
      time,
      serviceId,
      endsAt: time.startsAt.add({ minutes: this.world.minutesOf(serviceId) }),
      checkedInAt: null,
      completedAt: null,
      movedFrom: null,
      pastLimit: false,
    };
  }

  /** How far a visit has come by now: of today's, the earlier are over and the later to come. */
  private wentOf(
    { time, endsAt }: Pick<Visit, 'time' | 'endsAt'>,
    course: Course,
  ): { status: VisitStatus; checkedInAt?: Temporal.Instant; completedAt?: Temporal.Instant } {
    const { now } = this.world;
    const checkedInAt = time.startsAt.subtract({ minutes: CHECK_IN_MINUTES });
    if (isBefore(now, checkedInAt)) return { status: 'BOOKED' };
    if (isBefore(now, endsAt.add({ minutes: WRAP_UP_MINUTES }))) {
      return { status: 'CHECKED_IN', checkedInAt };
    }
    if (course === 'NO_SHOW') return { status: 'NO_SHOW' };
    const extra = this.visits.length % WRAP_UP_MINUTES;
    return { status: 'COMPLETED', checkedInAt, completedAt: endsAt.add({ minutes: extra }) };
  }

  /** At home in the evening, or at the desk while the practice is open; always before today. */
  private bookedAtOf({ startsAt }: FreeTime, online: boolean): Temporal.Instant {
    const number = this.visits.length;
    const start = startsAt.toZonedDateTimeISO(this.world.timeZone).toPlainDate();
    const inTime = start.subtract({ days: LEAD_DAYS + (number % MORE_LEAD_DAYS) });
    const recent = this.today.subtract({ days: 1 + (number % RECENT_DAYS) });
    const date = Temporal.PlainDate.compare(inTime, recent) < 0 ? inTime : recent;
    if (online) return this.atHome(date, number);
    const day = this.days.findLast((other) => Temporal.PlainDate.compare(other.date, date) <= 0);
    if (day === undefined) return this.atHome(date, number);
    return pick(day.times, number).startsAt.add({ minutes: AT_THE_DESK_MINUTES });
  }

  private atHome(date: Temporal.PlainDate, number: number): Temporal.Instant {
    const minute = pick(AT_HOME, number);
    return date
      .toZonedDateTime({
        timeZone: this.world.timeZone,
        plainTime: new Temporal.PlainTime(Math.floor(minute / 60), minute % 60),
      })
      .toInstant();
  }

  /** Null where nobody cancels, or the practice was not open in between to do it. */
  private cancelledOf(
    course: Course,
    bookedAt: Temporal.Instant,
    { startsAt }: FreeTime,
  ): Visit['cancelled'] {
    const until = earlier(startsAt, this.world.now);
    if (course === 'CANCELLED_BY_PATIENT') {
      // Less than halfway, so more than a day before the visit (BR-04).
      const waited = until.epochMilliseconds - bookedAt.epochMilliseconds;
      return { at: bookedAt.add({ milliseconds: Math.floor(waited * 0.4) }), online: true };
    }
    if (course !== 'CANCELLED_BY_PRACTICE') return null;
    const moment = this.world.times
      .findLast((time) => isBefore(time.startsAt.add({ minutes: AT_THE_DESK_MINUTES }), until))
      ?.startsAt.add({ minutes: AT_THE_DESK_MINUTES });
    return moment !== undefined && isBefore(bookedAt, moment)
      ? { at: moment, online: false }
      : null;
  }
}

/** The visits of a demo practice, each once; one that was moved stands after the one it replaced. */
export function planVisits(world: VisitWorld): readonly Visit[] {
  const days = workingDaysOf(world);
  const plan = new VisitPlan(world, days);
  for (const day of days) {
    if (day.distance >= -PAST_DAYS && day.distance <= COMING_DAYS) plan.fill(day);
  }
  plan.fillPastLimit();
  return plan.visits;
}
