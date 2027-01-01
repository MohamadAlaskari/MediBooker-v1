import { DOCTOR_PHOTO_CONSENT_VERSION, PUBLIC_PROFILE_CONSENT_VERSION } from '@medibooker/i18n';
import { ClsServiceManager } from 'nestjs-cls';
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../../common/context/request-context.js';
import type { IntegrationRelay } from '../../common/tenancy/integration-relay.js';
import type { PracticeAudit } from '../../common/tenancy/practice-audit.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { FixedClock } from '../../common/time/fixed-clock.js';
import type { ObjectStorage } from '../storage/object-storage.js';
import { CONSENT_AUDIT, PublicProfiles } from './public-profiles.service.js';

const cls = ClsServiceManager.getClsService<RequestContext>();
const NOW = Temporal.Instant.from('2026-11-29T10:00:00Z');
const MEMBER = '00000000-0000-4000-8000-000000000002';
const LINA = '70000000-0000-4000-8000-000000000001';
const ACTOR = { userId: `user-${MEMBER}`, sessionId: 's', amr: ['pwd', 'otp'] };
const GIVEN = new Date('2026-11-20T08:00:00Z');
const PHOTO = { id: 'photo-lina', width: 512, height: 512, widths: [96, 256, 512] };

interface Consent {
  readonly id: string;
  readonly staffMemberId: string;
  readonly textVersion: string;
  readonly givenAt: Date;
  readonly givenById?: string;
  withdrawnAt: Date | null;
}

function setUp({
  consent,
  member = { doctor: LINA, active: true },
  hidden = false,
  showTeam = true,
  page = { revision: 0, agreed: null },
  words = (page?.revision ?? 0) > 0,
  photo,
}: {
  readonly consent?: string;
  readonly member?: { readonly doctor: string | null; readonly active: boolean } | null;
  readonly hidden?: boolean;
  readonly showTeam?: boolean | null;
  /** The page about the doctor: its revision, and the one the doctor agreed to. */
  readonly page?: { readonly revision: number; agreed: number | null } | null;
  /** Whether anything is written on it: a new name counts its revision up as well. */
  readonly words?: boolean;
  /** A photo of the doctor, and whether the doctor agreed to it. */
  readonly photo?: 'WAITING' | 'AGREED';
} = {}) {
  const pageColumns = () => ({
    about: words ? { en: 'About me' } : {},
    focusAreas: [],
    career: [],
    pageRevision: page?.revision ?? 0,
    pageAgreedRevision: page?.agreed ?? null,
  });
  const consents: Consent[] =
    consent === undefined
      ? []
      : [
          {
            id: 'consent-1',
            staffMemberId: LINA,
            textVersion: consent,
            givenAt: GIVEN,
            withdrawnAt: null,
          },
        ];
  const active = (): Consent[] => consents.filter(({ withdrawnAt }) => withdrawnAt === null);
  const locks: string[] = [];
  const practiceDb = {
    $queryRaw: vi.fn((strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FOR SHARE')) {
        locks.push('membership');
        return Promise.resolve(member === null ? [] : [member]);
      }
      locks.push('doctor');
      return Promise.resolve(page === null ? [] : [pageColumns()]);
    }),
    practiceSettings: {
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ supportedLocales: ['ar', 'en'], defaultLocale: 'ar' }),
    },
    staffConsent: {
      findFirst: vi.fn(() => {
        const found = active()[0];
        return Promise.resolve(
          found === undefined ? null : { id: found.id, textVersion: found.textVersion },
        );
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Partial<Consent> }) => {
        const found = consents.find(({ id }) => id === where.id);
        if (found !== undefined) Object.assign(found, data);
        return Promise.resolve(found);
      }),
      create: vi.fn(({ data }: { data: Omit<Consent, 'id' | 'withdrawnAt'> }) => {
        consents.push({ id: `consent-${String(consents.length + 1)}`, ...data, withdrawnAt: null });
        return Promise.resolve({});
      }),
    },
    staffMember: {
      findFirst: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          where.id !== LINA
            ? null
            : {
                title: 'Dr.',
                firstName: 'Lina',
                lastName: 'Example',
                specialty: { en: 'General practice' },
                languages: ['ar', 'en'],
                hiddenAt: hidden ? new Date('2026-11-21T00:00:00Z') : null,
                ...pageColumns(),
                pictures: photo === undefined ? [] : [PHOTO],
                consents: [
                  ...(photo === 'AGREED'
                    ? [{ type: 'PHOTO', pictureId: PHOTO.id, textVersion: '2020-01', givenAt: NOW }]
                    : []),
                  ...active().map(({ textVersion, givenAt }) => ({
                    type: 'PUBLIC_PROFILE',
                    pictureId: null,
                    textVersion,
                    givenAt,
                  })),
                ],
              },
        ),
      ),
      update: vi.fn(({ data }: { data: { pageAgreedRevision: number | null } }) => {
        if (page !== null) page.agreed = data.pageAgreedRevision;
        return Promise.resolve({});
      }),
    },
    practicePage: {
      findUnique: vi.fn(() => Promise.resolve(showTeam === null ? null : { showTeam })),
    },
  };
  const relay = {
    recordRevocation: vi.fn().mockResolvedValue(11n),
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
  const profiles = new PublicProfiles(
    txHost,
    cls,
    relay as unknown as IntegrationRelay,
    audit as unknown as PracticeAudit,
    new FixedClock(NOW),
    { configured: false } as ObjectStorage,
  );
  /** As a request of the member, linked to LINA when it began unless another doctor is named. */
  const inPractice = <T>(work: () => Promise<T>, providerId: string | null = LINA) =>
    cls.run(() => {
      cls.set('practice', {
        practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
        lease: {} as never,
        staff: {
          membershipId: MEMBER,
          role: 'DOCTOR',
          managesPractice: false,
          providerId,
          support: null,
        },
      });
      return work();
    });
  const actions = (): string[] => audit.record.mock.calls.map(([entry]) => entry.action);
  return { profiles, consents, practiceDb, relay, audit, locks, inPractice, actions };
}

describe('PublicProfiles (M03 part 2b, BR-24)', () => {
  it('shows one’s own profile as the page would, and that nothing was agreed yet', async () => {
    const { profiles, inPractice } = setUp();
    await expect(inPractice(() => profiles.mine())).resolves.toEqual({
      doctorId: LINA,
      title: 'Dr.',
      firstName: 'Lina',
      lastName: 'Example',
      specialty: { en: 'General practice' },
      languages: ['ar', 'en'],
      consent: null,
      hidden: false,
      teamShown: true,
      page: { about: {}, focusAreas: [], career: [], revision: 0, state: 'NONE' },
      photo: { state: 'NONE', picture: null },
      photoTextVersion: DOCTOR_PHOTO_CONSENT_VERSION,
      uploads: false,
      locales: ['ar', 'en'],
      defaultLocale: 'ar',
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
    });
  });

  it('shows a consent in force, a hidden profile and a page without its team', async () => {
    const { profiles, inPractice } = setUp({ consent: '2026-10', hidden: true, showTeam: null });
    await expect(inPractice(() => profiles.mine())).resolves.toMatchObject({
      consent: { textVersion: '2026-10', givenAt: '2026-11-20T08:00:00Z' },
      hidden: true,
      teamShown: false,
    });
  });

  it.each(['WAITING', 'AGREED'] as const)(
    'tells a photo that is %s apart from the listing: agreeing to it lists nobody',
    async (state) => {
      const { profiles, inPractice } = setUp({ photo: state });
      await expect(inPractice(() => profiles.mine())).resolves.toMatchObject({
        consent: null,
        photo: { state, picture: PHOTO },
      });
    },
  );

  it('answers 404 to a member who is no doctor, and to a doctor gone meanwhile', async () => {
    const { profiles, inPractice } = setUp();
    await expect(inPractice(() => profiles.mine(), null)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      inPractice(() => profiles.mine(), '70000000-0000-4000-8000-0000000000ff'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('gives the consent to the current text, audited, under the member and profile locks', async () => {
    const { profiles, consents, relay, locks, inPractice, actions, audit } = setUp();
    const decided = await inPractice(() =>
      profiles.decide(
        ACTOR,
        {
          consent: true,
          textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
          pageRevision: 0,
          doctorId: LINA,
        },
        '203.0.113.9',
      ),
    );
    expect(decided.consent).toEqual({
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      givenAt: NOW.toString(),
    });
    expect(consents).toEqual([
      expect.objectContaining({
        staffMemberId: LINA,
        textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
        givenAt: new Date(NOW.epochMilliseconds),
        givenById: MEMBER,
        withdrawnAt: null,
      }),
    ]);
    expect(locks).toEqual(['membership', 'doctor']);
    expect(actions()).toEqual([CONSENT_AUDIT.give]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ subjectId: LINA, ipHash: 'ip-hash' }),
    );
    expect(relay.recordRevocation).not.toHaveBeenCalled();
  });

  it('keeps a consent to the current text as it is', async () => {
    const { profiles, practiceDb, inPractice, actions } = setUp({
      consent: PUBLIC_PROFILE_CONSENT_VERSION,
    });
    await inPractice(() =>
      profiles.decide(
        ACTOR,
        {
          consent: true,
          textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
          pageRevision: 0,
          doctorId: LINA,
        },
        undefined,
      ),
    );
    expect(practiceDb.staffConsent.create).not.toHaveBeenCalled();
    expect(practiceDb.staffConsent.update).not.toHaveBeenCalled();
    expect(actions()).toEqual([]);
  });

  it('closes a consent to an older text and gives one to the current, without a revocation', async () => {
    const { profiles, consents, relay, inPractice, actions } = setUp({ consent: '2026-10' });
    await inPractice(() =>
      profiles.decide(
        ACTOR,
        {
          consent: true,
          textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
          pageRevision: 0,
          doctorId: LINA,
        },
        undefined,
      ),
    );
    expect(consents.map(({ textVersion, withdrawnAt }) => [textVersion, withdrawnAt])).toEqual([
      ['2026-10', new Date(NOW.epochMilliseconds)],
      [PUBLIC_PROFILE_CONSENT_VERSION, null],
    ]);
    expect(actions()).toEqual([CONSENT_AUDIT.give]);
    expect(relay.recordRevocation).not.toHaveBeenCalled();
  });

  it('BR-24 agrees to the page about oneself as it was read, with the consent or after it', async () => {
    const agreed = {
      consent: true,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      pageRevision: 3,
      doctorId: LINA,
    };
    const first = setUp({ page: { revision: 3, agreed: null } });
    await expect(
      first.inPractice(() => first.profiles.decide(ACTOR, agreed, undefined)),
    ).resolves.toMatchObject({ page: { revision: 3, state: 'AGREED' } });
    expect(first.actions()).toEqual([CONSENT_AUDIT.page, CONSENT_AUDIT.give]);

    // Practice management changed it since: the consent stands, and the page needs a yes again.
    const again = setUp({
      consent: PUBLIC_PROFILE_CONSENT_VERSION,
      page: { revision: 3, agreed: 2 },
    });
    await expect(again.inPractice(() => again.profiles.mine())).resolves.toMatchObject({
      page: { state: 'WAITING' },
    });
    await expect(
      again.inPractice(() => again.profiles.decide(ACTOR, agreed, undefined)),
    ).resolves.toMatchObject({ page: { state: 'AGREED' } });
    expect(again.actions()).toEqual([CONSENT_AUDIT.page]);
    expect(again.practiceDb.staffConsent.create).not.toHaveBeenCalled();
  });

  it('BR-24 agrees to no words written since the page was read', async () => {
    const { profiles, practiceDb, inPractice, actions } = setUp({
      page: { revision: 4, agreed: 2 },
    });
    await expect(
      inPractice(() =>
        profiles.decide(
          ACTOR,
          {
            consent: true,
            textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
            pageRevision: 3,
            doctorId: LINA,
          },
          undefined,
        ),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
    expect(actions()).toEqual([]);
  });

  it('agrees to no page without a word, whatever its revision', async () => {
    const { profiles, practiceDb, inPractice, actions } = setUp({
      page: { revision: 3, agreed: null },
      words: false,
    });
    await expect(
      inPractice(() =>
        profiles.decide(
          ACTOR,
          {
            consent: true,
            textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
            pageRevision: 3,
            doctorId: LINA,
          },
          undefined,
        ),
      ),
    ).resolves.toMatchObject({ page: { revision: 3, state: 'NONE' } });
    expect(practiceDb.staffMember.update).not.toHaveBeenCalled();
    expect(actions()).toEqual([CONSENT_AUDIT.give]);
  });

  it('withdraws whatever the page says by now, and the yes to it with the consent', async () => {
    const page = { revision: 4, agreed: 4 };
    const { profiles, inPractice, actions } = setUp({
      consent: PUBLIC_PROFILE_CONSENT_VERSION,
      page,
    });
    const withdrawn = await inPractice(() =>
      profiles.decide(ACTOR, { consent: false, doctorId: LINA }, undefined),
    );
    expect(withdrawn).toMatchObject({ consent: null, page: { state: 'WAITING' } });
    expect(page.agreed).toBeNull();
    expect(actions()).toEqual([CONSENT_AUDIT.withdraw]);

    // Agreeing once more is a new yes to the page as well, and the log says so.
    const agreed = {
      consent: true,
      textVersion: PUBLIC_PROFILE_CONSENT_VERSION,
      pageRevision: 4,
      doctorId: LINA,
    };
    await inPractice(() => profiles.decide(ACTOR, agreed, undefined));
    expect(actions()).toEqual([CONSENT_AUDIT.withdraw, CONSENT_AUDIT.page, CONSENT_AUDIT.give]);
  });

  it('decides nothing about a doctor who is gone', async () => {
    const { profiles, inPractice } = setUp({ page: null });
    await expect(
      inPractice(() => profiles.decide(ACTOR, { consent: false, doctorId: LINA }, undefined)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('withdraws at once, audited, and journals it for a restore (ADR 0005 §8)', async () => {
    const { profiles, consents, relay, inPractice, actions } = setUp({
      consent: PUBLIC_PROFILE_CONSENT_VERSION,
    });
    const decided = await inPractice(() =>
      profiles.decide(ACTOR, { consent: false, doctorId: LINA }, undefined),
    );
    expect(decided.consent).toBeNull();
    expect(consents[0]?.withdrawnAt).toEqual(new Date(NOW.epochMilliseconds));
    expect(actions()).toEqual([CONSENT_AUDIT.withdraw]);
    // The doctor, not the consent row: a restore closes every consent of the doctor.
    const taken = { kind: 'CONSENT_WITHDRAWN', subjectId: LINA, occurredAt: NOW.toString() };
    expect(relay.recordRevocation).toHaveBeenCalledWith(taken);
    expect(relay.journalNow).toHaveBeenCalledWith('practice-a', 11n, taken);
  });

  it('withdraws nothing that was never given', async () => {
    const { profiles, relay, inPractice, actions } = setUp();
    await inPractice(() => profiles.decide(ACTOR, { consent: false, doctorId: LINA }, undefined));
    expect(actions()).toEqual([]);
    expect(relay.journalNow).not.toHaveBeenCalled();
  });

  it('decides nothing for a member no longer this doctor, or deactivated meanwhile', async () => {
    for (const member of [null, { doctor: null, active: true }, { doctor: LINA, active: false }]) {
      const { profiles, practiceDb, inPractice } = setUp({ member });
      await expect(
        inPractice(() => profiles.decide(ACTOR, { consent: false, doctorId: LINA }, undefined)),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(practiceDb.staffConsent.findFirst).not.toHaveBeenCalled();
    }
  });

  it('decides nothing about a doctor the account is no longer: the profile it saw', async () => {
    const { profiles, practiceDb, inPractice } = setUp();
    await expect(
      inPractice(() =>
        profiles.decide(
          ACTOR,
          { consent: false, doctorId: '70000000-0000-4000-8000-0000000000ff' },
          undefined,
        ),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(practiceDb.staffConsent.findFirst).not.toHaveBeenCalled();
  });

  it('decides nothing outside a request of the team', async () => {
    const { profiles } = setUp();
    await expect(
      cls.run(() => {
        cls.set('practice', {
          practice: { id: 'practice-a', market: 'SA', routeVersion: 1, schemaVersion: 'v' },
          lease: {} as never,
        });
        return profiles.decide(ACTOR, { consent: false, doctorId: LINA }, undefined);
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
