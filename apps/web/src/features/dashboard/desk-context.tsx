'use client';

import type {
  MembershipDto,
  MembershipDtoRole,
  StaffCapability,
  SupportStandingDto,
} from '@medibooker/api-client';
import { createContext, useContext } from 'react';
import type { Installation } from '@/lib/installation';

/** Who is at the desk, as the API answered: the installation's practice and the own place in it. */
export interface Desk {
  readonly practiceId: string;
  /** The base role (D17): STAFF the practice team, DOCTOR a doctor. */
  readonly role: MembershipDtoRole;
  /** Practice management (D17): what the person is called in the frame. */
  readonly managesPractice: boolean;
  /** What the person may do. The API decides; a page only leaves out what the API would refuse. */
  readonly capabilities: readonly StaffCapability[];
  /** The doctor this account is (M04): a doctor plans only its own hours. */
  readonly providerId: string | null;
  /** Only for someone from support, whom practice management let in for a time (M03 part 3b). */
  readonly support: SupportStandingDto | null;
}

export function deskOf(
  practiceId: string,
  { role, managesPractice, capabilities, providerId, support }: MembershipDto,
): Desk {
  return { practiceId, role, managesPractice, capabilities, providerId, support };
}

/** Whether the person may do something here (D17, ADR 0017). */
export function can(
  { capabilities }: Pick<Desk, 'capabilities'>,
  capability: StaffCapability,
): boolean {
  return capabilities.includes(capability);
}

export const DeskContext = createContext<Desk | undefined>(undefined);

/** The practice in the frame of the dashboard, which its settings change (M01). */
export interface PracticeFrame {
  readonly practice: Installation;
  /** Asks for its name, letters and languages again: the frame shows what was just saved. */
  readonly refresh: () => Promise<void>;
}

export const PracticeFrameContext = createContext<PracticeFrame | undefined>(undefined);

/** Only inside the dashboard, as `useDesk`. */
export function usePracticeFrame(): PracticeFrame {
  const frame = useContext(PracticeFrameContext);
  if (frame === undefined) throw new Error('usePracticeFrame outside the dashboard');
  return frame;
}

/** Only inside the dashboard, after the API admitted the person: nothing renders before that. */
export function useDesk(): Desk {
  const desk = useContext(DeskContext);
  if (desk === undefined) throw new Error('useDesk outside the dashboard');
  return desk;
}
