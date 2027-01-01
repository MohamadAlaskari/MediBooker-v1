import { ForbiddenException } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import { MAX_DOCTOR_PROFILES } from './domain/doctor-profile.rules.js';
import type { PictureColumns } from '../pictures/picture.dto.js';
import type { ObjectStorage } from '../storage/object-storage.js';
import { CONSENT_END_AUDIT } from './consent-end.js';
import { DoctorProfiles, PROFILE_AUDIT } from './doctor-profiles.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const NOW = Temporal.Instant.from('2026-11-29T10:00:00Z');
const MANAGER = '00000000-0000-4000-8000-000000000001';
const LINA = '70000000-0000-4000-8000-000000000001';
const OMAR = '70000000-0000-4000-8000-000000000002';
const NEW_DOCTOR = '70000000-0000-4000-8000-000000000003';
const UNKNOWN = '70000000-0000-4000-8000-0000000000ff';
const ACTOR = { userId: `user-${MANAGER}`, sessionId: 's', amr: ['pwd', 'otp'] };
const PHOTO = { id: 'photo-lina', width: 512, height: 512, widths: [96, 256, 512] };

interface Doctor {
  readonly id: string;
  title: string | null;
  firstName: string;
  lastName: string;
  specialty: unknown;
  languages: string[];
  hiddenAt: Date | null;
  readonly membership: { readonly id: string; readonly status: string } | null;
  consents: { readonly type: string; readonly pictureId: string | null }[];
  readonly pictures: readonly PictureColumns[];
  /** The page about the doctor (doctor-pages.service.ts). */
  about?: unknown;
  focusAreas?: unknown;
  career?: unknown;
  pageRevision?: number;
  pageAgreedRevision?: number | null;
}

interface Change {
  readonly where: { readonly id: string };
  readonly data: Partial<Omit<Doctor, 'pageRevision'>> & {
    readonly pageRevision?: { readonly increment: number };
  };
}

function setUp({
  managing = true,
  count,
}: { readonly managing?: boolean; readonly count?: number } = {}) {
  const doctors: Doctor[] = [
    {
      id: LINA,
      title: 'Dr.',
      firstName: 'Lina',
      lastName: 'Example',
      specialty: { ar: 'طب عام', en: 'General practice', fr: 42 },
      languages: ['ar', 'en'],
      hiddenAt: null,
      membership: { id: 'membership-lina', status: 'ACTIVE' },
      consents: [
        { type: 'PHOTO', pictureId: PHOTO.id },
        { type: 'PUBLIC_PROFILE', pictureId: null },
      ],
      pictures: [PHOTO],
      about: { en: 'Welcome' },
      pageRevision: 2,
      pageAgreedRevision: 1,
    },
    {
      id: OMAR,
      title: null,
      firstName: 'Omar',
      lastName: 'Example',
      specialty: [],
      languages: [],
      hiddenAt: new Date('2026-11-20T00:00:00Z'),
      membership: { id: 'membership-old', status: 'DISABLED' },
      consents: [],
      pictures: [],
    },
  ];
  const byId = (id: string): Doctor | undefined => doctors.find((doctor) => doctor.id === id);
  const order: string[] = [];
  const practiceDb = {
    $executeRaw: vi.fn(() => {
      order.push('lock');
      return Promise.resolve(0);
    }),
    $queryRaw: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('FOR SHARE')) {
        return Promise.resolve([{ manages_practice: managing, active: true }]);
      }
      const doctor = byId(String(values[0]));
      return Promise.resolve(
        doctor === undefined
          ? []
          : [
              {
                hidden: doctor.hiddenAt !== null,
                title: doctor.title,
                first_name: doctor.firstName,
                last_name: doctor.lastName,
                specialty: doctor.specialty,
              },
            ],
      );
    }),
    practiceSettings: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ supportedLocales: ['ar', 'en'], defaultLocale: 'ar' }),
    },
    staffConsent: {
      updateMany: vi.fn(({ where }: { where: { staffMemberId: string } }) => {
        const doctor = byId(where.staffMemberId);
        const count = doctor?.consents.length ?? 0;
        if (doctor !== undefined) doctor.consents = [];
        return Promise.resolve({ count });
      }),
    },
    staffMember: {
      findMany: vi.fn(() => Promise.resolve(doctors.map((doctor) => ({ ...doctor })))),
      findFirst: vi.fn(({ where }: { where: { id: string } }) => {
        const doctor = byId(where.id);
        return Promise.resolve(doctor === undefined ? null : { ...doctor });
      }),
      count: vi.fn(() => {
        order.push('count');
        return Promise.resolve(count ?? doctors.length);
      }),
      // A new profile is shown until hidden: the database default of hidden_at.
      create: vi.fn(
        ({
          data,
        }: {
          data: Omit<Doctor, 'id' | 'membership' | 'consents' | 'pictures' | 'hiddenAt'>;
        }) => {
          doctors.push({
            id: NEW_DOCTOR,
            ...data,
            hiddenAt: null,
            membership: null,
            consents: [],
            pictures: [],
          });
          return Promise.resolve({ id: NEW_DOCTOR });
        },
      ),
      update: vi.fn(({ where, data: { pageRevision: step, ...data } }: Change) => {
        const doctor = byId(where.id);
        if (doctor === undefined) return Promise.resolve(undefined);
        Object.assign(doctor, data);
        if (step !== undefined) doctor.pageRevision = (doctor.pageRevision ?? 0) + step.increment;
        return Promise.resolve(doctor);
      }),
      updateMany: vi.fn(({ where, data }: Change) => {
        Object.assign(byId(where.id) ?? {}, data);
        return Promise.resolve({ count: 1 });
      }),
    },
  };
  const relay = {
    recordRevocation: vi.fn().mockResolvedValue(9n),
    journalNow: vi.fn().mockResolvedValue(undefined),
  };
  const audit = {
    record: vi
      .fn<(entry: { readonly action: string; readonly subjectId: string }) => Promise<void>>()
      .mockResolvedValue(undefined),
    ipHashOf: vi.fn().mockResolvedValue('ip-hash'),
  };
  const txHost = {
    tx: practiceDb,
    withTransaction: <T>(work: () => Promise<T>): Promise<T> => work(),
  } as unknown as PracticeTransactionHost;
  const profiles = new DoctorProfiles(
    txHost,
    cls,
    relay as unknown as IntegrationRelay,
    audit as unknown as PracticeAudit,
    new FixedClock(NOW),
    { configured: true } as ObjectStorage,
  );
  const inPractice = <T>(work: () => Promise<T>) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: MANAGER,
          role: 'STAFF',
          managesPractice: true,
          providerId: null,
          support: null,
        },
      });
      return work();
    });
  const actions = (): string[] => audit.record.mock.calls.map(([entry]) => entry.action);
  return { profiles, doctors, practiceDb, relay, audit, order, inPractice, actions };
}

describe('DoctorProfiles (M03 part 2b)', () => {
  it('lists the doctors with what the page may show, and who decided what', async () => {
    const { profiles, inPractice } = setUp();
    const list = await inPractice(() => profiles.list());
    expect(list.locales).toEqual(['ar', 'en']);
    expect(list.defaultLocale).toBe('ar');
    expect(list.uploads).toBe(true);
    expect(list.doctors).toEqual([
      {
        id: LINA,
        title: 'Dr.',
        firstName: 'Lina',
        lastName: 'Example',
        // A stored value that is no text never reaches an answer.
        specialty: { ar: 'طب عام', en: 'General practice' },
        languages: ['ar', 'en'],
        hidden: false,
        consent: true,
        membershipId: 'membership-lina',
        // Practice management changed it since the doctor agreed.
        page: 'WAITING',
        photo: { state: 'AGREED', picture: PHOTO },
      },
      {
        id: OMAR,
        title: null,
        firstName: 'Omar',
        lastName: 'Example',
        specialty: {},
        languages: [],
        hidden: true,
        consent: false,
        // A deactivated member is no longer this doctor's account.
        membershipId: null,
        page: 'NONE',
        photo: { state: 'NONE', picture: null },
      },
    ]);
  });

  it('adds a doctor under the practice lock, trimmed, audited, and listed by nobody yet', async () => {
    const { profiles, practiceDb, order, inPractice, actions, audit } = setUp();
    const created = await inPractice(() =>
      profiles.create(
        ACTOR,
        {
          title: ' Dr. ',
          firstName: ' Sara ',
          lastName: ' Example ',
          specialty: { en: ' Paediatrics ', ar: '' },
          languages: ['ar', 'en'],
        },
        '203.0.113.9',
      ),
    );
    expect(created).toMatchObject({
      id: NEW_DOCTOR,
      title: 'Dr.',
      firstName: 'Sara',
      lastName: 'Example',
      specialty: { en: 'Paediatrics' },
      languages: ['ar', 'en'],
      hidden: false,
      consent: false,
    });
    expect(practiceDb.staffMember.create.mock.calls[0]?.[0]).toMatchObject({
      data: { isProvider: true },
    });
    expect(order).toEqual(['lock', 'count']);
    expect(actions()).toEqual([PROFILE_AUDIT.create]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: NEW_DOCTOR, ipHash: 'ip-hash' }),
    );
  });

  it('adds a doctor with only a name', async () => {
    const { profiles, inPractice } = setUp();
    const created = await inPractice(() =>
      profiles.create(ACTOR, { firstName: 'Sara', lastName: 'Example' }, undefined),
    );
    expect(created).toMatchObject({ title: null, specialty: {}, languages: [] });
  });

  it('refuses a specialty in a language the practice does not write', async () => {
    const { profiles, practiceDb, inPractice } = setUp();
    const refused = inPractice(() =>
      profiles.create(
        ACTOR,
        { firstName: 'Sara', lastName: 'Example', specialty: { de: 'Kinderheilkunde' } },
        undefined,
      ),
    );
    await expect(refused).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(practiceDb.staffMember.create).not.toHaveBeenCalled();
  });

  it('adds none past the cap', async () => {
    const { profiles, practiceDb, inPractice } = setUp({ count: MAX_DOCTOR_PROFILES });
    const refused = inPractice(() =>
      profiles.create(ACTOR, { firstName: 'Sara', lastName: 'Example' }, undefined),
    );
    await expect(refused).rejects.toMatchObject({ code: 'DOCTOR_LIMIT_REACHED' });
    expect(practiceDb.staffMember.create).not.toHaveBeenCalled();
  });

  it('changes nothing for a caller whose management was taken away meanwhile', async () => {
    const { profiles, practiceDb, inPractice } = setUp({ managing: false });
    await expect(
      inPractice(() => profiles.create(ACTOR, { firstName: 'Sara', lastName: 'X' }, undefined)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      inPractice(() => profiles.update(ACTOR, LINA, { hidden: true }, undefined)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(practiceDb.staffMember.create).not.toHaveBeenCalled();
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is none, or no doctor of the practice', async () => {
    const { profiles, inPractice } = setUp();
    for (const id of ['not-a-uuid', UNKNOWN]) {
      const refused = inPractice(() => profiles.update(ACTOR, id, { firstName: 'X' }, undefined));
      await expect(refused).rejects.toBeInstanceOf(DomainException);
      await expect(refused).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
  });

  it('corrects specialty and languages, audited, and keeps the consent', async () => {
    const { profiles, doctors, relay, inPractice, actions } = setUp();
    const lina = doctors.find(({ id }) => id === LINA);
    if (lina === undefined) throw new Error('fixture without this doctor');
    lina.pageAgreedRevision = 2;
    const changed = await inPractice(() =>
      profiles.update(
        ACTOR,
        LINA,
        {
          title: 'Dr.',
          firstName: 'Lina',
          specialty: { en: 'Family medicine' },
          languages: ['en'],
        },
        undefined,
      ),
    );
    // The page about the doctor stays as agreed: its words are the same.
    expect(changed).toMatchObject({
      specialty: { en: 'Family medicine' },
      consent: true,
      page: 'AGREED',
    });
    expect(lina.pageRevision).toBe(2);
    expect(actions()).toEqual([PROFILE_AUDIT.update]);
    expect(relay.recordRevocation).not.toHaveBeenCalled();
  });

  it('keeps the specialty of a language the practice does not offer now (M01)', async () => {
    const { profiles, doctors, inPractice } = setUp();
    const lina = doctors.find(({ id }) => id === LINA);
    if (lina === undefined) throw new Error('fixture without this doctor');
    lina.specialty = { ar: 'طب عام', de: 'Allgemeinmedizin' };
    await inPractice(() =>
      profiles.update(ACTOR, LINA, { specialty: { en: 'Family medicine' } }, undefined),
    );
    expect(lina.specialty).toEqual({ de: 'Allgemeinmedizin', en: 'Family medicine' });
  });

  it('ends the consent with a change of the name it was given under (BR-24)', async () => {
    const { profiles, doctors, relay, inPractice, actions } = setUp();
    const lina = doctors.find(({ id }) => id === LINA);
    if (lina === undefined) throw new Error('fixture without this doctor');
    lina.pageAgreedRevision = 2;
    const changed = await inPractice(() =>
      profiles.update(
        ACTOR,
        LINA,
        {
          title: null,
          firstName: 'Leena',
          lastName: ' Sample ',
          specialty: { en: 'Family medicine' },
          languages: ['en'],
        },
        undefined,
      ),
    );
    expect(changed).toMatchObject({
      title: null,
      firstName: 'Leena',
      lastName: 'Sample',
      specialty: { en: 'Family medicine' },
      languages: ['en'],
      hidden: false,
      consent: false,
      page: 'WAITING',
    });
    // The yes to the page ended too, and one from a page still open under the old name is none:
    // it names a revision that is over.
    expect(lina).toMatchObject({ pageRevision: 3, pageAgreedRevision: null });
    expect(actions()).toEqual([PROFILE_AUDIT.update, CONSENT_END_AUDIT.name]);
    const taken = { kind: 'CONSENT_WITHDRAWN', subjectId: LINA, occurredAt: NOW.toString() };
    expect(relay.recordRevocation).toHaveBeenCalledWith(taken);
    expect(relay.journalNow).toHaveBeenCalledWith('practice-a', 9n, taken);
  });

  it('hides a profile at once, audited, and journals it for a restore (ADR 0005 §8)', async () => {
    const { profiles, doctors, relay, inPractice, actions } = setUp();
    const hidden = await inPractice(() =>
      profiles.update(ACTOR, LINA, { hidden: true }, undefined),
    );
    expect(hidden.hidden).toBe(true);
    expect(doctors[0]?.hiddenAt).toEqual(new Date(NOW.epochMilliseconds));
    expect(actions()).toEqual([PROFILE_AUDIT.hide]);
    const taken = { kind: 'PROFILE_HIDDEN', subjectId: LINA, occurredAt: NOW.toString() };
    expect(relay.recordRevocation).toHaveBeenCalledWith(taken);
    expect(relay.journalNow).toHaveBeenCalledWith('practice-a', 9n, taken);
  });

  it('shows a hidden profile again, to the person’s own consent, without a journal entry', async () => {
    const { profiles, doctors, relay, inPractice, actions } = setUp();
    const shown = await inPractice(() =>
      profiles.update(ACTOR, OMAR, { hidden: false }, undefined),
    );
    expect(shown.hidden).toBe(false);
    expect(doctors[1]?.hiddenAt).toBeNull();
    expect(actions()).toEqual([PROFILE_AUDIT.show]);
    expect(relay.recordRevocation).not.toHaveBeenCalled();
    expect(relay.journalNow).not.toHaveBeenCalled();
  });

  it('writes nothing when nothing changes', async () => {
    const { profiles, practiceDb, inPractice, actions } = setUp();
    await inPractice(() => profiles.update(ACTOR, LINA, { hidden: false }, undefined));
    await inPractice(() => profiles.update(ACTOR, OMAR, {}, undefined));
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
    expect(actions()).toEqual([]);
  });

  it('refuses a specialty change that is too long', async () => {
    const { profiles, practiceDb, inPractice } = setUp();
    const refused = inPractice(() =>
      profiles.update(ACTOR, LINA, { specialty: { en: 'x'.repeat(81) } }, undefined),
    );
    await expect(refused).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
  });
});
