// App shell (docs/v2/PLAN.md 7.3, 7.4). Below 840 px: a tab bar at the bottom
// (Today, Chores, "+", Money, Menu; D10) and the full menu as a drawer that behaves
// like ChatGPT's: the content card slides right and reveals the menu underneath;
// it follows the finger and settles by momentum. From 840 px the menu is a
// persistent sidebar and there is no tab bar. Only the shell uses position: fixed.
import type { ComponentChildren, ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isModuleOn, type ModuleChoice } from '@/domain/modules';
import { t } from '@/i18n';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { Reminders } from '@/features/notifications/Reminders';
import type { Navigate } from '@/lib/route-match';
import { requestExusFocus } from '@/stores/exusFocus';
import { account as currentAccount } from '@/stores/session';
import { BannerHost } from '@/ui/components/BannerHost';
import { ToastHost } from '@/ui/components/ToastHost';
import { useLiquidGlass } from '@/ui/glass/useLiquidGlass';
import { playEnter } from '@/ui/motion';
import { dragProgress, releaseVelocity, settlesOpen, TAP_SLOP, type DragSample } from '@/lib/gesture';
import { AddSheet } from './AddSheet';
import type { Account } from './AccountMenu';
import { NavMenu } from './NavMenu';
import { SyncNote } from './SyncNote';
import { TabBar } from './TabBar';
import { isViewSwitch, type ModuleId } from './registry';
import { navigate } from './router';
import { isExpanded, isStandalone } from './viewport';

interface Drag {
  pointerId: number;
  startX: number;
  startProgress: number;
  /** Drawer width in px: dragging this far moves from closed to open. */
  offset: number;
  samples: DragSample[];
  moved: boolean;
}

/**
 * How the next open/close animates (shell.css): 'tap' starts from rest,
 * 'settle' continues a drag at the finger's speed.
 */
type Motion = 'tap' | 'settle';

/** Opening the drawer adds a history entry, so the system Back closes it (PLAN.md 4.7). */
const DRAWER_STATE_KEY = 'lifexpDrawer';

const TOPBAR_GLASS_EDGES = { top: false, right: false, bottom: true, left: false };

function drawerEntryOnTop(): boolean {
  const state: unknown = history.state;
  return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[DRAWER_STATE_KEY] === true;
}

interface AppShellProps {
  title: string;
  activeId: ModuleId;
  /** Current path; a change scrolls the new screen to the top. */
  path: string;
  account: Account;
  /** The modules the person uses (domain/modules): the menu, tab bar and "+" show only these. */
  modules: ModuleChoice;
  onSignOut: () => void;
  onSwitch: (uid: string) => void;
  children: ComponentChildren;
}

export function AppShell({ title, activeId, path, account, modules, onSignOut, onSwitch, children }: AppShellProps) {
  const drawerMode = !isExpanded.value;
  // Achievements are recorded on every screen; its code comes after the shell is up.
  const [Recorder, setRecorder] = useState<ComponentType<{ navigate: Navigate }> | null>(null);
  useEffect(() => {
    import('@/features/shared/AchievementRecorder').then((module) => setRecorder(() => module.default)).catch(() => {});
  }, []);
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [standalone] = useState(isStandalone);
  // v1 offline banner: new entries become drafts while there is no connection.
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    addEventListener('online', update);
    addEventListener('offline', update);
    return () => {
      removeEventListener('online', update);
      removeEventListener('offline', update);
    };
  }, []);
  // Ctrl/Cmd+K: Ex-us from anywhere, with the field focused (PLAN.md 6.10). Not while a layer is open.
  const exusOn = isModuleOn('aichat', modules);
  const uid = currentAccount.value?.user.uid ?? null;
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => {
    if (!exusOn) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (pathRef.current !== '/exus') navigate('/exus');
      requestExusFocus();
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, [exusOn]);
  const openRef = useRef(false);
  const wasOpen = useRef(false);
  const drag = useRef<Drag | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const lastPath = useRef<string | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const topbarRef = useRef<HTMLElement>(null);
  // Liquid glass (iOS theme): the top bar is glued to the top, so only its lower edge is a lens.
  useLiquidGlass(topbarRef, { edges: TOPBAR_GLASS_EDGES, bezel: 14 });

  // The drawer position lives in one CSS variable, written directly (not through
  // render) so dragging does not re-render the page 60 times per second.
  const setProgress = (progress: number) => shellRef.current?.style.setProperty('--drawer-progress', String(progress));
  const setMotion = (motion: Motion) => {
    if (shellRef.current) shellRef.current.dataset.motion = motion;
  };

  const openDrawer = (motion: Motion = 'tap') => {
    setMotion(motion);
    if (openRef.current) return setProgress(1);
    openRef.current = true;
    history.pushState({ [DRAWER_STATE_KEY]: true }, '', location.href);
    setOpen(true);
  };

  const closeDrawer = (motion: Motion = 'tap') => {
    setMotion(motion);
    if (!openRef.current) return setProgress(0);
    openRef.current = false;
    setOpen(false);
    if (drawerEntryOnTop()) history.back();
  };

  const selectPath = (target: string) => {
    // A choice made in the open drawer replaces its history entry: Back from the
    // new screen goes to the previous screen, not to the drawer.
    const replace = openRef.current && drawerEntryOnTop();
    setMotion('tap');
    openRef.current = false;
    setOpen(false);
    navigate(target, { replace });
  };

  useLayoutEffect(() => setProgress(open ? 1 : 0), [open]);

  // System Back while open.
  useEffect(() => {
    const onPopState = () => {
      if (openRef.current && !drawerEntryOnTop()) {
        setMotion('tap');
        openRef.current = false;
        setOpen(false);
      }
    };
    addEventListener('popstate', onPopState);
    return () => removeEventListener('popstate', onPopState);
  }, []);

  // Layout effect: listening from the frame the drawer first shows, so no key is lost.
  useLayoutEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, [open]);

  // Growing past 840 px turns the drawer into the sidebar.
  useEffect(() => {
    if (!drawerMode && openRef.current) closeDrawer();
  }, [drawerMode]);

  // Focus: into the menu on open, back to the Menu button on close.
  useEffect(() => {
    if (open) navRef.current?.querySelector<HTMLElement>('.nav__link')?.focus();
    else if (wasOpen.current) menuButtonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // Layout effect: the new screen starts rising before its first frame is painted,
  // so it never shows for a frame in its final place and then jumps.
  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
    scrollTo(0, 0);
    // Every screen change, including the first one after start, rises into place.
    // Switching views of one screen does not: its switch slides and the view's
    // content comes in by itself (ui/ViewSwitch ViewPanel).
    if (!isViewSwitch(lastPath.current, path)) playEnter(mainRef.current);
    lastPath.current = path;
  }, [path]);

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startProgress: openRef.current ? 1 : 0,
      offset: navRef.current?.getBoundingClientRect().width ?? 0,
      samples: [{ pos: e.clientX, t: e.timeStamp }],
      moved: false,
    };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      if (Math.abs(dx) < TAP_SLOP) return;
      d.moved = true;
      shellRef.current?.classList.add('is-dragging');
    }
    d.samples.push({ pos: e.clientX, t: e.timeStamp });
    if (d.samples.length > 32) d.samples.shift();
    setProgress(dragProgress(d.startProgress, dx, d.offset));
  };

  const finishDrag = (e: PointerEvent, cancelled: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    shellRef.current?.classList.remove('is-dragging');
    if (!d.moved) {
      // A tap on the revealed strip of the card closes the drawer.
      if (!cancelled && d.startProgress === 1) closeDrawer();
      return;
    }
    // pointercancel carries no reliable position: use the last sample.
    const lastX = d.samples[d.samples.length - 1]?.pos ?? d.startX;
    const progress = dragProgress(d.startProgress, lastX - d.startX, d.offset);
    const shouldOpen = cancelled ? progress >= 0.5 : settlesOpen(progress, releaseVelocity(d.samples));
    if (shouldOpen) openDrawer('settle');
    else closeDrawer('settle');
  };

  const gestureHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent) => finishDrag(e, false),
    onPointerCancel: (e: PointerEvent) => finishDrag(e, true),
  };

  const modal = drawerMode && open;

  return (
    <div ref={shellRef} class="shell" data-drawer={drawerMode ? (open ? 'open' : 'closed') : 'sidebar'}>
      {/* The open drawer is a modal dialog around the navigation (a <nav> itself may not
          take the dialog role); as a sidebar it is just the navigation. */}
      <div
        ref={navRef}
        id="app-nav"
        class="shell__nav"
        role={modal ? 'dialog' : undefined}
        aria-modal={modal ? 'true' : undefined}
        aria-label={modal ? t('nav.label') : undefined}
        inert={drawerMode && !open}
      >
        <nav class="shell__nav-landmark" aria-label={t('nav.label')}>
          <NavMenu
            activeId={activeId}
            onSelect={selectPath}
            account={account}
            modules={modules}
            onSwitch={onSwitch}
            onSignOut={() => {
              // Take the drawer's history entry with it; the login screen replaces the shell.
              closeDrawer();
              onSignOut();
            }}
          />
        </nav>
      </div>

      <div ref={contentRef} class="shell__content" inert={modal}>
        <header ref={topbarRef} class="topbar ui-glass">
          <h1 class="topbar__title">{title}</h1>
          <SyncNote offline={offline} />
          {/* In-app reminders (c-3): the calendar's entries and the tasks' due dates. */}
          {uid && <NotificationBell uid={uid} navigate={navigate} />}
        </header>
        {offline && (
          <p class="shell__offline" role="status">
            {t('offline.banner')}
          </p>
        )}
        <main ref={mainRef} class="shell__main">
          {children}
        </main>
        {drawerMode && (
          <TabBar
            activeId={activeId}
            modules={modules}
            onSelect={selectPath}
            onAdd={() => setAddOpen(true)}
            onMenu={() => openDrawer()}
            menuOpen={open}
            menuButtonRef={menuButtonRef}
          />
        )}
      </div>
      <AddSheet
        open={addOpen}
        modules={modules}
        onClose={() => setAddOpen(false)}
        onPick={(target) => {
          // Replace the sheet's history entry first, so closing it does not step Back.
          navigate(target, { replace: true });
          setAddOpen(false);
        }}
      />

      {modal && (
        <button type="button" class="shell__closer" tabIndex={-1} aria-label={t('nav.closeMenu')} {...gestureHandlers} />
      )}
      {drawerMode && !open && standalone && <div class="shell__edge" aria-hidden="true" {...gestureHandlers} />}
      <ToastHost />
      <BannerHost />
      {Recorder && <Recorder navigate={navigate} />}
      {uid && <Reminders uid={uid} navigate={navigate} />}
    </div>
  );
}
