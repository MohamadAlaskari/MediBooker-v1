import { ClsServiceManager } from 'nestjs-cls';
import { vi } from 'vitest';
import type { RequestContext } from '../../src/common/context/request-context.js';
import type { PracticeAudit } from '../../src/common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../src/common/tenancy/practice-transactional.adapter.js';
import type { PracticeListingSettings } from '../../src/modules/practice-settings/practice-listing.js';

export const cls = ClsServiceManager.getClsService<RequestContext>();
export const ACTOR = {
  userId: '00000000-0000-4000-8000-000000000001',
  sessionId: 's',
  amr: ['pwd', 'otp'],
};

export const SETTINGS_ROW = {
  id: 1,
  timeZone: 'Asia/Riyadh',
  defaultLocale: 'ar',
  supportedLocales: ['en', 'ar'],
  weekStart: 7,
  weekendDays: [5, 6],
  numberingSystem: 'latn',
  hourCycle: 'h23',
  phone: '+966 11 000 0000',
  email: 'info@al-noor.example',
  address: { ar: 'الرياض', en: 'Riyadh' },
  maxFutureAppointmentsPerPatient: 2,
  minLeadTimeMinutes: 120,
  maxHorizonDays: 90,
  cancellationDeadlineHours: 24,
};

export const PAGE_ROW = {
  tagline: { ar: 'رعاية للعائلة' },
  about: { ar: 'عن العيادة', en: 'About us' },
  highlights: [{ icon: 'users', title: { ar: 'للعائلة كلها' }, text: { ar: 'للكبار والأطفال' } }],
  directions: { en: 'Free parking' },
  visitNotes: [],
  showServices: true,
  showOpeningHours: true,
  showTeam: true,
  showDirections: true,
  privacyPolicyUrl: 'https://al-noor.example/privacy',
  legalNoticeUrl: null,
};

export const THEME_ROW = {
  preset: 'TEAL',
  customColor: null,
  scale: [],
  adjusted: false,
  initials: null,
};

/** The practice's rows, its audit log and its entry in the registry, without a database. */
export function settingsWorld({
  market = 'SA',
  published = false,
  page = PAGE_ROW,
}: { market?: string; published?: boolean; page?: object } = {}) {
  const order: string[] = [];
  const db = {
    $queryRaw: vi.fn((parts: TemplateStringsArray) => {
      order.push(`lock ${/FROM (\w+)/u.exec(parts.join('?'))?.[1] ?? ''}`);
      return Promise.resolve([]);
    }),
    practiceSettings: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(SETTINGS_ROW),
      update: vi.fn().mockResolvedValue({ id: 1 }),
    },
    practicePage: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(page),
      update: vi.fn().mockResolvedValue({ id: 1 }),
    },
    practiceTheme: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(THEME_ROW),
      update: vi.fn().mockResolvedValue({ id: 1 }),
    },
  };
  const txHost = {
    tx: db,
    withTransaction: async <T>(work: () => Promise<T>): Promise<T> => {
      order.push('begin');
      const result = await work();
      order.push('commit');
      return result;
    },
  } as unknown as PracticeTransactionHost;
  const audit = {
    record: vi.fn(() => {
      order.push('audit');
      return Promise.resolve();
    }),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const listing = {
    read: vi.fn().mockResolvedValue({
      name: { ar: 'عيادة النور', en: 'Al Noor' },
      published,
      slug: 'al-noor',
    }),
    rename: vi.fn(() => {
      order.push('rename');
      return Promise.resolve();
    }),
    setPublished: vi.fn((_user: string, _practice: string, wanted: boolean) => {
      order.push('publication');
      return Promise.resolve(wanted !== published);
    }),
  };
  const inPractice = <T>(work: () => Promise<T>) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market, routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: 'membership',
          role: 'STAFF',
          managesPractice: true,
          providerId: null,
          support: null,
        },
      });
      return work();
    });
  return {
    db,
    txHost,
    audit,
    listing,
    order,
    inPractice,
    asAudit: audit as unknown as PracticeAudit,
    asListing: listing as unknown as PracticeListingSettings,
  };
}

/** What one update of a singleton row wrote. */
export function writtenBy(update: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const [call] = update.mock.calls as [{ readonly data: Record<string, unknown> }][];
  if (call === undefined) throw new Error('nothing was written');
  return call[0].data;
}
