/**
 * The synthetic data of the seed practices (02 §9) and how it reaches a practice database. Every
 * name, number and address is invented. Fixed ids, so a repeated fill changes no row.
 */
import { PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import type { Client } from 'pg';
import type { PageIconName } from '../src/modules/practice-setup/domain/page-icons.js';

export type LocaleText = Readonly<Record<string, string>>;

/** An icon, a title and a sentence (M01 part 2). */
interface SeedPageItem {
  readonly icon: PageIconName;
  readonly title: LocaleText;
  readonly text: LocaleText;
}

/** The page about a doctor (BR-24): `agreed` once the doctor said yes to it. */
interface SeedDoctorPage {
  readonly about: LocaleText;
  readonly focusAreas: readonly LocaleText[];
  readonly career: readonly { readonly period: string | null; readonly title: LocaleText }[];
  readonly agreed: boolean;
}

export interface SeedPracticeData {
  readonly settings: {
    readonly weekStart: number;
    readonly weekendDays: readonly number[];
    readonly numberingSystem: 'latn' | 'arab';
    readonly hourCycle: 'h12' | 'h23';
    readonly phone: string;
    readonly email: string;
    readonly address: LocaleText;
  };
  readonly page: {
    readonly tagline: LocaleText;
    readonly about: LocaleText;
    readonly highlights: readonly SeedPageItem[];
    readonly directions: LocaleText;
    readonly visitNotes: readonly SeedPageItem[];
  };
  readonly theme: { readonly preset: string; readonly initials: string };
  readonly openingHours: readonly {
    readonly id: string;
    readonly weekday: number;
    readonly opensAt: number;
    readonly closesAt: number;
  }[];
  readonly specialDays: readonly {
    readonly id: string;
    readonly date: string;
    readonly closed: boolean;
    readonly opensAt?: number;
    readonly closesAt?: number;
    readonly label: LocaleText;
  }[];
  readonly services: readonly {
    readonly id: string;
    readonly name: LocaleText;
    readonly description: LocaleText;
    readonly icon: PageIconName;
    readonly durationMinutes: number;
    readonly isBookableOnline?: boolean;
    readonly active?: boolean;
    readonly sortOrder: number;
  }[];
  readonly staff: readonly {
    readonly id: string;
    readonly title?: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly position: LocaleText;
    readonly isProvider: boolean;
    readonly specialty: LocaleText;
    readonly languages: readonly string[];
    readonly page?: SeedDoctorPage;
    readonly hiddenAt?: string;
    readonly consents: readonly {
      readonly id: string;
      readonly type: 'PHOTO' | 'PUBLIC_PROFILE';
      readonly givenAt: string;
      readonly withdrawnAt?: string;
    }[];
  }[];
  readonly availabilityRules: readonly {
    readonly id: string;
    readonly providerId: string;
    readonly weekday: number;
    readonly startMinute: number;
    readonly endMinute: number;
    readonly slotMinutes: number;
    readonly serviceIds: readonly string[];
  }[];
  readonly availabilityExceptions: readonly {
    readonly id: string;
    readonly providerId: string;
    readonly startsAt: string;
    readonly endsAt: string;
    readonly reason: 'VACATION' | 'HOLIDAY' | 'TRAINING' | 'OTHER';
  }[];
  /** Fixed slots, so tests have real ids. Free times come from the slot generation, not the seed. */
  readonly slots: readonly {
    readonly id: string;
    readonly providerId: string;
    readonly startsAt: string;
    readonly endsAt: string;
    readonly status: 'OPEN' | 'BOOKED' | 'BLOCKED';
  }[];
}

/** A fixed id: the practice's number, the kind of row (1 to 15) and a running number. */
export function rowId(practice: number, kind: number, row: number): string {
  return `0000000${String(practice)}-0000-4000-8${kind.toString(16)}00-${String(row).padStart(12, '0')}`;
}

const SERVICE = 1;
const OPENING_HOURS = 2;
const SPECIAL_DAY = 3;
const STAFF = 4;
export const CONSENT = 5;
const RULE = 6;
const EXCEPTION = 7;
const SLOT = 8;
export const PICTURE = 9;

/** The id of staff row `row` of seed practice `practice`: whom an account or a photo belongs to. */
export function seedStaffId(practice: number, row: number): string {
  return rowId(practice, STAFF, row);
}

const CONSENT_GIVEN_AT = '2026-10-01T08:00:00.000Z';
const SLOT_MINUTES = 30;

interface WorkingTime {
  readonly providerId: string;
  readonly intervals: readonly (readonly [number, number])[];
}

/** One rule per provider, weekday and interval, with running fixed ids. */
function weeklyRules(
  practice: number,
  weekdays: readonly number[],
  times: readonly WorkingTime[],
  serviceIds: readonly string[],
): SeedPracticeData['availabilityRules'] {
  const combinations = times.flatMap(({ providerId, intervals }) =>
    weekdays.flatMap((weekday) =>
      intervals.map(([startMinute, endMinute]) => ({
        providerId,
        weekday,
        startMinute,
        endMinute,
      })),
    ),
  );
  return combinations.map((combination, index) => ({
    ...combination,
    id: rowId(practice, RULE, index + 1),
    slotMinutes: SLOT_MINUTES,
    serviceIds,
  }));
}

/** Sunday to Thursday, 09:00 to 13:00 and 16:00 to 20:00. */
const AL_NOOR_HOURS = [7, 1, 2, 3, 4].flatMap((weekday, day) => [
  { id: rowId(1, OPENING_HOURS, day * 2 + 1), weekday, opensAt: 540, closesAt: 780 },
  { id: rowId(1, OPENING_HOURS, day * 2 + 2), weekday, opensAt: 960, closesAt: 1200 },
]);

/** Monday to Friday, 08:00 to 12:00 and 14:00 to 18:00. */
const LINDENHOF_HOURS = [1, 2, 3, 4, 5].flatMap((weekday, day) => [
  { id: rowId(2, OPENING_HOURS, day * 2 + 1), weekday, opensAt: 480, closesAt: 720 },
  { id: rowId(2, OPENING_HOURS, day * 2 + 2), weekday, opensAt: 840, closesAt: 1080 },
]);

const AL_NOOR_DATA: SeedPracticeData = {
  settings: {
    weekStart: 7,
    weekendDays: [5, 6],
    numberingSystem: 'latn',
    hourCycle: 'h12',
    phone: '+966 11 000 0000',
    email: 'info@al-noor.example',
    address: {
      ar: 'شارع الورود 12، الرياض',
      en: '12 Al Wurud Street, Riyadh',
    },
  },
  page: {
    tagline: {
      ar: 'رعاية طبية وتطعيمات للعائلة كلها، من الفحص الأول حتى المتابعة.',
      en: 'Medical care and vaccinations for the whole family, from the first check-up on.',
    },
    about: {
      ar:
        'يعتني مركز النور الطبي بعائلات الحي. نستقبل الكبار والأطفال للفحص العام والمتابعة ' +
        'والتطعيمات.\n\nنأخذ الوقت الكافي لشرح كل خطوة، ونخبركم مسبقًا بما تحضرونه معكم وبمدة ' +
        'الزيارة.',
      en:
        'Al Noor Medical Centre looks after the families of the neighbourhood. We see adults and ' +
        'children for check-ups, follow-ups and vaccinations.\n\nWe take the time to explain ' +
        'every step, and we tell you in advance what to bring and how long a visit takes.',
    },
    highlights: [
      {
        icon: 'users',
        title: { ar: 'للعائلة كلها', en: 'For the whole family' },
        text: { ar: 'للكبار والأطفال في مكان واحد.', en: 'Adults and children in one place.' },
      },
      {
        icon: 'clock',
        title: { ar: 'وقت لأسئلتكم', en: 'Time for your questions' },
        text: { ar: 'نشرح كل خطوة قبل أن نبدأ.', en: 'We explain every step before we start.' },
      },
      {
        icon: 'syringe',
        title: { ar: 'تطعيمات', en: 'Vaccinations' },
        text: {
          ar: 'للكبار والأطفال، بموعد قصير.',
          en: 'For adults and children, in a short visit.',
        },
      },
      {
        icon: 'accessibility',
        title: { ar: 'دخول بلا درجات', en: 'Step-free access' },
        text: { ar: 'من الموقف حتى غرفة الفحص.', en: 'From the car park to the consulting room.' },
      },
    ],
    directions: {
      ar: 'في وسط الحي، على بعد دقيقتين من موقف الحافلات.',
      en: 'In the middle of the neighbourhood, two minutes from the bus stop.',
    },
    visitNotes: [
      {
        icon: 'bus',
        title: { ar: 'موقف الحافلات: شارع الورود', en: 'Bus stop: Al Wurud Street' },
        text: { ar: 'دقيقتان سيرًا على الأقدام.', en: 'Two minutes on foot.' },
      },
      {
        icon: 'car',
        title: { ar: 'مواقف خلف المبنى', en: 'Parking behind the building' },
        text: { ar: 'مجانية للمرضى.', en: 'Free for patients.' },
      },
      {
        icon: 'accessibility',
        title: { ar: 'مدخل بلا درجات ومصعد', en: 'Step-free entrance and lift' },
        text: { ar: 'مناسب للكراسي المتحركة.', en: 'Wheelchair accessible.' },
      },
    ],
  },
  theme: { preset: 'TEAL', initials: 'من' },
  openingHours: AL_NOOR_HOURS,
  specialDays: [
    {
      id: rowId(1, SPECIAL_DAY, 1),
      date: '2026-11-19',
      closed: true,
      label: { ar: 'تدريب الفريق', en: 'Team training' },
    },
  ],
  services: [
    {
      id: rowId(1, SERVICE, 1),
      name: { ar: 'استشارة عامة', en: 'General consultation' },
      description: { ar: 'فحص وتقييم عام', en: 'A general examination and assessment' },
      icon: 'stethoscope',
      durationMinutes: 20,
      sortOrder: 1,
    },
    {
      id: rowId(1, SERVICE, 2),
      name: { ar: 'موعد متابعة', en: 'Follow-up visit' },
      description: { ar: 'متابعة بعد زيارة سابقة', en: 'After an earlier visit' },
      icon: 'clipboard-list',
      durationMinutes: 15,
      sortOrder: 2,
    },
    {
      id: rowId(1, SERVICE, 3),
      name: { ar: 'تطعيم', en: 'Vaccination' },
      description: { ar: 'تطعيمات للكبار والأطفال', en: 'For adults and children' },
      icon: 'syringe',
      durationMinutes: 10,
      sortOrder: 3,
    },
    {
      id: rowId(1, SERVICE, 4),
      name: { ar: 'إجراء بسيط', en: 'Minor procedure' },
      description: { ar: 'يحجز عبر العيادة فقط', en: 'Booked through the practice only' },
      icon: 'bandage',
      durationMinutes: 45,
      isBookableOnline: false,
      sortOrder: 4,
    },
  ],
  staff: [
    {
      id: rowId(1, STAFF, 1),
      title: 'د.',
      firstName: 'سارة',
      lastName: 'الحربي',
      position: { ar: 'طبيبة أسرة', en: 'Family doctor' },
      isProvider: true,
      specialty: { ar: 'طب الأسرة', en: 'Family medicine' },
      languages: ['ar', 'en'],
      page: {
        about: {
          ar: 'أنا طبيبة أسرة، وأرافق مرضاي من الطفولة حتى الكِبَر. أستمع أولًا، ثم أشرح كل خطوة بكلمات واضحة.\n\nأهتم خصوصًا بمتابعة الأمراض المزمنة وبالوقاية: ففحص مبكر ونصيحة عملية قد يغنيان عن علاج طويل.',
          en: 'I am a family doctor and care for my patients from childhood to old age. I listen first, and then explain each step in plain words.\n\nI pay special attention to chronic conditions and to prevention: an early check and practical advice can spare a long treatment.',
        },
        focusAreas: [
          { ar: 'متابعة السكري', en: 'Diabetes care' },
          { ar: 'ضغط الدم', en: 'Blood pressure' },
          { ar: 'التطعيمات', en: 'Vaccinations' },
          { ar: 'فحوص الأطفال', en: 'Child check-ups' },
        ],
        career: [
          {
            period: '2019 –',
            title: { ar: 'طبيبة أسرة في مركز النور', en: 'Family doctor at Al Noor' },
          },
          {
            period: '2015 – 2019',
            title: {
              ar: 'التخصص في طب الأسرة',
              en: 'Specialist training in family medicine',
            },
          },
          { period: '2009 – 2015', title: { ar: 'دراسة الطب', en: 'Medical degree' } },
        ],
        agreed: true,
      },
      consents: [{ id: rowId(1, CONSENT, 1), type: 'PUBLIC_PROFILE', givenAt: CONSENT_GIVEN_AT }],
    },
    {
      id: rowId(1, STAFF, 2),
      title: 'د.',
      firstName: 'عمر',
      lastName: 'خليل',
      position: { ar: 'طبيب باطنة', en: 'Internist' },
      isProvider: true,
      specialty: { ar: 'الطب الباطني', en: 'Internal medicine' },
      languages: ['ar'],
      // Written by practice management, and the doctor has not said yes to it.
      page: {
        about: { ar: 'طبيب باطنة يهتم بالفحوص الوقائية ومتابعة نتائج المختبر.' },
        focusAreas: [],
        career: [],
        agreed: false,
      },
      // Withdrawn: the public page must not list this person (BR-24).
      consents: [
        {
          id: rowId(1, CONSENT, 2),
          type: 'PUBLIC_PROFILE',
          givenAt: CONSENT_GIVEN_AT,
          withdrawnAt: '2026-10-15T08:00:00.000Z',
        },
      ],
    },
    {
      id: rowId(1, STAFF, 3),
      firstName: 'لينا',
      lastName: 'حداد',
      position: { ar: 'مساعدة طبية', en: 'Medical assistant' },
      isProvider: false,
      specialty: {},
      languages: ['ar', 'en'],
      // No consent at all: not listed either.
      consents: [],
    },
  ],
  availabilityRules: weeklyRules(
    1,
    [7, 1, 2, 3, 4],
    [
      {
        providerId: rowId(1, STAFF, 1),
        intervals: [
          [540, 780],
          [960, 1200],
        ],
      },
      { providerId: rowId(1, STAFF, 2), intervals: [[540, 780]] },
    ],
    [rowId(1, SERVICE, 1), rowId(1, SERVICE, 2), rowId(1, SERVICE, 3)],
  ),
  availabilityExceptions: [
    {
      id: rowId(1, EXCEPTION, 1),
      providerId: rowId(1, STAFF, 2),
      startsAt: '2026-12-06T00:00:00.000Z',
      endsAt: '2026-12-11T00:00:00.000Z',
      reason: 'VACATION',
    },
  ],
  slots: [
    {
      id: rowId(1, SLOT, 1),
      providerId: rowId(1, STAFF, 1),
      startsAt: '2036-01-08T06:00:00.000Z',
      endsAt: '2036-01-08T06:30:00.000Z',
      status: 'BLOCKED',
    },
  ],
};

const LINDENHOF_DATA: SeedPracticeData = {
  settings: {
    weekStart: 1,
    weekendDays: [6, 7],
    numberingSystem: 'latn',
    hourCycle: 'h23',
    phone: '+49 30 0000000',
    email: 'praxis@lindenhof.example',
    address: {
      de: 'Lindenstraße 5, Berlin',
      en: 'Lindenstraße 5, Berlin',
    },
  },
  page: {
    tagline: {
      de: 'Ihre Hausarztpraxis in der Innenstadt, für Vorsorge und Impfungen.',
      en: 'Your general practice in the city centre, for check-ups and vaccinations.',
    },
    about: {
      de:
        'Die Praxis Lindenhof ist eine allgemeinmedizinische Praxis in der Innenstadt. Wir ' +
        'begleiten unsere Patientinnen und Patienten von der Vorsorge bis zur Nachsorge.\n\n' +
        'Wir nehmen uns Zeit für Ihre Fragen und erklären jeden Schritt, bevor wir beginnen.',
      en:
        'Lindenhof Practice is a general practice in the city centre. We look after our patients ' +
        'from the first check-up to the follow-up.\n\nWe take time for your questions and ' +
        'explain every step before we start.',
    },
    highlights: [
      {
        icon: 'heart-handshake',
        title: { de: 'Zeit für Ihre Fragen', en: 'Time for your questions' },
        text: {
          de: 'Wir erklären jeden Schritt, bevor wir beginnen.',
          en: 'We explain every step before we start.',
        },
      },
      {
        icon: 'shield-check',
        title: { de: 'Vorsorge und Impfungen', en: 'Check-ups and vaccinations' },
        text: { de: 'Beides in einer Praxis.', en: 'Both in one practice.' },
      },
    ],
    directions: {
      de: 'Nahe der U-Bahn-Station.',
      en: 'Close to the underground station.',
    },
    visitNotes: [
      {
        icon: 'bus',
        title: { de: 'U-Bahn-Station in der Nähe', en: 'Underground station nearby' },
        text: { de: 'Drei Minuten zu Fuß.', en: 'Three minutes on foot.' },
      },
      {
        icon: 'credit-card',
        title: {
          de: 'Bitte bringen Sie Ihre Versichertenkarte mit',
          en: 'Bring your insurance card',
        },
        text: {},
      },
    ],
  },
  theme: { preset: 'OCEAN', initials: 'LH' },
  openingHours: LINDENHOF_HOURS,
  specialDays: [
    {
      id: rowId(2, SPECIAL_DAY, 1),
      date: '2026-12-24',
      closed: false,
      opensAt: 480,
      closesAt: 720,
      label: { de: 'Verkürzte Öffnungszeiten', en: 'Short hours' },
    },
  ],
  services: [
    {
      id: rowId(2, SERVICE, 1),
      name: { de: 'Check-up', en: 'Check-up' },
      description: { de: 'Eine umfassende Vorsorgeuntersuchung', en: 'A full check-up' },
      icon: 'stethoscope',
      durationMinutes: 30,
      sortOrder: 1,
    },
    {
      id: rowId(2, SERVICE, 2),
      name: { de: 'Grippeimpfung', en: 'Flu vaccination' },
      description: { de: 'Saisonale Impfung', en: 'Seasonal vaccination' },
      icon: 'syringe',
      durationMinutes: 10,
      sortOrder: 2,
    },
  ],
  staff: [
    {
      id: rowId(2, STAFF, 1),
      title: 'Dr.',
      firstName: 'Anna',
      lastName: 'Weber',
      position: { de: 'Fachärztin für Allgemeinmedizin', en: 'General practitioner' },
      isProvider: true,
      specialty: { de: 'Allgemeinmedizin', en: 'General medicine' },
      languages: ['de', 'en'],
      page: {
        about: {
          de: 'Als Hausärztin begleite ich viele Menschen über lange Zeit. Ich nehme mir Zeit, erkläre Befunde verständlich und entscheide gemeinsam mit Ihnen.\n\nBesonders wichtig sind mir die Vorsorge und eine gute Betreuung bei chronischen Erkrankungen.',
          en: 'As a family doctor I accompany many people for a long time. I take time, explain results in plain words and decide together with you.\n\nPrevention and good care for chronic conditions matter most to me.',
        },
        focusAreas: [
          { de: 'Vorsorge', en: 'Prevention' },
          { de: 'Diabetes', en: 'Diabetes care' },
          { de: 'Bluthochdruck', en: 'High blood pressure' },
          { de: 'Reisemedizin', en: 'Travel medicine' },
        ],
        career: [
          {
            period: '2016 –',
            title: { de: 'Hausärztin in der Praxis Lindenhof', en: 'Family doctor at Lindenhof' },
          },
          {
            period: '2010 – 2016',
            title: {
              de: 'Weiterbildung in der Allgemeinmedizin',
              en: 'Specialist training in general medicine',
            },
          },
          { period: '2004 – 2010', title: { de: 'Medizinstudium', en: 'Medical degree' } },
        ],
        agreed: true,
      },
      consents: [{ id: rowId(2, CONSENT, 1), type: 'PUBLIC_PROFILE', givenAt: CONSENT_GIVEN_AT }],
    },
    {
      id: rowId(2, STAFF, 2),
      title: 'Dr.',
      firstName: 'Jonas',
      lastName: 'Keller',
      position: { de: 'Facharzt für Allgemeinmedizin', en: 'General practitioner' },
      isProvider: true,
      specialty: { de: 'Allgemeinmedizin', en: 'General medicine' },
      languages: ['de'],
      // Hidden by an admin despite the consent: not listed (BR-24).
      hiddenAt: '2026-10-20T08:00:00.000Z',
      consents: [{ id: rowId(2, CONSENT, 2), type: 'PUBLIC_PROFILE', givenAt: CONSENT_GIVEN_AT }],
    },
  ],
  availabilityRules: weeklyRules(
    2,
    [1, 2, 3, 4, 5],
    [
      {
        providerId: rowId(2, STAFF, 1),
        intervals: [
          [480, 720],
          [840, 1080],
        ],
      },
      { providerId: rowId(2, STAFF, 2), intervals: [[480, 720]] },
    ],
    [rowId(2, SERVICE, 1), rowId(2, SERVICE, 2)],
  ),
  availabilityExceptions: [
    {
      id: rowId(2, EXCEPTION, 1),
      providerId: rowId(2, STAFF, 2),
      startsAt: '2026-12-21T00:00:00.000Z',
      endsAt: '2026-12-24T00:00:00.000Z',
      reason: 'TRAINING',
    },
  ],
  slots: [
    {
      id: rowId(2, SLOT, 1),
      providerId: rowId(2, STAFF, 1),
      startsAt: '2036-01-08T07:00:00.000Z',
      endsAt: '2036-01-08T07:30:00.000Z',
      status: 'BLOCKED',
    },
  ],
};

/**
 * The seed practices of 02 §9: `al-noor` in Riyadh (no DST, Friday and Saturday weekend) and
 * `lindenhof` in Berlin (DST).
 */
export const SEED_PRACTICES = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    slug: 'al-noor',
    market: 'SA',
    timeZone: 'Asia/Riyadh',
    defaultLocale: 'ar',
    supportedLocales: ['ar', 'en'],
    name: { ar: 'مركز النور الطبي', en: 'Al Noor Medical Centre' },
    data: AL_NOOR_DATA,
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    slug: 'lindenhof',
    market: 'DE',
    timeZone: 'Europe/Berlin',
    // German since 2026-12-01: the practice in Berlin offers German and English.
    defaultLocale: 'de',
    supportedLocales: ['de', 'en'],
    name: { de: 'Praxis Lindenhof', en: 'Lindenhof Practice' },
    data: LINDENHOF_DATA,
  },
] as const;

/**
 * Writes a practice's data on a connection to its database, in one transaction: the singleton rows
 * the migration inserted, then the rows with fixed ids, which a repeated fill leaves as they are.
 */
export async function fillPractice(client: Client, data: SeedPracticeData): Promise<void> {
  await client.query('BEGIN');
  try {
    const { settings, page, theme } = data;
    await client.query(
      `UPDATE practice_settings SET week_start = $1, weekend_days = $2, numbering_system = $3,
         hour_cycle = $4, phone = $5, email = $6, address = $7 WHERE id = 1`,
      [
        settings.weekStart,
        settings.weekendDays,
        settings.numberingSystem,
        settings.hourCycle,
        settings.phone,
        settings.email,
        settings.address,
      ],
    );
    // The lists as text: pg writes an array as a PostgreSQL array, and these columns are JSON.
    await client.query(
      `UPDATE practice_pages SET tagline = $1, about = $2, highlights = $3::jsonb,
         directions = $4, visit_notes = $5::jsonb WHERE id = 1`,
      [
        page.tagline,
        page.about,
        JSON.stringify(page.highlights),
        page.directions,
        JSON.stringify(page.visitNotes),
      ],
    );
    await client.query(
      'UPDATE practice_themes SET preset = $1::theme_preset, initials = $2 WHERE id = 1',
      [theme.preset, theme.initials],
    );
    for (const row of data.openingHours) {
      await client.query(
        `INSERT INTO opening_hours (id, weekday, opens_at, closes_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [row.id, row.weekday, row.opensAt, row.closesAt],
      );
    }
    for (const row of data.specialDays) {
      await client.query(
        `INSERT INTO special_days (id, date, closed, opens_at, closes_at, label)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [row.id, row.date, row.closed, row.opensAt ?? null, row.closesAt ?? null, row.label],
      );
    }
    for (const row of data.services) {
      await client.query(
        `INSERT INTO services
           (id, name, description, icon, duration_minutes, is_bookable_online, active, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
        [
          row.id,
          row.name,
          row.description,
          row.icon,
          row.durationMinutes,
          row.isBookableOnline ?? true,
          row.active ?? true,
          row.sortOrder,
        ],
      );
    }
    for (const member of data.staff) {
      await client.query(
        `INSERT INTO staff_members (id, title, first_name, last_name, position, is_provider,
           specialty, languages, hidden_at, about, focus_areas, career, page_revision,
           page_agreed_revision)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13, $14)
         ON CONFLICT DO NOTHING`,
        [
          member.id,
          member.title ?? null,
          member.firstName,
          member.lastName,
          member.position,
          member.isProvider,
          member.specialty,
          member.languages,
          member.hiddenAt ?? null,
          member.page?.about ?? {},
          JSON.stringify(member.page?.focusAreas ?? []),
          JSON.stringify(member.page?.career ?? []),
          member.page === undefined ? 0 : 1,
          member.page?.agreed === true ? 1 : null,
        ],
      );
      for (const consent of member.consents) {
        await client.query(
          `INSERT INTO staff_consents
             (id, staff_member_id, type, text_version, given_at, withdrawn_at)
           VALUES ($1, $2, $3::staff_consent_type, $4, $5, $6) ON CONFLICT DO NOTHING`,
          [
            consent.id,
            member.id,
            consent.type,
            PUBLIC_PROFILE_CONSENT_VERSION,
            consent.givenAt,
            consent.withdrawnAt ?? null,
          ],
        );
      }
    }
    for (const rule of data.availabilityRules) {
      await client.query(
        `INSERT INTO availability_rules
           (id, provider_id, weekday, start_minute, end_minute, slot_minutes, valid_from)
         VALUES ($1, $2, $3, $4, $5, $6, '2026-01-01') ON CONFLICT DO NOTHING`,
        [
          rule.id,
          rule.providerId,
          rule.weekday,
          rule.startMinute,
          rule.endMinute,
          rule.slotMinutes,
        ],
      );
      for (const serviceId of rule.serviceIds) {
        await client.query(
          `INSERT INTO availability_rule_services (rule_id, service_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [rule.id, serviceId],
        );
      }
    }
    for (const row of data.availabilityExceptions) {
      await client.query(
        `INSERT INTO availability_exceptions (id, provider_id, starts_at, ends_at, reason)
         VALUES ($1, $2, $3, $4, $5::availability_exception_reason) ON CONFLICT DO NOTHING`,
        [row.id, row.providerId, row.startsAt, row.endsAt, row.reason],
      );
    }
    for (const row of data.slots) {
      await client.query(
        `INSERT INTO slots (id, provider_id, starts_at, ends_at, status)
         VALUES ($1, $2, $3, $4, $5::slot_status) ON CONFLICT DO NOTHING`,
        [row.id, row.providerId, row.startsAt, row.endsAt, row.status],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}
