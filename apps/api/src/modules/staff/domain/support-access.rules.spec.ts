import { describe, expect, it } from 'vitest';
import {
  grantStateOf,
  isSupportOver,
  type Place,
  placementOf,
  reasonContextOf,
  type SupportGrantDates,
  supportEndOf,
  supportOverSince,
} from './support-access.rules.js';

const NOW = Temporal.Instant.from('2026-12-02T09:00:00Z');
const at = (text: string): Temporal.Instant => Temporal.Instant.from(text);

function grantOf(place: Partial<SupportGrantDates> = {}): SupportGrantDates {
  return {
    expiresAt: at('2026-12-03T09:00:00Z'),
    acceptedAt: null,
    revokedAt: null,
    endedAt: null,
    ...place,
  };
}

function placeOf(place: Partial<Place> = {}): Place {
  return { kind: 'SUPPORT', status: 'ACTIVE', expiresAt: at('2026-12-03T09:00:00Z'), ...place };
}

const MEMBER = placeOf({ kind: 'MEMBER', expiresAt: null });

describe('the end of a support access (ADR 0005 §9.4)', () => {
  it('counts from the grant, whenever it is accepted', () => {
    expect(supportEndOf(NOW, 72).toString()).toBe('2026-12-05T09:00:00Z');
  });

  it('binds the sealed reason to its grant', () => {
    expect(reasonContextOf('grant-1')).not.toBe(reasonContextOf('grant-2'));
  });

  it.each([
    ['waits for its acceptance', grantOf(), 'INVITED', null],
    ['runs', grantOf({ acceptedAt: at('2026-12-02T08:00:00Z') }), 'ACTIVE', null],
    [
      'is over at its end, accepted or not',
      grantOf({ expiresAt: NOW }),
      'ENDED',
      '2026-12-02T09:00:00Z',
    ],
    [
      'is over since it was ended, also after its own end',
      grantOf({
        acceptedAt: at('2026-12-01T08:00:00Z'),
        endedAt: at('2026-12-01T10:00:00Z'),
        expiresAt: at('2026-12-01T20:00:00Z'),
      }),
      'ENDED',
      '2026-12-01T10:00:00Z',
    ],
    [
      'is over since it was withdrawn',
      grantOf({ revokedAt: at('2026-12-02T08:30:00Z') }),
      'ENDED',
      '2026-12-02T08:30:00Z',
    ],
  ] as const)('%s', (_, grant, state, since) => {
    expect(grantStateOf(grant, NOW)).toBe(state);
    expect(supportOverSince(grant, NOW)?.toString() ?? null).toBe(since);
  });
});

describe('what an access of support leaves behind', () => {
  it.each([
    ['runs until its end', placeOf(), false],
    ['is over at its end', placeOf({ expiresAt: NOW }), true],
    ['is over once it was ended', placeOf({ status: 'DISABLED' }), true],
    ['is over without an end, which no row may have', placeOf({ expiresAt: null }), true],
    ['is no member of the team', MEMBER, false],
  ])('%s', (_, place, over) => {
    expect(isSupportOver(place, NOW)).toBe(over);
  });
});

describe('what an acceptance does with the place an account has', () => {
  it.each([
    ['MEMBER', null, 'JOIN'],
    ['SUPPORT', null, 'JOIN'],
    ['MEMBER', MEMBER, 'KEEP'],
    ['SUPPORT', MEMBER, 'REFUSE'],
    ['MEMBER', { ...MEMBER, status: 'DISABLED' }, 'REFUSE'],
    ['SUPPORT', { ...MEMBER, status: 'DISABLED' }, 'REFUSE'],
    ['MEMBER', placeOf(), 'REFUSE'],
    ['SUPPORT', placeOf(), 'REFUSE'],
    ['MEMBER', placeOf({ status: 'DISABLED' }), 'REPLACE'],
    ['SUPPORT', placeOf({ expiresAt: NOW }), 'REPLACE'],
  ] as const)('an invitation as %s with %j: %s', (invited, place, placement) => {
    expect(placementOf(invited, place, NOW)).toBe(placement);
  });
});
