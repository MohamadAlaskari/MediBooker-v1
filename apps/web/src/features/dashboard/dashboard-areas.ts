import { can, type Desk } from './desk-context';

/** Who may open a page of the dashboard, before it says anything itself. */
type Need = 'MEMBER' | 'TEAM' | 'MANAGEMENT' | 'OWN_DOCTOR';

/**
 * The pages of the dashboard, in the order of its frame, and what each needs (D17): the way through
 * the dashboard shows those that the person may open.
 */
export const AREAS = [
  { id: 'today', path: '', needs: 'TEAM' },
  { id: 'calendar', path: '/calendar', needs: 'TEAM' },
  { id: 'appointments', path: '/appointments', needs: 'TEAM' },
  { id: 'patients', path: '/patients', needs: 'TEAM' },
  { id: 'services', path: '/services', needs: 'MEMBER' },
  { id: 'team', path: '/team', needs: 'MANAGEMENT' },
  { id: 'profile', path: '/profile', needs: 'OWN_DOCTOR' },
  { id: 'settings', path: '/settings', needs: 'MEMBER' },
] as const satisfies readonly {
  readonly id: string;
  readonly path: string;
  readonly needs: Need;
}[];

export type Area = (typeof AREAS)[number];

/** A page that is not in the frame, because another one leads to it (W17 to W18). */
const AUDIT_LOG_PATH = '/settings/audit-log';

function meets(desk: Pick<Desk, 'capabilities' | 'providerId'>, need: Need): boolean {
  return need === 'OWN_DOCTOR' ? desk.providerId !== null : can(desk, need);
}

export function areasOf(desk: Pick<Desk, 'capabilities' | 'providerId'>): readonly Area[] {
  return AREAS.filter(({ needs }) => meets(desk, needs));
}

/** Whether a page below the dashboard's own path, such as `/calendar/working-hours`, is one of them. */
function isWithin(path: string, area: string): boolean {
  return path === area || path.startsWith(`${area}/`);
}

/**
 * Whether someone from support may open a page, by its path below the dashboard's own. The others of
 * the team never ask: each page tells them itself what it needs.
 */
export function supportMayOpen(
  desk: Pick<Desk, 'capabilities' | 'providerId'>,
  path: string,
): boolean {
  if (isWithin(path, AUDIT_LOG_PATH)) return meets(desk, 'MANAGEMENT');
  const area = AREAS.find((each) => (each.path === '' ? path === '' : isWithin(path, each.path)));
  return area === undefined || meets(desk, area.needs);
}
