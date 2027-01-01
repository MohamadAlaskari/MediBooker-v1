import { ForbiddenException } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import type { DoctorPageInputDto } from './doctor-page.dto.js';
import { DoctorPages, PAGE_AUDIT } from './doctor-pages.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const MEMBER = '00000000-0000-4000-8000-000000000001';
const LINA = '70000000-0000-4000-8000-000000000001';
const UNKNOWN = '70000000-0000-4000-8000-0000000000ff';
const ACTOR = { userId: `user-${MEMBER}`, sessionId: 's', amr: ['pwd', 'otp'] };

const PAGE = {
  revision: 1,
  about: { en: 'Welcome to my practice.' },
  focusAreas: [{ en: 'Diabetes care' }],
  career: [{ period: '2019', title: { en: 'Family doctor' } }],
} satisfies DoctorPageInputDto;

function setUp({
  writer = { doctor: null, manages: true, active: true },
  consented = true,
  stored = {},
}: {
  readonly writer?: { doctor: string | null; manages: boolean; active: boolean } | null;
  readonly consented?: boolean;
  /** The page as it is stored, besides one text its doctor agreed to. */
  readonly stored?: Record<string, unknown>;
} = {}) {
  let row: Record<string, unknown> & { pageRevision: number; pageAgreedRevision: number | null } = {
    about: { en: 'Before' },
    focusAreas: [],
    career: [],
    pageRevision: 1,
    pageAgreedRevision: 1,
    ...stored,
  };
  const locks: string[] = [];
  const practiceDb = {
    $queryRaw: vi.fn((strings: TemplateStringsArray) => {
      const ofMember = strings.join('?').includes('FOR SHARE');
      locks.push(ofMember ? 'membership' : 'doctor');
      return Promise.resolve(ofMember && writer !== null ? [writer] : []);
    }),
    practiceSettings: { findUniqueOrThrow: vi.fn().mockResolvedValue({ defaultLocale: 'en' }) },
    staffMember: {
      findFirst: vi.fn(({ where }: { where: { id: string; isProvider: boolean } }) =>
        Promise.resolve(
          where.id === LINA && where.isProvider
            ? { ...row, consents: consented ? [{ id: 'consent-1' }] : [] }
            : null,
        ),
      ),
      update: vi.fn(({ data }: { data: Partial<typeof row> }) => {
        row = { ...row, ...data };
        return Promise.resolve(row);
      }),
    },
  };
  const audit = {
    record: vi.fn().mockResolvedValue(undefined),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const pages = new DoctorPages(
    {
      tx: practiceDb,
      withTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
    } as unknown as PracticeTransactionHost,
    cls,
    audit as unknown as PracticeAudit,
  );
  const inPractice = <T>(work: () => Promise<T>, asStaff = true): Promise<T> =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        ...(asStaff
          ? {
              staff: {
                membershipId: MEMBER,
                role: 'STAFF' as const,
                managesPractice: true,
                providerId: null,
                support: null,
              },
            }
          : {}),
      });
      return work();
    });
  return { pages, practiceDb, audit, locks, inPractice, agreed: () => row.pageAgreedRevision };
}

describe('DoctorPages (M01 part 2, BR-24)', () => {
  it('reads the page of a doctor with its revision and whether the doctor agreed to it', async () => {
    const { pages } = setUp();
    await expect(pages.read(LINA)).resolves.toEqual({
      about: { en: 'Before' },
      focusAreas: [],
      career: [],
      revision: 1,
      state: 'AGREED',
    });
    await expect(pages.read(UNKNOWN)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(pages.read('no-id')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('BR-24 what practice management writes waits for the doctor', async () => {
    const { pages, audit, locks, inPractice } = setUp();
    await expect(inPractice(() => pages.write(ACTOR, LINA, PAGE, '203.0.113.9'))).resolves.toEqual({
      ...PAGE,
      revision: 2,
      state: 'WAITING',
    });
    expect(locks).toEqual(['membership', 'doctor']);
    expect(audit.record).toHaveBeenCalledExactlyOnceWith({
      userId: ACTOR.userId,
      action: PAGE_AUDIT.update,
      subjectId: LINA,
      ipHash: 'ip-hash',
    });
  });

  it('what the doctor writes is agreed to, also through the team page', async () => {
    const writer = { doctor: LINA, manages: true, active: true };
    for (const write of [
      (pages: DoctorPages) => pages.writeOwn(ACTOR, PAGE, undefined),
      (pages: DoctorPages) => pages.write(ACTOR, LINA, PAGE, undefined),
    ]) {
      const { pages, inPractice } = setUp({ writer });
      await expect(inPractice(() => write(pages))).resolves.toMatchObject({
        revision: 2,
        state: 'AGREED',
      });
    }
  });

  it('BR-24 a change of one’s own agrees to no words of somebody else that wait', async () => {
    const writer = { doctor: LINA, manages: false, active: true };
    // Practice management wrote both languages; the doctor corrects a word in one of them.
    const stored = { about: { ar: 'أهلًا', en: 'Words of management' }, pageAgreedRevision: null };
    const { pages, inPractice, agreed } = setUp({ writer, stored });
    const changed = {
      revision: 1,
      about: { ar: 'أهلًا بكم', en: 'Words of management' },
      focusAreas: [],
      career: [],
    };
    await expect(
      inPractice(() => pages.writeOwn(ACTOR, changed, undefined)),
    ).resolves.toMatchObject({ revision: 2, state: 'WAITING' });
    expect(agreed()).toBeNull();
  });

  it('agrees to no page without a word, and to the first ones of one’s own', async () => {
    const writer = { doctor: LINA, manages: false, active: true };
    const { pages, inPractice, agreed } = setUp({ writer });
    const empty = { about: {}, focusAreas: [], career: [] };
    await expect(
      inPractice(() => pages.writeOwn(ACTOR, { ...empty, revision: 1 }, undefined)),
    ).resolves.toEqual({ ...empty, revision: 2, state: 'NONE' });
    expect(agreed()).toBeNull();
    await expect(
      inPractice(() => pages.writeOwn(ACTOR, { ...PAGE, revision: 2 }, undefined)),
    ).resolves.toMatchObject({ revision: 3, state: 'AGREED' });
  });

  it('agrees to nothing for a doctor who has not consented to the current text', async () => {
    const { pages, inPractice } = setUp({
      writer: { doctor: LINA, manages: false, active: true },
      consented: false,
    });
    await expect(inPractice(() => pages.writeOwn(ACTOR, PAGE, undefined))).resolves.toMatchObject({
      revision: 2,
      state: 'WAITING',
    });
  });

  it('keeps the revision, and with it the agreement, when nothing changed', async () => {
    const { pages, practiceDb, audit, inPractice } = setUp();
    const same = { revision: 1, about: { en: ' Before ' }, focusAreas: [], career: [] };
    await expect(
      inPractice(() => pages.write(ACTOR, LINA, same, undefined)),
    ).resolves.toMatchObject({ revision: 1, state: 'AGREED' });
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('refuses a change made from an older revision', async () => {
    const { pages, practiceDb, inPractice } = setUp();
    await expect(
      inPractice(() => pages.write(ACTOR, LINA, { ...PAGE, revision: 0 }, undefined)),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
  });

  it('names the fields it refuses, before it locks anything', async () => {
    const { pages, locks, inPractice } = setUp();
    await expect(
      inPractice(() => pages.write(ACTOR, LINA, { ...PAGE, focusAreas: [{ ar: 'أ' }] }, undefined)),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [expect.objectContaining({ field: 'focusAreas[0].en', code: 'REQUIRED' })],
    });
    expect(locks).toEqual([]);
  });

  it('lets nobody write who may not as it is now', async () => {
    for (const writer of [
      null,
      { doctor: LINA, manages: true, active: false },
      { doctor: LINA, manages: false, active: true },
    ]) {
      const { pages, practiceDb, inPractice } = setUp({ writer });
      await expect(
        inPractice(() => pages.write(ACTOR, LINA, PAGE, undefined)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
    }
  });

  it('answers 404 for no doctor, an unknown one and a request outside the team', async () => {
    const { pages, inPractice } = setUp();
    for (const refused of [
      inPractice(() => pages.writeOwn(ACTOR, PAGE, undefined)),
      inPractice(() => pages.write(ACTOR, UNKNOWN, PAGE, undefined)),
      inPractice(() => pages.write(ACTOR, 'no-id', PAGE, undefined)),
      inPractice(() => pages.write(ACTOR, LINA, PAGE, undefined), false),
    ]) {
      await expect(refused).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
  });
});
