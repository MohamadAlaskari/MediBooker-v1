import { describe, expect, it } from 'vitest';
import type { SupportArea } from '../../generated/practice/enums.js';
import {
  capabilitiesOf,
  hasCapability,
  plansEveryDoctor,
  STAFF_CAPABILITIES,
  type StaffCapability,
} from './staff-capability.js';

/** Who has what (D17): the practice team, a doctor, and each with practice management. */
const TEAM: readonly {
  readonly role: 'STAFF' | 'DOCTOR';
  readonly managesPractice: boolean;
  readonly has: readonly StaffCapability[];
}[] = [
  { role: 'STAFF', managesPractice: false, has: ['member', 'team', 'planning', 'hours'] },
  { role: 'DOCTOR', managesPractice: false, has: ['member', 'team'] },
  { role: 'STAFF', managesPractice: true, has: STAFF_CAPABILITIES },
  { role: 'DOCTOR', managesPractice: true, has: STAFF_CAPABILITIES },
];

/** What practice management opens for support (ADR 0005 §9.4). */
const SUPPORT: readonly {
  readonly areas: readonly SupportArea[];
  readonly has: readonly StaffCapability[];
}[] = [
  { areas: [], has: [] },
  { areas: ['SETTINGS'], has: ['member', 'hours', 'settings'] },
  { areas: ['DESK'], has: ['member', 'team', 'planning', 'hours'] },
  { areas: ['DESK', 'SETTINGS'], has: ['member', 'team', 'planning', 'hours', 'settings'] },
];

describe('the capabilities of a membership (D17)', () => {
  it.each(TEAM)('$role with management $managesPractice has $has', ({ has, ...place }) => {
    const standing = { ...place, support: null };
    expect(capabilitiesOf(standing)).toEqual(has);
    expect(plansEveryDoctor(standing)).toBe(has.includes('planning'));
  });

  it.each(SUPPORT)('support with $areas has $has', ({ areas, has }) => {
    const standing = { role: 'STAFF', managesPractice: false, support: { areas } } as const;
    expect(capabilitiesOf(standing)).toEqual(has);
  });

  it('never gives support practice management, whatever else its row says', () => {
    const standing = {
      role: 'DOCTOR',
      managesPractice: true,
      support: { areas: ['DESK', 'SETTINGS'] },
    } as const;
    expect(hasCapability('management', standing)).toBe(false);
  });
});
