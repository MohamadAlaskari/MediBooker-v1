import type { ServerResponse } from 'node:http';
import {
  type CallHandler,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  type NestInterceptor,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { PinoLogger } from 'nestjs-pino';
import { type Observable, catchError, finalize, throwError } from 'rxjs';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';
import type { RequestContext } from '../context/request-context.js';
import { isUuid } from '../context/request-id.js';
import { isConnectionFailure, isDatabaseBusy } from '../database/prisma-errors.js';
import { DomainException } from '../errors/domain.exception.js';
import { bindLogFields } from '../logging/bind-log-fields.js';
import { type Actor, AMR_ONE_TIME_CODE } from '../security/actor.js';
import { Clock } from '../time/clock.js';
import { instantOf } from '../time/convert.js';
import type { PracticeCapacity } from '../../generated/platform/enums.js';
import type { SupportArea } from '../../generated/practice/enums.js';
import { PracticeAccessIndex } from './practice-access-index.js';
import type { PracticeLease } from './practice-client.js';
import type { StaffMembership, SupportStanding } from './practice-context.js';
import { PracticeConnectionManager } from './practice-connection-manager.js';
import { PRACTICE_RETRY_AFTER_SECONDS, PracticeUnavailableError } from './practice-errors.js';
import { PracticeResolver, type SlugResolution } from './practice-resolver.js';
import { hasCapability, type StaffCapability } from './staff-capability.js';
import {
  isPracticeSlug,
  type PracticeListing,
  type PracticePurpose,
  type PracticeRoute,
  resolvedPracticeOf,
} from './practice-route.js';
import {
  type PracticeAccess,
  practiceAccessOf,
  practiceScopeOf,
  practiceStaffCapabilityOf,
} from './practice-scoped.decorator.js';

/** The practice of a request after its checks: its client's lease, and a public route's listing. */
interface LeasedPractice {
  readonly route: PracticeRoute;
  readonly lease: PracticeLease;
  readonly listing?: PracticeListing;
}

/** A patient's route: the own profile is looked up, for the last two after a look at the account. */
function isPatientAccess(access: PracticeAccess | undefined): boolean {
  return access === 'patient' || access === 'confirmed-patient' || access === 'booking-patient';
}

/** The part of an Express request this interceptor reads. */
interface PracticeScopedRequest {
  readonly params?: Readonly<Record<string, string | undefined>>;
}

/**
 * Resolves the practice of a `@PracticeScoped()` route (02 §5): the path parameter `practiceId`
 * (404 unless it is a UUID), the public route's `slug` (404 unless it has a slug's form) or, on an
 * `installation` route, the practice of `PRACTICE_SLUG`. Then the registry row on every request, the
 * status table for the route's purpose (404 before any client is leased where it says so; for a slug
 * also without a publication), the market check and the schema guard, and at last a lease of the
 * practice's client, stored in the request context and released when the handler's result is
 * complete, also after an error.
 *
 * A `{ patient: true }` route first reads the membership index, so a caller without a row gets 404
 * and no client is opened, and then asks the practice database, which decides: a stale index row is
 * overruled there. With `confirmed` it looks at the account before all that, and with `published` the
 * practice needs a publication too: nobody books at a practice that took its page down.
 *
 * A `{ join: true }` route needs a published practice and a confirmed account (BR-09), and so does an
 * `{ account: true }` route, which reads the caller first.
 *
 * A `{ staff: capability }` route needs a sign-in with both factors first (`MFA_REQUIRED`, whatever
 * the index says), then a STAFF index row, and then an active membership in the practice database,
 * whose base role and practice management give the capability it names (`staff-capability.ts`, D17):
 * otherwise 403. A membership of support counts only while the installation allows support access and
 * it has not run out, whatever the index says (ADR 0005 §9.4): after that it is absent, 404.
 *
 * An `{ invitation: 'staff' }` route needs a signed-in caller and a practice that serves signed-in
 * requests, published or not; the registry check comes before any client, and the handler answers
 * every failure of the invitation with the same 404. The route's guard has verified the caller.
 *
 * A PracticeUnavailableError is answered with 503 and `Retry-After`, as is a query that fails in
 * the handler because the practice's connection failed, whose client is closed, or because its
 * pool or a row lock stayed busy. Only the practice id and the reason code are logged, and the
 * ProblemDetailsFilter writes the answer.
 */
@Injectable()
export class PracticeContextInterceptor implements NestInterceptor {
  constructor(
    private readonly resolver: PracticeResolver,
    private readonly connections: PracticeConnectionManager,
    private readonly index: PracticeAccessIndex,
    private readonly cls: ClsService<RequestContext>,
    private readonly logger: PinoLogger,
    private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {
    logger.setContext(PracticeContextInterceptor.name);
  }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const handler = context.getHandler();
    const scope = practiceScopeOf(handler);
    if (scope === undefined) return next.handle();
    const access = practiceAccessOf(handler);
    const http = context.switchToHttp();
    const response = http.getResponse<ServerResponse>();
    const params = http.getRequest<PracticeScopedRequest>().params;
    const { route, lease, listing } =
      scope === 'id'
        ? await this.leaseById(params?.practiceId, access, response)
        : await this.leaseListed(await this.listedOf(scope, params?.slug), response);
    try {
      const selfPatientId = isPatientAccess(access) ? await this.selfPatientOf(lease) : undefined;
      const staff =
        access === 'staff'
          ? await this.membershipOf(lease, practiceStaffCapabilityOf(handler))
          : undefined;
      this.cls.set('practice', {
        practice: resolvedPracticeOf(route),
        lease,
        ...(listing === undefined ? {} : { listing }),
        ...(selfPatientId === undefined ? {} : { selfPatientId }),
        ...(staff === undefined ? {} : { staff }),
      });
      bindLogFields(this.logger, { practiceId: route.id });
    } catch (error) {
      // As for the handler: a failed connection is the practice's 503, and closes its client.
      const answer = this.answerOf(error, lease, response);
      lease.release();
      throw answer;
    }
    return next.handle().pipe(
      catchError((error: unknown) => throwError(() => this.answerOf(error, lease, response))),
      finalize(() => {
        lease.release();
      }),
    );
  }

  private async leaseById(
    rawPracticeId: string | undefined,
    access: PracticeAccess | undefined,
    response: ServerResponse,
  ): Promise<LeasedPractice> {
    if (!isUuid(rawPracticeId)) throw new NotFoundException();
    const practiceId = rawPracticeId.toLowerCase();
    if (access === 'confirmed-patient' || access === 'booking-patient') {
      await this.requireConfirmedAccount();
    }
    if (isPatientAccess(access)) await this.requireIndexRow(practiceId, 'PATIENT');
    if (access === 'staff') {
      this.requireSecondFactor();
      await this.requireIndexRow(practiceId, 'STAFF');
    }
    const asksAccount = access === 'join' || access === 'account';
    const published = asksAccount || access === 'booking-patient';
    // A route for an account reads the caller first: a public route would have none. An invitation
    // needs no row and no publication: its handler checks the token and the address (M03 part 2).
    if (access === 'account' || access === 'invitation') this.actor();
    const resolution = published
      ? await this.resolver.resolvePublished(practiceId)
      : await this.resolver.resolve(practiceId, 'request');
    if (resolution.answer === 'NOT_FOUND') throw new NotFoundException();
    if (resolution.answer === 'UNAVAILABLE') {
      throw this.unavailable(new PracticeUnavailableError(practiceId, resolution.reason), response);
    }
    if (asksAccount) await this.requireConfirmedAccount();
    return this.lease(resolution.route, 'request', response);
  }

  /** The caller the guard verified: a route with an access rule cannot be public. */
  private actor(): Actor {
    const actor = this.cls.get('actor');
    if (actor === undefined) throw new UnauthorizedException();
    return actor;
  }

  /** BR-09: a session no longer means a confirmed address. */
  private async requireConfirmedAccount(): Promise<void> {
    if (!(await this.index.isVerified(this.actor().userId))) {
      throw new DomainException('EMAIL_NOT_VERIFIED');
    }
  }

  /** No row: 404, before any client is opened. Only another capacity there: 403. */
  private async requireIndexRow(practiceId: string, capacity: PracticeCapacity): Promise<void> {
    const capacities = await this.index.capacitiesOf(this.actor().userId, practiceId);
    if (capacities.length === 0) throw new NotFoundException();
    if (!capacities.includes(capacity)) throw new ForbiddenException();
  }

  /** Staff work with health data: a password alone does not reach it (ADR 0004 §7). */
  private requireSecondFactor(): void {
    if (!this.actor().amr.includes(AMR_ONE_TIME_CODE)) throw new DomainException('MFA_REQUIRED');
  }

  /**
   * The practice database decides: no active membership means the index row was stale (404), and
   * a membership without the capability the route asks is 403 (D17). A route without one admits
   * nobody.
   */
  private async membershipOf(
    lease: PracticeLease,
    capability: StaffCapability | undefined,
  ): Promise<StaffMembership> {
    const membership = await lease.client.membership.findFirst({
      where: { userId: this.actor().userId, status: 'ACTIVE' },
      select: {
        id: true,
        role: true,
        managesPractice: true,
        staffMemberId: true,
        kind: true,
        expiresAt: true,
        supportAreas: true,
      },
    });
    if (membership === null) throw new NotFoundException();
    const standing: StaffMembership = {
      membershipId: membership.id,
      role: membership.role,
      managesPractice: membership.managesPractice,
      providerId: membership.staffMemberId,
      support:
        membership.kind === 'SUPPORT'
          ? this.supportOf(membership.expiresAt, membership.supportAreas)
          : null,
    };
    if (capability === undefined || !hasCapability(capability, standing)) {
      throw new ForbiddenException();
    }
    return standing;
  }

  /** What support may still do here: nothing once it ran out, or the installation forbids it. */
  private supportOf(expiresAt: Date | null, areas: readonly SupportArea[]): SupportStanding {
    const endsAt = expiresAt === null ? undefined : instantOf(expiresAt);
    if (
      !this.env.SUPPORT_ACCESS_ENABLED ||
      endsAt === undefined ||
      Temporal.Instant.compare(endsAt, this.clock.now()) <= 0
    ) {
      throw new NotFoundException();
    }
    return { endsAt, areas };
  }

  /** The practice database decides: without a profile there, the index row was stale. */
  private async selfPatientOf(lease: PracticeLease): Promise<string> {
    const patient = await lease.client.patient.findFirst({
      where: { userId: this.actor().userId, relationship: 'SELF' },
      select: { id: true },
    });
    if (patient === null) throw new NotFoundException();
    return patient.id;
  }

  /** The practice of a public route: by the slug in its path, or the installation's own. */
  private async listedOf(
    scope: 'slug' | 'installation',
    slug: string | undefined,
  ): Promise<SlugResolution> {
    if (scope === 'installation') return this.resolver.resolveInstallation();
    if (!isPracticeSlug(slug)) throw new NotFoundException();
    return this.resolver.resolveSlug(slug);
  }

  private async leaseListed(
    resolution: SlugResolution,
    response: ServerResponse,
  ): Promise<LeasedPractice> {
    if (resolution.answer === 'NOT_FOUND') throw new NotFoundException();
    if (resolution.answer === 'UNAVAILABLE') {
      throw this.unavailable(
        new PracticeUnavailableError(resolution.practiceId, resolution.reason),
        response,
      );
    }
    const leased = await this.lease(resolution.route, 'public', response);
    return { ...leased, listing: resolution.listing };
  }

  private async lease(
    route: PracticeRoute,
    purpose: PracticePurpose,
    response: ServerResponse,
  ): Promise<LeasedPractice> {
    try {
      return { route, lease: await this.connections.acquire(route, purpose) };
    } catch (error) {
      if (error instanceof PracticeUnavailableError) throw this.unavailable(error, response);
      throw error;
    }
  }

  /**
   * What the handler's error becomes: 503 for an unavailable practice, a busy database or a failed
   * connection. Only a failed connection closes the client: a busy one is the one that still works.
   */
  private answerOf(error: unknown, lease: PracticeLease, response: ServerResponse): unknown {
    if (error instanceof PracticeUnavailableError) return this.unavailable(error, response);
    if (isDatabaseBusy(error)) {
      const busy = new PracticeUnavailableError(lease.practiceId, 'PRACTICE_BUSY', {
        cause: error,
      });
      return this.unavailable(busy, response);
    }
    if (!isConnectionFailure(error)) return error;
    this.connections.close(lease);
    const unavailable = new PracticeUnavailableError(
      lease.practiceId,
      'PRACTICE_CONNECTION_FAILED',
      { cause: error },
    );
    return this.unavailable(unavailable, response);
  }

  private unavailable(
    error: PracticeUnavailableError,
    response: ServerResponse,
  ): ServiceUnavailableException {
    this.logger.warn(
      { practiceId: error.practiceId, reasonCode: error.reason },
      'practice unavailable',
    );
    if (!response.headersSent) {
      response.setHeader('Retry-After', String(PRACTICE_RETRY_AFTER_SECONDS));
    }
    return new ServiceUnavailableException();
  }
}
