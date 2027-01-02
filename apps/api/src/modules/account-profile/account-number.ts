/**
 * What the sealed insurance number of an account is bound to: its account and its field. The one
 * place that names it, for saving the details (D16) and for joining a practice, which opens it.
 */
export function accountNumberContextOf(userId: string): string {
  return `account-profile:${userId}:insurance-number`;
}
