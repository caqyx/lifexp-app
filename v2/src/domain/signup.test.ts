import { describe, expect, it } from 'vitest';
import {
  checkVerifyCode,
  freshVerifyCode,
  newProfileData,
  newVerifyCode,
  resendWaitSeconds,
  signUpProblem,
  VERIFY_CODE_TTL_MS,
  VERIFY_MAX_ATTEMPTS,
} from './signup';

const NOW = new Date('2026-12-03T10:00:00.000Z');

describe('signUpProblem', () => {
  const form = { name: 'Ola', email: 'ola@test.lifexp', password: 'sekret1', parentEmail: '' };

  it('asks for the required fields first, then a 6-character password, as v1', () => {
    expect(signUpProblem(form)).toBeNull();
    expect(signUpProblem({ ...form, name: '  ' })).toBe('fillRequired');
    expect(signUpProblem({ ...form, email: '' })).toBe('fillRequired');
    expect(signUpProblem({ ...form, password: '' })).toBe('fillRequired');
    expect(signUpProblem({ ...form, password: '12345' })).toBe('weakPassword');
    expect(signUpProblem({ ...form, password: '123456' })).toBeNull();
  });

  it("takes an empty parent's address, and one that looks like an address", () => {
    expect(signUpProblem({ ...form, parentEmail: '   ' })).toBeNull();
    expect(signUpProblem({ ...form, parentEmail: 'mama@poczta.pl' })).toBeNull();
    expect(signUpProblem({ ...form, parentEmail: 'mama' })).toBe('invalidParentEmail');
  });
});

describe('newProfileData', () => {
  const base = { displayName: null, email: 'ola@test.lifexp', authEmailVerified: false, lang: 'pl' as const, now: NOW };

  it("writes v1's createUserProfile fields, field for field, plus the language", () => {
    expect(newProfileData({ ...base, name: ' Ola ', parentEmail: ' mama@poczta.pl ' })).toEqual({
      name: 'Ola',
      email: 'ola@test.lifexp',
      parentEmail: 'mama@poczta.pl',
      createdAt: '2026-12-03T10:00:00.000Z',
      points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
      emailVerified: false,
      lang: 'pl',
    });
  });

  it('takes the Google name, then "Użytkownik", and trusts what Auth says about the address', () => {
    const google = newProfileData({ ...base, displayName: 'Ola Nowak', authEmailVerified: true, lang: 'en' });
    expect(google).toMatchObject({ name: 'Ola Nowak', parentEmail: '', emailVerified: true, lang: 'en' });
    expect(newProfileData(base).name).toBe('Użytkownik');
    expect(newProfileData({ ...base, name: '', displayName: '  ' }).name).toBe('Użytkownik');
  });

  it("keeps the name within v1's 30 characters", () => {
    expect(newProfileData({ ...base, displayName: 'x'.repeat(40) }).name).toHaveLength(30);
  });
});

describe('the e-mail code', () => {
  it('has six digits with leading zeros', () => {
    expect(newVerifyCode(0)).toBe('000000');
    expect(newVerifyCode(42)).toBe('000042');
    expect(newVerifyCode(4_294_967_295)).toBe('967295');
  });

  const now = NOW.getTime();
  const state = freshVerifyCode('123456', now);

  it('is checked in v1 order: six digits, not expired, the same digits', () => {
    expect(checkVerifyCode('12345', state, now).check).toEqual({ kind: 'format' });
    expect(checkVerifyCode('abcdef', state, now).check).toEqual({ kind: 'format' });
    expect(checkVerifyCode('123456', state, now + VERIFY_CODE_TTL_MS + 1).check).toEqual({ kind: 'expired' });
    expect(checkVerifyCode('123456', { ...state, code: null }, now).check).toEqual({ kind: 'expired' });
    expect(checkVerifyCode(' 123456 ', state, now + VERIFY_CODE_TTL_MS).check).toEqual({ kind: 'ok' });
  });

  it('counts wrong codes and throws the code away at the fifth', () => {
    let current = state;
    for (let left = VERIFY_MAX_ATTEMPTS - 1; left >= 1; left--) {
      const result = checkVerifyCode('000000', current, now);
      expect(result.check).toEqual({ kind: 'wrong', attemptsLeft: left });
      current = result.state;
    }
    const last = checkVerifyCode('000000', current, now);
    expect(last.check).toEqual({ kind: 'locked' });
    expect(last.state.code).toBeNull();
    // Even the right code no longer works: a new one has to be sent.
    expect(checkVerifyCode('123456', last.state, now).check).toEqual({ kind: 'expired' });
  });

  it('can be sent again 30 s after the last send', () => {
    expect(resendWaitSeconds(null, now)).toBe(0);
    expect(resendWaitSeconds(now, now)).toBe(30);
    expect(resendWaitSeconds(now, now + 29_001)).toBe(1);
    expect(resendWaitSeconds(now, now + 30_000)).toBe(0);
  });
});
