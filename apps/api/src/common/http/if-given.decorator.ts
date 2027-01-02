import { ValidateIf } from 'class-validator';

/**
 * Checks a field only when the request names it. `@IsOptional()` lets null through as well: where
 * null means nothing, it would reach the service as a value that no type speaks of.
 */
export const IfGiven = (): PropertyDecorator =>
  ValidateIf((_, value: unknown) => value !== undefined);
