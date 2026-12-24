import { useEffect, useState } from 'preact/hooks';
import { GatePage } from '@/features/auth/GatePage';
import { BroadcastBanner } from '@/features/broadcasts/BroadcastBanner';
import { DraftsReview } from '@/features/offline/DraftsReview';
import { generalRate } from '@/domain/points';
import { language, t } from '@/i18n';
import { isLocked } from '@/stores/accounts';
import { findParentChildren } from '@/stores/parent';
import { session } from '@/stores/session';
import { AppShell } from './AppShell';
import { BootScreen } from './BootScreen';
import { ComingSoonPage } from './ComingSoonPage';
import { CrashBoundary } from './CrashBoundary';
import { sessionGate, type Gate } from './gates';
import { LazyView } from './LazyView';
import { ToastHost } from '@/ui/components/ToastHost';
import { DEFAULT_PATH, featureOn, isBareRoute, resolveRoute } from './registry';
import { currentPath, navigate } from './router';
import { signOut, switchTo } from './sign-out';
import { markWelcomeSeen, welcomeSeen } from './welcome';

const loadLoginPage = () => import('@/features/auth/LoginPage');
const loadSetupPage = () => import('@/features/auth/SetupPage');
const loadVerifyPage = () => import('@/features/auth/VerifyPage');
const loadCreatingProfilePage = () => import('@/features/auth/CreatingProfilePage');
const loadLockPage = () => import('@/features/auth/LockPage');
const loadParentPage = () => import('@/features/parent/ParentPage');
const loadWelcomePage = () => import('@/features/welcome/WelcomePage');

/**
 * A parent needs no LifeXP profile of their own (v1 parent.html: any signed-in
 * e-mail): #/parent opens before the profile gates, on a plain page with sign-out.
 */
const PARENT_PATH = '/parent';
const parentBeforeGates = (gate: Gate) => gate.kind === 'finishSetup' || gate.kind === 'setup' || gate.kind === 'verify';

function ParentAlone() {
  return (
    <div class="parent-alone">
      <header class="parent-alone__top">
        <h1 class="parent-alone__title">{t('nav.parent')}</h1>
        <button type="button" class="parent-alone__sign-out" onClick={signOut}>
          {t('nav.signOut')}
        </button>
      </header>
      <main class="parent-alone__main">
        <LazyView load={loadParentPage} props={{ path: PARENT_PATH, params: {}, navigate }} fallback={<BootScreen />} />
      </main>
    </div>
  );
}

/** `#/signup` opens the sign-up form; any other address the login (and is kept for after it). */
const SIGNUP_PATH = '/signup';

function gateTitle(gate: Gate, path: string): string {
  switch (gate.kind) {
    case 'login':
      return t(path === SIGNUP_PATH ? 'auth.signup.title' : 'auth.title');
    case 'verify':
    case 'finishSetup':
    case 'failed':
      return t(`auth.${gate.kind}.title`);
    case 'setup':
      return t('setup.title');
    default:
      return '';
  }
}

/**
 * Each gate's screen is its own chunk. `key`: a new gate mounts a new LazyView, so the
 * previous gate's screen never renders, even for a frame, with the next gate's props.
 */
function GateScreen({ gate, path }: { gate: Exclude<Gate, { kind: 'ready' }>; path: string }) {
  switch (gate.kind) {
    case 'boot':
      return <BootScreen />;
    case 'login':
      return (
        <LazyView
          key={gate.kind}
          load={loadLoginPage}
          props={{
            mode: path === SIGNUP_PATH ? ('signup' as const) : ('login' as const),
            // Each form has its own address; back from sign-up to the login lands on Today.
            onModeChange: (mode: 'login' | 'signup') =>
              navigate(mode === 'signup' ? SIGNUP_PATH : DEFAULT_PATH, { replace: true }),
          }}
          fallback={<BootScreen />}
        />
      );
    case 'verify':
      return (
        <LazyView
          key={gate.kind}
          load={loadVerifyPage}
          props={{ uid: gate.user.uid, email: gate.user.email, name: gate.profile.name, onSignOut: signOut }}
          fallback={<BootScreen />}
        />
      );
    case 'finishSetup':
      return <LazyView key={gate.kind} load={loadCreatingProfilePage} props={{ user: gate.user, onSignOut: signOut }} fallback={<BootScreen />} />;
    case 'setup':
      return (
        <LazyView
          key={gate.kind}
          load={loadSetupPage}
          props={{ step: gate.step, uid: gate.user.uid, onSignOut: signOut }}
          fallback={<BootScreen />}
        />
      );
    case 'failed':
      return <GatePage onSignOut={gate.signedIn ? signOut : undefined} />;
  }
}

export function App() {
  // A language change (from the profile) re-renders every translated string.
  void language.value;
  const gate = sessionGate(session.value);
  const path = currentPath.value;
  const route = resolveRoute(path);
  const alone = path === PARENT_PATH && parentBeforeGates(gate);

  // Who is a parent (some child entered this e-mail): the menu lists "Rodzic" only then.
  const email = session.value.status === 'signedIn' ? session.value.user.email : null;
  const verified = session.value.status === 'signedIn' && session.value.user.emailVerified;
  useEffect(() => {
    if (email !== null) findParentChildren(email, verified);
  }, [email, verified]);

  // Unknown or empty hash → Today, without leaving a history entry behind. The
  // hash is kept while signed out, so login lands where the link pointed. A module
  // turned off in Settings is not opened either (v1 showPage), whatever the link.
  const off = gate.kind === 'ready' && route !== null && !featureOn(route.feature, gate.profile);
  // #/signup is no screen of the app: it only opens the sign-up form while signed out.
  const unknown = route === null && !(path === SIGNUP_PATH && (gate.kind === 'login' || gate.kind === 'boot'));
  useEffect(() => {
    if (unknown || off) navigate(DEFAULT_PATH, { replace: true });
  }, [unknown, off]);

  // M4 (local days) for an account that has not had it yet (PLAN.md 5.4, C3).
  const readyProfile = gate.kind === 'ready' ? gate.profile : null;
  const readyUid = gate.kind === 'ready' ? gate.user.uid : null;
  useEffect(() => {
    // Loaded on demand: it needs Firestore, which stays out of the first chunk (PERF.md).
    if (readyUid && readyProfile) {
      void import('@/services/migrations').then(({ runStartupMigrations }) => runStartupMigrations(readyUid, readyProfile)).catch(() => undefined);
    }
  }, [readyUid, readyProfile?.dayKeyMode]);

  // "Co nowego" (C3): the first time v2 opens for this account on this device, before the app.
  // Read before the first frame of the app, so the shell never flashes under it.
  const [, setWelcomeDone] = useState(0);
  const welcome = gate.kind === 'ready' && !alone && !welcomeSeen(gate.user.uid);

  const locked = session.value.status === 'signedIn' && isLocked(session.value.user.uid);
  const title = locked ? t('accounts.locked') : alone ? t('nav.parent') : gate.kind === 'ready' ? (route ? t(route.feature.labelKey) : '') : gateTitle(gate, path);
  useEffect(() => {
    document.title = title ? `${title} · ${t('app.name')}` : t('app.name');
  }, [title]);

  // A PIN on the account in use (ac-1): asked before anything of it shows.
  if (locked && session.value.status === 'signedIn') {
    const { user } = session.value;
    return <LazyView load={loadLockPage} props={{ uid: user.uid, email: user.email, onSignOut: signOut, onSwitch: switchTo }} fallback={<BootScreen />} />;
  }
  if (alone) return <ParentAlone />;
  if (gate.kind !== 'ready') return <GateScreen gate={gate} path={path} />;
  if (!route || off) return null;
  if (welcome) {
    return (
      <LazyView
        load={loadWelcomePage}
        props={{
          onDone: () => {
            markWelcomeSeen(gate.user.uid);
            setWelcomeDone((n) => n + 1);
            navigate(DEFAULT_PATH, { replace: true });
          },
        }}
        fallback={<BootScreen />}
      />
    );
  }

  // A full-screen route (the reader's reading view) has no menu or bars; it brings its own Back.
  if (isBareRoute(route) && route.feature.view) {
    return (
      <div class="bare-screen">
        <CrashBoundary path={path}>
          <LazyView load={route.feature.view} props={{ path, params: route.params, navigate }} fallback={<BootScreen />} />
        </CrashBoundary>
        <ToastHost />
      </div>
    );
  }

  const account = { uid: gate.user.uid, name: gate.profile.name, email: gate.user.email };
  return (
    <AppShell
      title={title}
      activeId={route.feature.id}
      path={path}
      account={account}
      modules={gate.profile}
      onSignOut={signOut}
      onSwitch={switchTo}
    >
      <CrashBoundary path={path}>
        {route.feature.view ? (
          <LazyView load={route.feature.view} props={{ path, params: route.params, navigate }} />
        ) : (
          <ComingSoonPage feature={route.feature} />
        )}
      </CrashBoundary>
      <BroadcastBanner />
      <DraftsReview
        uid={gate.user.uid}
        rate={generalRate(gate.profile.rateGeneral.zloty, gate.profile.rateGeneral.points)}
      />
    </AppShell>
  );
}
