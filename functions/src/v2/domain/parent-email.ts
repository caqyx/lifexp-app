// GENERATED from v2/src/domain/parent-email.ts by `npm run gen:shared-domain --prefix v2`. Do not edit here:
// change v2/src/domain/parent-email.ts and regenerate (a v2 test fails while this copy is stale).
// The parent's e-mail on a supervised account (docs/v2/PLAN.md 9.1, 6-4 and sec-1): the
// server sends a 6-digit code to the address and checks it. Only an address confirmed
// that way counts: for the parent's view, the weekly report and the alerts.

export type ParentEmailState =
  | { kind: 'none' }
  /** A code was sent to this address and waits to be typed. */
  | { kind: 'pending'; email: string }
  | { kind: 'verified'; email: string }
  /** Typed, but the server has not confirmed it with a code. */
  | { kind: 'unverified'; email: string };

/**
 * When the parent's address was confirmed, or null. `parentEmail` and `parentEmailVerifiedAt`
 * are written by the account itself and prove nothing; `verifiedParentEmail` only by the
 * server, after the code (firestore.rules, sec-1), and it has to be the address in use.
 */
export function parentVerifiedAt(data: Readonly<Record<string, unknown>>): string | null {
  const { parentEmail, verifiedParentEmail, parentEmailVerifiedAt } = data;
  if (typeof parentEmail !== 'string' || parentEmail === '' || parentEmail.toLowerCase() !== verifiedParentEmail) return null;
  return typeof parentEmailVerifiedAt === 'string' && parentEmailVerifiedAt !== '' ? parentEmailVerifiedAt : null;
}

/** v1 updateParentEmailUI(), in its order: a pending code wins. */
export function parentEmailState(profile: {
  parentEmail: string;
  parentEmailVerifiedAt: string | null;
  pendingParentEmail: string | null;
}): ParentEmailState {
  if (profile.pendingParentEmail) return { kind: 'pending', email: profile.pendingParentEmail };
  if (profile.parentEmail && profile.parentEmailVerifiedAt) return { kind: 'verified', email: profile.parentEmail };
  if (profile.parentEmail) return { kind: 'unverified', email: profile.parentEmail };
  return { kind: 'none' };
}

/** v1 /\S+@\S+\.\S+/ on the trimmed address. */
export function parentEmailProblem(email: string): 'invalid' | null {
  return /\S+@\S+\.\S+/.test(email.trim()) ? null : 'invalid';
}
