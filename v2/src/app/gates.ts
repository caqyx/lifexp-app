// What the app shows before any module screen: the boot gates of v1 (core.js), in
// v1's order, all answered in v2 itself (docs/v2/PLAN.md 9.1, stages 4b and C1): the
// missing profile is created, the e-mail confirmed with a code, then the account mode
// and the module survey.
import type { Profile, SessionUser } from '@/domain/profile';
import type { Session } from '@/stores/session';

export type Gate =
  | { kind: 'boot' }
  | { kind: 'failed'; signedIn: boolean }
  | { kind: 'login' }
  /** E-mail+password account not confirmed yet (v1 verify.html): the 6-digit code. */
  | { kind: 'verify'; user: SessionUser; profile: Profile }
  /** No profile yet: it is created from the account (v1 core.js loadProfile). */
  | { kind: 'finishSetup'; user: SessionUser }
  /** v1's account-mode step, then its module survey, not done yet. */
  | { kind: 'setup'; step: 'accountMode' | 'modules'; user: SessionUser; profile: Profile }
  | { kind: 'ready'; user: SessionUser; profile: Profile };

export function sessionGate(session: Session): Gate {
  switch (session.status) {
    case 'loading':
      return { kind: 'boot' };
    case 'failed':
      return { kind: 'failed', signedIn: false };
    case 'signedOut':
      return { kind: 'login' };
    case 'signedIn': {
      const { user, profile } = session;
      if (profile === 'loading') return { kind: 'boot' };
      if (profile === 'error') return { kind: 'failed', signedIn: true };
      if (profile === null) return { kind: 'finishSetup', user };
      // v1 trusts either flag; when only Auth has it, v1 copies it on its next start.
      if (!profile.emailVerified && !user.emailVerified) return { kind: 'verify', user, profile };
      if (!profile.accountModeChosen) return { kind: 'setup', step: 'accountMode', user, profile };
      if (!profile.modulesChosen) return { kind: 'setup', step: 'modules', user, profile };
      return { kind: 'ready', user, profile };
    }
  }
}
