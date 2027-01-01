import type { ClsService } from 'nestjs-cls';
import type { StaffRole, SupportArea } from '../../generated/practice/enums.js';
import type { RequestContext } from '../context/request-context.js';
import type { PracticeLease } from './practice-client.js';
import { PracticeContextMissingError } from './practice-errors.js';
import type { PracticeListing, ResolvedPractice } from './practice-route.js';

/** What practice management opened for someone from support, and until when (ADR 0005 §9.4). */
export interface SupportStanding {
  readonly endsAt: Temporal.Instant;
  readonly areas: readonly SupportArea[];
}

/** The caller's membership on a staff route, as the practice database says now (A04, D17). */
export interface StaffMembership {
  readonly membershipId: string;
  readonly role: StaffRole;
  /** Practice management (D17): services, the team, settings, exports and the audit log. */
  readonly managesPractice: boolean;
  /** The doctor this account is (M04): a doctor without planning changes only its own hours. */
  readonly providerId: string | null;
  /** Only for someone from support (M03 part 3b); null for a member of the team. */
  readonly support: SupportStanding | null;
}

/**
 * The practice slot of the request context (02 §4): the resolved practice and the lease of its
 * client. Set by the PracticeContextInterceptor for a practice-scoped request and by
 * `runInPractice` outside requests; nothing else may set it.
 */
export interface PracticeContext {
  readonly practice: ResolvedPractice;
  readonly lease: PracticeLease;
  /** Only on a public route, by slug or the installation's: what the registry lists of it. */
  readonly listing?: PracticeListing;
  /** Only on a `{ patient: true }` route: the caller's own profile in this practice. */
  readonly selfPatientId?: string;
  /** Only on a `{ staff: … }` route: the caller's membership in this practice. */
  readonly staff?: StaffMembership;
}

/** The practice context of the current request or `runInPractice` call; throws without one. */
export function requirePracticeContext(cls: ClsService<RequestContext>): PracticeContext {
  const context: PracticeContext | undefined = cls.isActive() ? cls.get('practice') : undefined;
  if (context === undefined) throw new PracticeContextMissingError();
  return context;
}
