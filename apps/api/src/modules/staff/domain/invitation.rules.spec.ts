import { describe, expect, it } from 'vitest';
import {
  canSendAgain,
  expiryOf,
  INVITATION_DAYS,
  invitationEmailOf,
  MAX_DAILY_SENDS_OF_PRACTICE,
  MAX_DAILY_SENDS_TO_ADDRESS,
  MAX_SENDS,
  mayBeSent,
  stateOf,
} from './invitation.rules.js';

const NOW = Temporal.Instant.from('2026-11-29T10:00:00Z');
const LATER = Temporal.Instant.from('2026-12-06T10:00:00Z');

describe('stateOf', () => {
  it('is open until its link runs out, and expired from that moment on', () => {
    const open = { expiresAt: LATER, acceptedAt: null, revokedAt: null };
    expect(stateOf(open, NOW)).toBe('OPEN');
    expect(stateOf(open, LATER.subtract({ milliseconds: 1 }))).toBe('OPEN');
    expect(stateOf(open, LATER)).toBe('EXPIRED');
  });

  it('stays accepted or withdrawn, also after its time', () => {
    expect(stateOf({ expiresAt: NOW, acceptedAt: NOW, revokedAt: null }, LATER)).toBe('ACCEPTED');
    expect(stateOf({ expiresAt: NOW, acceptedAt: null, revokedAt: NOW }, LATER)).toBe('REVOKED');
  });
});

describe('expiryOf', () => {
  it('gives a link seven days, to the millisecond', () => {
    expect(INVITATION_DAYS).toBe(7);
    expect(expiryOf(NOW).toString()).toBe(LATER.toString());
  });
});

describe('invitationEmailOf', () => {
  it('compares an address without the spaces around it and in lower case', () => {
    expect(invitationEmailOf('  Sara.Nour@Clinic.Example ')).toBe('sara.nour@clinic.example');
  });
});

describe('canSendAgain', () => {
  it('allows the sends up to the cap, the first one included', () => {
    expect(canSendAgain(1)).toBe(true);
    expect(canSendAgain(MAX_SENDS - 1)).toBe(true);
    expect(canSendAgain(MAX_SENDS)).toBe(false);
  });
});

describe('mayBeSent', () => {
  it('leaves room up to the day of an address and of a practice', () => {
    expect(mayBeSent(0, 0)).toBe(true);
    expect(mayBeSent(MAX_DAILY_SENDS_TO_ADDRESS - 1, MAX_DAILY_SENDS_OF_PRACTICE - 1)).toBe(true);
    expect(mayBeSent(MAX_DAILY_SENDS_TO_ADDRESS, 0)).toBe(false);
    expect(mayBeSent(0, MAX_DAILY_SENDS_OF_PRACTICE)).toBe(false);
  });
});
