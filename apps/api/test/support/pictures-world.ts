import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { ClsServiceManager } from 'nestjs-cls';
import { vi } from 'vitest';
import type { RequestContext } from '../../src/common/context/request-context.js';
import type { IntegrationRelay } from '../../src/common/tenancy/integration-relay.js';
import type { PracticeAudit } from '../../src/common/tenancy/practice-audit.js';
import type { StaffMembership } from '../../src/common/tenancy/practice-context.js';
import type { PracticeTransactionHost } from '../../src/common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../src/common/time/fixed-clock.js';
import type { PictureKind } from '../../src/modules/pictures/domain/picture.rules.js';
import type { PictureEncoder } from '../../src/modules/pictures/picture-encoder.js';
import { PictureIntake } from '../../src/modules/pictures/picture-intake.js';
import { PictureStore } from '../../src/modules/pictures/picture-store.js';
import { ObjectKey } from '../../src/modules/storage/object-key.js';
import type { ObjectStorage } from '../../src/modules/storage/object-storage.js';
import { fakePinoLogger } from './fake-pino-logger.js';
import { InMemoryObjectStorage } from './in-memory-object-storage.js';

export const cls = ClsServiceManager.getClsService<RequestContext>();
export const NOW = Temporal.Instant.from('2026-12-29T10:00:00Z');
export const PRACTICE = '0a1b2c3d-0000-4000-8000-000000000001';
export const LINA = '70000000-0000-4000-8000-000000000001';
export const OMAR = '70000000-0000-4000-8000-000000000002';
export const MANAGER = {
  membershipId: '00000000-0000-4000-8000-000000000001',
  role: 'STAFF',
  managesPractice: true,
  providerId: null,
  support: null,
} as const satisfies StaffMembership;
/** The account that is Dr. Lina. */
export const DOCTOR = {
  membershipId: '00000000-0000-4000-8000-000000000002',
  role: 'DOCTOR',
  managesPractice: false,
  providerId: LINA,
  support: null,
} as const satisfies StaffMembership;
export const RECEPTION = {
  membershipId: '00000000-0000-4000-8000-000000000003',
  role: 'STAFF',
  managesPractice: false,
  providerId: null,
  support: null,
} as const satisfies StaffMembership;

export interface PictureRow {
  id: string;
  kind: PictureKind;
  staffMemberId: string | null;
  alt: Record<string, string>;
  sortOrder: number;
  width: number;
  height: number;
  widths: number[];
  createdAt: Date;
  storedAt: Date | null;
  removedAt: Date | null;
}

interface ConsentRow {
  id: string;
  staffMemberId: string;
  type: 'PHOTO' | 'PUBLIC_PROFILE';
  pictureId: string | null;
  textVersion: string;
  givenById?: string | null;
  withdrawnAt: Date | null;
}

type Where = Readonly<Record<string, unknown>>;

/** The few filters of Prisma that the pictures use: a value, `not: null`, `lt` and `has`. */
function matches(row: object, where: Where): boolean {
  return Object.entries(where).every(([field, wanted]) => {
    const value = (row as Where)[field];
    if (typeof wanted !== 'object' || wanted === null) return value === wanted;
    if ('not' in wanted) return value !== wanted.not;
    if ('lt' in wanted) return value instanceof Date && value < (wanted.lt as Date);
    if ('has' in wanted) return Array.isArray(value) && value.includes(wanted.has);
    throw new Error(`no filter ${JSON.stringify(wanted)} here`);
  });
}

/** A table in memory. Rows are copied on their way out, as from a database. */
function tableOf<Row extends { id: string }>(rows: Row[], complete: (data: object) => Row) {
  const found = (where: Where): Row[] => rows.filter((row) => matches(row, where));
  return {
    create: vi.fn(({ data }: { data: object }) => {
      const row = complete(data);
      rows.push(row);
      return Promise.resolve({ ...row });
    }),
    findFirst: vi.fn(({ where }: { where: Where }) => {
      const [row] = found(where);
      return Promise.resolve(row === undefined ? null : { ...row });
    }),
    findMany: vi.fn(({ where }: { where: Where }) =>
      Promise.resolve(found(where).map((row) => ({ ...row }))),
    ),
    count: vi.fn(({ where }: { where: Where }) => Promise.resolve(found(where).length)),
    update: vi.fn(({ where, data }: { where: Where; data: object }) => {
      const [row] = found(where);
      if (row === undefined) return Promise.reject(new Error('P2025'));
      return Promise.resolve({ ...Object.assign(row, data) });
    }),
    updateMany: vi.fn(({ where, data }: { where: Where; data: object }) => {
      const changed = found(where);
      for (const row of changed) Object.assign(row, data);
      return Promise.resolve({ count: changed.length });
    }),
    deleteMany: vi.fn(({ where }: { where: Where }) => {
      const gone = new Set(found(where));
      rows.splice(0, rows.length, ...rows.filter((row) => !gone.has(row)));
      return Promise.resolve({ count: gone.size });
    }),
  };
}

let nextId = 0;
export function newId(): string {
  nextId += 1;
  return `90000000-0000-4000-8000-${String(nextId).padStart(12, '0')}`;
}

/** The body of an upload, which the encoder of this world does not look at. */
export function uploadOf(bytes = 'a picture'): IncomingMessage {
  return Object.assign(Readable.from([Buffer.from(bytes)]), {
    headers: {},
  }) as unknown as IncomingMessage;
}

/**
 * A practice with pictures, without a database and without an encoder: its rows and its files in
 * memory, Dr. Lina with an account and Dr. Omar without. `order` says what came after what.
 */
export function picturesWorld({
  storage,
}: { readonly storage?: (clock: FixedClock) => ObjectStorage } = {}) {
  const clock = new FixedClock(NOW);
  const files = storage?.(clock) ?? new InMemoryObjectStorage(clock);
  const order: string[] = [];
  const pictures: PictureRow[] = [];
  const consents: ConsentRow[] = [];
  /** What a lock of a row reads, for a test to change: as if somebody did meanwhile. */
  const members = {
    managing: true,
    doctor: LINA as string | null,
    active: true,
    linaStatus: 'ACTIVE',
  };
  const doctors = new Set([LINA, OMAR]);
  const page = { showTeam: true };

  const pictureTable = tableOf<PictureRow>(pictures, (data) => ({
    id: newId(),
    kind: 'GALLERY',
    staffMemberId: null,
    alt: {},
    sortOrder: 0,
    width: 0,
    height: 0,
    widths: [],
    createdAt: new Date(NOW.epochMilliseconds),
    storedAt: null,
    removedAt: null,
    ...data,
  }));
  const consentTable = tableOf<ConsentRow>(consents, (data) => ({
    id: newId(),
    staffMemberId: LINA,
    type: 'PHOTO',
    pictureId: null,
    textVersion: '',
    withdrawnAt: null,
    ...data,
  }));
  const isLive = (row: PictureRow): boolean => row.storedAt !== null && row.removedAt === null;

  const db = {
    $queryRaw: vi.fn((parts: TemplateStringsArray, ...values: unknown[]) => {
      const sql = parts.join('?');
      order.push(`lock ${/FROM (\w+)/u.exec(sql)?.[1] ?? ''}`);
      if (sql.includes('manages_practice')) {
        return Promise.resolve([{ manages_practice: members.managing, active: members.active }]);
      }
      if (sql.includes('FROM memberships')) {
        return Promise.resolve([{ doctor: members.doctor, active: members.active }]);
      }
      if (sql.includes('FROM staff_members')) {
        const id = String(values[0]);
        return Promise.resolve(doctors.has(id) ? [{ id }] : []);
      }
      return Promise.resolve([]);
    }),
    practiceSettings: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ supportedLocales: ['en', 'ar'], defaultLocale: 'ar' }),
    },
    practicePage: { findUniqueOrThrow: vi.fn(() => Promise.resolve(page)) },
    picture: {
      ...pictureTable,
      // As the database orders the page.
      findMany: vi.fn(async (query: { where: Where }) =>
        (await pictureTable.findMany(query)).sort((a, b) => a.sortOrder - b.sortOrder),
      ),
      aggregate: vi.fn(({ where }: { where: Where }) => {
        const places = pictures.filter((row) => matches(row, where)).map((row) => row.sortOrder);
        const last = places.length === 0 ? null : Math.max(...places);
        return Promise.resolve({ _max: { sortOrder: last } });
      }),
    },
    staffConsent: {
      ...consentTable,
      // With the doctor's own rows left out, which `PUBLIC_PROVIDER` filters: see picture-reading.
      findFirst: vi.fn(({ where: { staffMember, ...where } }: { where: Where }) => {
        const isListed = consents.some(
          ({ type, withdrawnAt }) => type === 'PUBLIC_PROFILE' && withdrawnAt === null,
        );
        if (staffMember !== undefined && !isListed) return Promise.resolve(null);
        return consentTable.findFirst({ where });
      }),
    },
    staffMember: {
      findFirst: vi.fn(({ where }: { where: { id: string } }) => {
        if (!doctors.has(where.id)) return Promise.resolve(null);
        const membership = where.id === LINA ? { status: members.linaStatus } : null;
        return Promise.resolve({ membership });
      }),
      findUniqueOrThrow: vi.fn(({ where: { id } }: { where: { id: string } }) =>
        Promise.resolve({
          pictures: pictures.filter((row) => row.staffMemberId === id && isLive(row)),
          consents: consents.filter(
            (row) => row.staffMemberId === id && row.type === 'PHOTO' && row.withdrawnAt === null,
          ),
        }),
      ),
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
    record: vi
      .fn<(entry: { readonly action: string; readonly subjectId: string }) => Promise<void>>()
      .mockResolvedValue(undefined),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const relay = {
    recordRevocation: vi.fn().mockResolvedValue(9n),
    journalNow: vi.fn(() => {
      order.push('journal');
      return Promise.resolve();
    }),
  };
  const encode = vi.fn((kind: PictureKind) =>
    Promise.resolve({
      width: 512,
      height: kind === 'DOCTOR_PHOTO' ? 512 : 256,
      files: [96, 512].map((width) => ({ width, bytes: Buffer.from(`${kind} ${String(width)}`) })),
    }),
  );
  const { logger, calls: logged } = fakePinoLogger();
  const store = new PictureStore(txHost, files, clock, logger);
  const intake = new PictureIntake(store, { encode } as unknown as PictureEncoder);

  /** A picture that is there already, with its files. */
  const existing = async (row: Partial<PictureRow> = {}): Promise<PictureRow> => {
    const picture: PictureRow = {
      id: newId(),
      kind: 'GALLERY',
      staffMemberId: null,
      alt: {},
      sortOrder: pictures.length,
      width: 512,
      height: 256,
      widths: [96, 512],
      createdAt: new Date(NOW.epochMilliseconds),
      storedAt: new Date(NOW.epochMilliseconds),
      removedAt: null,
      ...row,
    };
    pictures.push(picture);
    for (const width of picture.widths) {
      const key = ObjectKey.of(PRACTICE, `pictures/${picture.id}/${String(width)}`);
      await files.put(key, Buffer.from(`file ${String(width)}`), 'image/webp');
    }
    return picture;
  };

  return {
    clock,
    db,
    txHost,
    audit,
    relay,
    encode,
    files,
    store,
    intake,
    logged,
    order,
    pictures,
    consents,
    members,
    page,
    existing,
    asAudit: audit as unknown as PracticeAudit,
    asRelay: relay as unknown as IntegrationRelay,
    actions: (): string[] => audit.record.mock.calls.map(([entry]) => entry.action),
    /** The pictures of this kind that somebody may see. */
    live: (kind: PictureKind): PictureRow[] =>
      pictures.filter((row) => row.kind === kind && isLive(row)),
    /** Which files of a picture the storage has. */
    filesOf: async ({
      id,
      widths,
    }: {
      id: string;
      widths: readonly number[];
    }): Promise<number[]> => {
      const there = await Promise.all(
        widths.map((width) =>
          files.head(ObjectKey.of(PRACTICE, `pictures/${id}/${String(width)}`)),
        ),
      );
      return widths.filter((_, index) => there[index] !== undefined);
    },
    inPractice: <T>(work: () => Promise<T>, staff: StaffMembership = MANAGER) =>
      cls.run(() => {
        cls.set('practice', {
          practice: { id: PRACTICE, market: 'SA', routeVersion: 1, schemaVersion: 'v' },
          lease: {} as never,
          staff,
        });
        return work();
      }),
  };
}
