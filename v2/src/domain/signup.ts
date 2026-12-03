// Creating an account and confirming its e-mail, as v1 does it (index.html
// registerEmail/createUserProfile, core.js loadProfile, verify.html): the same
// checks, the same users/{uid} document and the same 6-digit code rules.

/** v1's name for a profile without one (index.html, core.js). */
export const DEFAULT_PROFILE_NAME = 'Użytkownik';

/** v1 register form: maxlength of each field. */
export const SIGNUP_LIMITS = { name: 30, email: 254, password: 128 } as const;

/** Firebase's own minimum, which v1 checks first ("Hasło musi mieć minimum 6 znaków."). */
export const PASSWORD_MIN_LENGTH = 6;

export interface SignUpForm {
  name: string;
  email: string;
  password: string;
  /** Optional in v1's form; '' = none. */
  parentEmail: string;
}

export type SignUpProblem = 'fillRequired' | 'weakPassword' | 'invalidParentEmail';

/** v1 registerEmail(), its checks in its order; the optional parent's address must look like one. */
export function signUpProblem(form: SignUpForm): SignUpProblem | null {
  if (!form.name.trim() || !form.email.trim() || !form.password) return 'fillRequired';
  if (form.password.length < PASSWORD_MIN_LENGTH) return 'weakPassword';
  const parent = form.parentEmail.trim();
  if (parent && !/\S+@\S+\.\S+/.test(parent)) return 'invalidParentEmail';
  return null;
}

/** What the new profile is made of: the form (e-mail sign-up) or the Auth account alone (Google, self-heal). */
export interface NewProfileInput {
  /** The name typed in the form; absent for Google and for the self-heal. */
  name?: string;
  parentEmail?: string;
  /** Auth's displayName (Google's name), used when no name was typed. */
  displayName: string | null;
  email: string;
  /** Firebase trusts Google accounts; e-mail + password ones confirm with a code. */
  authEmailVerified: boolean;
  /** The language the person used while signing up (v1 copies the device's language to the profile on its first start). */
  lang: 'pl' | 'en';
  now: Date;
}

/** users/{uid} as v1 creates it, field for field, plus `lang`, which v1 itself writes on its first start. */
export interface NewProfileData {
  name: string;
  email: string;
  parentEmail: string;
  createdAt: string;
  points: { total: number; earnedAllTime: number; spentAllTime: number };
  emailVerified: boolean;
  lang: 'pl' | 'en';
}

export function newProfileData(input: NewProfileInput): NewProfileData {
  const name = input.name?.trim() || input.displayName?.trim() || DEFAULT_PROFILE_NAME;
  return {
    name: name.slice(0, SIGNUP_LIMITS.name),
    email: input.email,
    parentEmail: input.parentEmail?.trim() ?? '',
    createdAt: input.now.toISOString(),
    points: { total: 0, earnedAllTime: 0, spentAllTime: 0 },
    emailVerified: input.authEmailVerified,
    lang: input.lang,
  };
}

// ── The e-mail code (v1 verify.html) ──

/** v1 CODE_TTL_MS: 10 minutes. */
export const VERIFY_CODE_TTL_MS = 10 * 60 * 1000;
/** v1 MAX_ATTEMPTS: the fifth wrong code throws the code away. */
export const VERIFY_MAX_ATTEMPTS = 5;
/** v1 RESEND_COOLDOWN_MS: "Wyślij ponownie" waits 30 s after each send. */
export const VERIFY_RESEND_COOLDOWN_MS = 30 * 1000;

/** v1 genCode(): a random 32-bit number modulo a million, six digits with leading zeros. */
export function newVerifyCode(random32: number): string {
  return String(random32 % 1_000_000).padStart(6, '0');
}

/** The code waiting to be typed, kept only in memory (as in v1); null = none or thrown away. */
export interface VerifyCodeState {
  code: string | null;
  /** ms since epoch. */
  expires: number;
  attempts: number;
}

export function freshVerifyCode(code: string, now: number): VerifyCodeState {
  return { code, expires: now + VERIFY_CODE_TTL_MS, attempts: 0 };
}

export type VerifyCheck =
  | { kind: 'ok' }
  | { kind: 'format' }
  | { kind: 'expired' }
  | { kind: 'locked' }
  | { kind: 'wrong'; attemptsLeft: number };

/** v1 confirmCode(): its checks in its order, with the state after the attempt. */
export function checkVerifyCode(input: string, state: VerifyCodeState, now: number): { check: VerifyCheck; state: VerifyCodeState } {
  const value = input.trim();
  if (!/^\d{6}$/.test(value)) return { check: { kind: 'format' }, state };
  if (!state.code || now > state.expires) return { check: { kind: 'expired' }, state };
  if (value === state.code) return { check: { kind: 'ok' }, state };
  const attempts = state.attempts + 1;
  if (attempts >= VERIFY_MAX_ATTEMPTS) return { check: { kind: 'locked' }, state: { ...state, code: null, attempts } };
  return { check: { kind: 'wrong', attemptsLeft: VERIFY_MAX_ATTEMPTS - attempts }, state: { ...state, attempts } };
}

/** Whole seconds until "Wyślij ponownie" works again; 0 = now. */
export function resendWaitSeconds(lastSentAt: number | null, now: number): number {
  if (lastSentAt === null) return 0;
  return Math.max(0, Math.ceil((lastSentAt + VERIFY_RESEND_COOLDOWN_MS - now) / 1000));
}
