import { Prisma } from '../../src/generated/practice/client.js';

/** A raw query as a service wrote it, for a mock of `$queryRaw`. */
export interface RawQuery {
  /** With `?` for each value, and the text of the conditions it holds. */
  readonly sql: string;
  readonly values: readonly unknown[];
}

export function rawQueryOf(strings: TemplateStringsArray, values: readonly unknown[]): RawQuery {
  const { sql, values: flat } = Prisma.sql(strings, ...values);
  return { sql, values: flat };
}
