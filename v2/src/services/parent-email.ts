// The parent's e-mail and the weekly report (docs/v2/PLAN.md 9.1, 6-4 and sec-1). The code
// is made, sent and checked by the functions sendParentEmailCode / verifyParentEmailCode:
// only they can confirm an address (verifiedParentEmail, firestore.rules), so nothing
// here writes one.
import { cancelParentEmailVerification, setAutoReport, setParentAlerts } from '@/data/repos/profile';
import { parentEmailProblem } from '@/domain/parent-email';

export type SendProblem = 'invalid' | 'sendFailed' | 'rateLimited';
export type VerifyProblem = 'noPending' | 'expired' | 'invalid' | 'locked';

/** Resolves once the code is on its way. */
export async function sendParentCode(email: string, lang = 'pl'): Promise<SendProblem | null> {
  if (parentEmailProblem(email)) return 'invalid';
  const { callSendParentEmailCode } = await import('@/data/functions');
  const reason = await callSendParentEmailCode(email.trim(), lang);
  return reason === null || reason === 'invalid' || reason === 'rateLimited' ? reason : 'sendFailed';
}

/** null: the address is confirmed. Rejects when the server could not be asked. */
export async function verifyParentCode(input: string, lang = 'pl'): Promise<VerifyProblem | null> {
  const { callVerifyParentEmailCode } = await import('@/data/functions');
  const reason = await callVerifyParentEmailCode(input.trim(), lang);
  switch (reason) {
    case null:
    case 'noPending':
    case 'expired':
    case 'locked':
      return reason;
    case 'wrongCode':
    case 'invalid':
      return 'invalid';
    default:
      throw new Error('verifyParentEmailCode failed');
  }
}

export function cancelParentCode(uid: string): Promise<void> {
  return cancelParentEmailVerification(uid);
}

export function saveAutoReport(uid: string, on: boolean): Promise<void> {
  return setAutoReport(uid, on);
}

export function saveParentAlerts(uid: string, on: boolean): Promise<void> {
  return setParentAlerts(uid, on);
}
