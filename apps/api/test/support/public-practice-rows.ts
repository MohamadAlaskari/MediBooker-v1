import type { StaffMember } from '../../src/generated/practice/client.js';
import type { PublicPracticeRows } from '../../src/modules/public-practice/public-practice.mapper.js';

const AT = new Date('2026-10-01T08:00:00.000Z');

/** A synthetic doctor who agreed to the page about her as it is. */
export const SARA: StaffMember = {
  id: '00000000-0000-4000-8400-000000000001',
  title: 'د.',
  firstName: 'سارة',
  lastName: 'الحربي',
  position: { ar: 'طبيبة أسرة', en: 'Family doctor' },
  isProvider: true,
  specialty: { ar: 'طب الأسرة', en: 'Family medicine' },
  languages: ['ar', 'en'],
  about: { ar: 'أهلًا بكم في عيادتي.', en: 'Welcome to my practice.' },
  focusAreas: [{ ar: 'متابعة السكري', en: 'Diabetes care' }],
  career: [{ period: '2012 – 2018', title: { ar: 'طبيبة مقيمة', en: 'Resident' } }],
  pageRevision: 2,
  pageAgreedRevision: 2,
  hiddenAt: null,
  createdAt: AT,
  updatedAt: AT,
};

/** A synthetic practice as the service reads it: Sunday to Thursday, 09:00 to 13:00, in Riyadh. */
export function publicPracticeRows(
  overrides: Partial<PublicPracticeRows> = {},
): PublicPracticeRows {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    slug: 'al-noor',
    name: { ar: 'مركز النور', en: 'Al Noor Centre' },
    settings: {
      id: 1,
      timeZone: 'Asia/Riyadh',
      defaultLocale: 'ar',
      supportedLocales: ['ar', 'en'],
      weekStart: 7,
      weekendDays: [5, 6],
      numberingSystem: 'latn',
      hourCycle: 'h12',
      phone: '+966 11 000 0000',
      email: 'info@al-noor.example',
      address: { ar: 'الرياض', en: 'Riyadh' },
      maxFutureAppointmentsPerPatient: 2,
      minLeadTimeMinutes: 120,
      maxHorizonDays: 90,
      cancellationDeadlineHours: 24,
      reminderHoursBefore: 24,
      insuranceTypes: ['PUBLIC', 'PRIVATE', 'SELF_PAY'],
      insuranceProviderTypes: ['PUBLIC', 'PRIVATE'],
      insuranceNumberTypes: ['PUBLIC', 'PRIVATE'],
      updatedAt: AT,
    },
    page: {
      id: 1,
      tagline: { ar: 'رعاية للعائلة', en: 'Care for the family' },
      about: { ar: 'عن المركز', en: 'About the centre' },
      highlights: [
        {
          icon: 'users',
          title: { ar: 'للعائلة كلها', en: 'For the whole family' },
          text: { ar: 'للكبار والأطفال', en: 'Adults and children' },
        },
      ],
      directions: { ar: 'موقف مجاني', en: 'Free parking' },
      visitNotes: [
        {
          icon: 'car',
          title: { ar: 'موقف خلف المبنى', en: 'Parking behind the building' },
          text: {},
        },
      ],
      showServices: true,
      showTeam: true,
      showOpeningHours: true,
      showDirections: true,
      legalNoticeUrl: 'https://al-noor.example/legal',
      privacyPolicyUrl: null,
      updatedAt: AT,
    },
    theme: {
      id: 1,
      preset: 'TEAL',
      customColor: null,
      scale: [],
      adjusted: false,
      initials: 'من',
      updatedAt: AT,
    },
    openingHours: [7, 1, 2, 3, 4].map((weekday) => ({
      id: `00000000-0000-4000-8200-00000000000${String(weekday)}`,
      weekday,
      opensAt: 540,
      closesAt: 780,
    })),
    specialDays: [
      {
        id: '00000000-0000-4000-8300-000000000001',
        date: new Date('2026-11-19T00:00:00.000Z'),
        closed: true,
        opensAt: null,
        closesAt: null,
        label: { ar: 'تدريب الفريق', en: 'Team training' },
      },
    ],
    services: [
      {
        id: '00000000-0000-4000-8100-000000000001',
        name: { ar: 'استشارة', en: 'Consultation' },
        description: { ar: 'فحص عام', en: 'A general examination' },
        icon: 'heart-pulse',
        durationMinutes: 20,
        bufferMinutes: 0,
        referralRequired: true,
        isBookableOnline: true,
        allowedInsuranceTypes: ['SELF_PAY'],
        active: true,
        sortOrder: 1,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    team: [SARA],
    receptionTeam: true,
    ...overrides,
  };
}

/** Every key of a JSON value, at any depth, with its path: `team[].firstName`. */
export function keyPathsOf(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) {
    const items = value as readonly unknown[];
    return [...new Set(items.flatMap((item) => keyPathsOf(item, `${path}[]`)))].sort();
  }
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value)
    .flatMap(([key, child]) => {
      const childPath = path === '' ? key : `${path}.${key}`;
      return [childPath, ...keyPathsOf(child, childPath)];
    })
    .sort();
}

/** The allowlist of the public response (BR-22, BR-24): a new key is a reviewed change. */
export const PUBLIC_PRACTICE_KEY_PATHS = [
  'about',
  'address',
  'cancellationDeadlineHours',
  'defaultLocale',
  'directions',
  'email',
  'highlights',
  'highlights[].icon',
  'highlights[].text',
  'highlights[].title',
  'hourCycle',
  'id',
  'insuranceNumberTypes',
  'insuranceProviderTypes',
  'insuranceTypes',
  'legalNoticeUrl',
  'locale',
  'name',
  'nextChangeAt',
  'numberingSystem',
  'openNow',
  'openingHours',
  'openingHours[].closesAt',
  'openingHours[].opensAt',
  'openingHours[].weekday',
  'phone',
  'privacyPolicyUrl',
  'receptionTeam',
  'services',
  'services[].description',
  'services[].durationMinutes',
  'services[].icon',
  'services[].id',
  'services[].name',
  'services[].referralRequired',
  'slug',
  'specialDays',
  'specialDays[].closed',
  'specialDays[].closesAt',
  'specialDays[].date',
  'specialDays[].label',
  'specialDays[].opensAt',
  'supportedLocales',
  'tagline',
  'team',
  'team[].firstName',
  'team[].hasPage',
  'team[].id',
  'team[].isProvider',
  'team[].languages',
  'team[].lastName',
  'team[].photoUrl',
  'team[].position',
  'team[].specialty',
  'team[].title',
  'theme',
  'theme.adjusted',
  'theme.customColor',
  'theme.initials',
  'theme.logoUrl',
  'theme.preset',
  'theme.scale',
  'timeZone',
  'today',
  'visitNotes',
  'visitNotes[].icon',
  'visitNotes[].text',
  'visitNotes[].title',
  'weekStart',
  'weekendDays',
];

/** The allowlist of the page about a doctor (BR-24): a new key is a reviewed change. */
export const PUBLIC_DOCTOR_KEY_PATHS = [
  'about',
  'career',
  'career[].period',
  'career[].title',
  'firstName',
  'focusAreas',
  'id',
  'languages',
  'lastName',
  'locale',
  'position',
  'specialty',
  'title',
];
