import { describe, expect, it } from 'vitest';
import { parentEmailProblem, parentEmailState, parentVerifiedAt } from './parent-email';

describe('parentEmailState', () => {
  const none = { parentEmail: '', parentEmailVerifiedAt: null, pendingParentEmail: null };

  it('shows a pending code first, then a verified address, then one saved before verification', () => {
    expect(parentEmailState(none)).toEqual({ kind: 'none' });
    expect(parentEmailState({ ...none, pendingParentEmail: 'b@x.pl', parentEmail: 'a@x.pl', parentEmailVerifiedAt: 't' })).toEqual({
      kind: 'pending',
      email: 'b@x.pl',
    });
    expect(parentEmailState({ ...none, parentEmail: 'a@x.pl', parentEmailVerifiedAt: 't' })).toEqual({ kind: 'verified', email: 'a@x.pl' });
    expect(parentEmailState({ ...none, parentEmail: 'a@x.pl' })).toEqual({ kind: 'unverified', email: 'a@x.pl' });
  });
});

describe('parentEmailProblem', () => {
  it("takes what v1's pattern takes", () => {
    expect(parentEmailProblem(' mama@poczta.pl ')).toBeNull();
    expect(parentEmailProblem('mama@poczta')).toBe('invalid');
    expect(parentEmailProblem('')).toBe('invalid');
  });
});

describe('parentVerifiedAt', () => {
  const at = '2026-12-25T10:00:00.000Z';
  const confirmed = { parentEmail: 'Mama@poczta.pl', verifiedParentEmail: 'mama@poczta.pl', parentEmailVerifiedAt: at };
  it('is the time the server confirmed the address in use', () => {
    expect(parentVerifiedAt(confirmed)).toBe(at);
  });
  it('trusts nothing the account can write itself', () => {
    expect(parentVerifiedAt({ parentEmail: 'mama@poczta.pl', parentEmailVerifiedAt: at })).toBeNull();
    // Confirmed once, then changed by hand to another address.
    expect(parentVerifiedAt({ ...confirmed, parentEmail: 'ktos@poczta.pl' })).toBeNull();
    expect(parentVerifiedAt({ parentEmail: '', verifiedParentEmail: '', parentEmailVerifiedAt: at })).toBeNull();
    expect(parentVerifiedAt({})).toBeNull();
  });
});
