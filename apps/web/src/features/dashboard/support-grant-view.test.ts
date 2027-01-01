import type { SupportGrantDto } from '@medibooker/api-client';
import { describe, expect, it } from 'vitest';
import {
  endOf,
  grantActionsOf,
  grantToSend,
  hasSupportTab,
  lengthInWords,
  lengthsOf,
  openGrantsOf,
  runningGrantOf,
  supportNameOf,
  usualLengthOf,
} from './support-grant-view';

function grant(overrides: Partial<SupportGrantDto>): SupportGrantDto {
  return {
    id: 'grant',
    email: 'mira@support.example',
    name: null,
    reason: 'The times on Friday look wrong',
    areas: ['SETTINGS'],
    state: 'INVITED',
    grantedBy: 'Rana Example',
    createdAt: '2026-12-02T06:15:00Z',
    acceptedAt: null,
    membershipId: null,
    endsAt: '2026-12-03T06:15:00Z',
    endedAt: null,
    endedBy: null,
    canResend: true,
    ...overrides,
  };
}

const runs = grant({ id: 'runs', state: 'ACTIVE', membershipId: 'place', canResend: false });
const over = grant({ id: 'over', state: 'ENDED', canResend: false });

describe('the length of an access', () => {
  it('offers the usual lengths and the longest the installation allows', () => {
    expect(lengthsOf(72)).toEqual([4, 8, 24, 48, 72]);
    expect(lengthsOf(24)).toEqual([4, 8, 24]);
    expect(lengthsOf(12)).toEqual([4, 8, 12]);
    expect(lengthsOf(1)).toEqual([1]);
  });

  it('starts with a day, or with the longest where a day is too long', () => {
    expect(usualLengthOf(72)).toBe(24);
    expect(usualLengthOf(8)).toBe(8);
    expect(lengthsOf(8)).toContain(usualLengthOf(8));
  });

  it('says whole days as days', () => {
    expect(lengthInWords(48)).toEqual({ unit: 'days', count: 2 });
    expect(lengthInWords(36)).toEqual({ unit: 'hours', count: 36 });
  });

  it('ends so many hours from now', () => {
    expect(endOf(Date.parse('2026-12-02T06:15:00Z'), 24)).toBe('2026-12-03T06:15:00.000Z');
  });
});

describe('grantToSend', () => {
  const choice = {
    email: ' mira@support.example ',
    reason: 'The times\ton Friday look wrong',
    areas: ['DESK', 'SETTINGS'],
    hours: 24,
    locale: 'en',
  } as const;

  it('sends the address without spaces, the reason without what nobody sees, the areas in order', () => {
    expect(grantToSend(choice)).toEqual({
      email: 'mira@support.example',
      reason: 'The times on Friday look wrong',
      areas: ['SETTINGS', 'DESK'],
      hours: 24,
      locale: 'en',
    });
  });

  it('sends nothing without a reason or without anything to open', () => {
    expect(grantToSend({ ...choice, reason: ' \n ' })).toBeUndefined();
    expect(grantToSend({ ...choice, areas: [] })).toBeUndefined();
  });
});

describe('the list of the accesses', () => {
  it('names a person by the account, else by the address', () => {
    expect(supportNameOf(grant({ name: 'Mira Example' }))).toBe('Mira Example');
    expect(supportNameOf(grant({}))).toBe('mira@support.example');
  });

  it('counts those that run or wait, and has its tab as long as there is something to see', () => {
    expect(openGrantsOf([runs, grant({}), over])).toBe(2);
    expect(hasSupportTab({ enabled: false, grants: [over] })).toBe(true);
    expect(hasSupportTab({ enabled: true, grants: [] })).toBe(true);
    expect(hasSupportTab({ enabled: false, grants: [] })).toBe(false);
  });

  it('finds the running access of someone in the list of the team', () => {
    const grants = [grant({}), over, runs];
    expect(runningGrantOf({ id: 'place' }, { grants })).toBe(runs);
    expect(runningGrantOf({ id: 'other' }, { grants })).toBeUndefined();
    expect(runningGrantOf({ id: 'place' }, undefined)).toBeUndefined();
  });

  it('offers what the state of an access allows, and nothing once it is over', () => {
    expect(grantActionsOf(runs)).toEqual(['end']);
    expect(grantActionsOf(grant({}))).toEqual(['resend', 'withdraw']);
    expect(grantActionsOf(grant({ canResend: false }))).toEqual(['withdraw']);
    expect(grantActionsOf(over)).toEqual([]);
  });
});
