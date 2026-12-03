// Confirming a new account's e-mail with a 6-digit code, as v1 verify.html does: the
// code goes out through EmailJS and stays only in this page's memory (10 minutes, five
// tries, "Wyślij ponownie" after 30 s); the right code sets users/{uid}.emailVerified,
// the flag v1 and v2 open the app on.
import { sendVerifyCodeEmail } from '@/data/emailjs';
import { markEmailVerified } from '@/data/repos/profile';
import { checkVerifyCode, freshVerifyCode, newVerifyCode, resendWaitSeconds, type VerifyCheck, type VerifyCodeState } from '@/domain/signup';

interface Pending {
  uid: string;
  state: VerifyCodeState;
  lastSentAt: number;
}

/** One account at a time: the one on the verification screen. */
let pending: Pending | null = null;

function randomUint32(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] ?? 0;
}

export type SendResult = 'sent' | 'sendFailed';

/** v1 sendCode(): a new code replaces the old one, then the e-mail. */
export async function sendVerificationCode(uid: string, email: string, userName: string, now = Date.now()): Promise<SendResult> {
  const code = newVerifyCode(randomUint32());
  pending = { uid, state: freshVerifyCode(code, now), lastSentAt: now };
  try {
    await sendVerifyCodeEmail(email, userName, code);
    return 'sent';
  } catch {
    return 'sendFailed';
  }
}

/**
 * v1 sends a code each time verify.html opens; here once per start of the app, so the
 * screen coming back (a language change, the profile updating) does not send another.
 * Resolves to null when a code for this account is already on its way.
 */
export function startVerification(uid: string, email: string, userName: string, now = Date.now()): Promise<SendResult> | null {
  if (pending?.uid === uid) return null;
  return sendVerificationCode(uid, email, userName, now);
}

/** Seconds until "Wyślij ponownie" works again. */
export function resendWait(uid: string, now = Date.now()): number {
  return resendWaitSeconds(pending?.uid === uid ? pending.lastSentAt : null, now);
}

export type ConfirmResult = { check: Exclude<VerifyCheck, { kind: 'ok' }> } | { check: { kind: 'ok' }; saved: Promise<void> };

/**
 * v1 confirmCode(). The right code writes the flag without waiting for the server: the
 * live profile opens the app at once, and a rejected `saved` is the screen's to report.
 */
export function confirmVerificationCode(uid: string, input: string, now = Date.now()): ConfirmResult {
  const state: VerifyCodeState = pending?.uid === uid ? pending.state : { code: null, expires: 0, attempts: 0 };
  const result = checkVerifyCode(input, state, now);
  if (pending?.uid === uid) pending = { ...pending, state: result.state };
  if (result.check.kind !== 'ok') return { check: result.check };
  const saved = markEmailVerified(uid);
  // Forgotten once written; after a failed write the same code can be tried again.
  saved.then(
    () => {
      if (pending?.uid === uid) pending = null;
    },
    () => undefined,
  );
  return { check: result.check, saved };
}
