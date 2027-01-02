import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { RequestContext } from '../../common/context/request-context.js';
import { requirePracticeContext } from '../../common/tenancy/practice-context.js';
import { RunningLimit } from '../../common/tenancy/running-limit.js';
import { ENV } from '../../config/env.module.js';
import type { Env } from '../../config/env.schema.js';

/**
 * How many looks at a practice's log are under way at a time: its pages, its export and its summary
 * together. Each can read a year of it, so one connection of the practice stays free for the front
 * desk and for bookings. More is 429 with a time, before anything is read or audited.
 */
@Injectable()
export class AuditLogLimit {
  private readonly running = new RunningLimit();

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly cls: ClsService<RequestContext>,
  ) {}

  run<T>(look: () => Promise<T>): Promise<T> {
    const { practice } = requirePracticeContext(this.cls);
    return this.running.run(practice.id, Math.max(1, this.env.PRACTICE_POOL_MAX - 1), look);
  }
}
