import type { StaffRole, SupportArea } from '../../generated/practice/enums.js';

/**
 * What a staff route asks of the caller's membership (D17, ADR 0017, and for support §9.4 of ADR
 * 0005):
 *
 * - `member`: every active membership, one of support with any area too: the own membership, and the
 *   reads of the practice's setup, which hold no patient data.
 * - `team`: the work with patients: calendar, appointments, patient details.
 * - `planning`: the practice team (STAFF), or practice management: the schedule and the free times of
 *   every doctor. A doctor without it plans only the doctor its membership names.
 * - `hours`: the same people: the opening hours and the special days of the practice.
 * - `settings`: practice management: services, the practice page, its look and pictures, and the
 *   general settings.
 * - `management`: practice management alone, and never support: the team, its invitations, support
 *   access, the doctors' profiles, publishing the page, exports and the audit log.
 */
export const STAFF_CAPABILITIES = [
  'member',
  'team',
  'planning',
  'hours',
  'settings',
  'management',
] as const;

export type StaffCapability = (typeof STAFF_CAPABILITIES)[number];

/** What decides a capability, as the practice database says now. */
export interface StaffStanding {
  /** The base role (D17). */
  readonly role: StaffRole;
  /** The add-on practice management (D17). */
  readonly managesPractice: boolean;
  /** What practice management opened for someone from support; null for a member of the team. */
  readonly support: { readonly areas: readonly SupportArea[] } | null;
}

/** What each area opens for support: the least that looking into its problems needs. */
const AREA_CAPABILITIES: Readonly<Record<SupportArea, readonly StaffCapability[]>> = {
  SETTINGS: ['member', 'hours', 'settings'],
  DESK: ['member', 'team', 'planning', 'hours'],
};

/** Whether a membership has what a route asks. */
export function hasCapability(capability: StaffCapability, standing: StaffStanding): boolean {
  if (standing.support !== null) {
    return standing.support.areas.some((area) => AREA_CAPABILITIES[area].includes(capability));
  }
  switch (capability) {
    case 'member':
    case 'team':
      return true;
    case 'planning':
    case 'hours':
      return standing.role === 'STAFF' || standing.managesPractice;
    case 'settings':
    case 'management':
      return standing.managesPractice;
  }
}

/** Everything a membership may do, in the order of STAFF_CAPABILITIES. */
export function capabilitiesOf(standing: StaffStanding): readonly StaffCapability[] {
  return STAFF_CAPABILITIES.filter((capability) => hasCapability(capability, standing));
}

/** Plans the hours and free times of every doctor, not only of the one it is (M04, D17). */
export function plansEveryDoctor(standing: StaffStanding): boolean {
  return hasCapability('planning', standing);
}
