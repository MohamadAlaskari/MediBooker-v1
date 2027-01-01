import type { StaffCapability } from '@medibooker/api-client';
import { describe, expect, it } from 'vitest';
import { areasOf, supportMayOpen } from './dashboard-areas';

function desk(
  capabilities: readonly StaffCapability[],
  providerId: string | null = null,
): { readonly capabilities: readonly StaffCapability[]; readonly providerId: string | null } {
  return { capabilities, providerId };
}

// As the API answers them (`staff-capability.ts`).
const practiceTeam = desk(['MEMBER', 'TEAM', 'PLANNING', 'HOURS']);
const management = desk(['MEMBER', 'TEAM', 'PLANNING', 'HOURS', 'SETTINGS', 'MANAGEMENT']);
const doctor = desk(['MEMBER', 'TEAM'], 'doctor');
const supportOfSettings = desk(['MEMBER', 'HOURS', 'SETTINGS']);
const supportOfDesk = desk(['MEMBER', 'TEAM', 'PLANNING', 'HOURS']);

describe('the way through the dashboard', () => {
  const idsOf = (who: ReturnType<typeof desk>): string[] => areasOf(who).map(({ id }) => id);

  it('shows the whole team the day, the patients, the services and the settings', () => {
    const everyone = ['today', 'calendar', 'appointments', 'patients', 'services', 'settings'];
    expect(idsOf(practiceTeam)).toEqual(everyone);
    expect(idsOf(supportOfDesk)).toEqual(everyone);
  });

  it('shows the team to practice management, and a doctor the own profile (D17)', () => {
    expect(idsOf(management)).toContain('team');
    expect(idsOf(management)).not.toContain('profile');
    expect(idsOf(doctor)).toContain('profile');
    expect(idsOf(doctor)).not.toContain('team');
  });

  it('shows support for the settings nothing that holds patients', () => {
    expect(idsOf(supportOfSettings)).toEqual(['services', 'settings']);
  });
});

describe('what support may open', () => {
  it('opens the settings and the services only, with every page below them', () => {
    const may = (path: string): boolean => supportMayOpen(supportOfSettings, path);
    for (const path of ['/services', '/settings', '/settings/hours', '/settings/page']) {
      expect([path, may(path)]).toEqual([path, true]);
    }
    for (const path of ['', '/calendar', '/calendar/working-hours', '/patients', '/team']) {
      expect([path, may(path)]).toEqual([path, false]);
    }
  });

  it('opens the desk, and never the team or the audit log', () => {
    const may = (path: string): boolean => supportMayOpen(supportOfDesk, path);
    expect(['', '/calendar/working-hours', '/appointments'].map(may)).toEqual([true, true, true]);
    expect(['/team', '/profile', '/settings/audit-log'].map(may)).toEqual([false, false, false]);
    // Both areas together do not open them either.
    const both = desk(['MEMBER', 'TEAM', 'PLANNING', 'HOURS', 'SETTINGS']);
    expect(supportMayOpen(both, '/settings/audit-log')).toBe(false);
  });
});
