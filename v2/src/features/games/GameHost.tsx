// Runs one game over the whole screen (docs/v2/PLAN.md 9.1, stage g-1), with
// a way out ("Zakończ") and the play time counted (usePlayTime). The game has the whole
// viewport (wt-phone2) and, since wt-exit, nothing of LifeXP shows over it while playing:
// a thin strip along the top edge takes taps — the first one sends light rays down from
// where it was tapped (the theme's accent), a second one while they shine shows "Zakończ"
// (and "Pełny ekran" where the browser has the Fullscreen API and the page is not full
// screen yet) for a few seconds. A single stray tap never leaves the game. Esc (on the
// page or in the game) shows them too, and they stay in the tab order for keyboards and
// screen readers (shown while focused). Games that need their top pixels start below the
// strip (GameDef.reserveTop). The "turn your phone" note is a strip under the game.
//
// Sandbox: vendored games keep their saves and records in localStorage, which an
// opaque-origin frame cannot use (it throws), so the frame is same-origin:
// `allow-scripts allow-same-origin` and nothing else — no popups, no top-level
// navigation, no forms, no modal dialogs, and an empty `allow` (no camera, microphone,
// geolocation, fullscreen…). Downloads only for a game that saves files for the player
// (GameDef.downloads: Wartime's save export). With these two flags the sandbox
// does not wall the game off from this page, so the trust lies in what is framed:
// only files vendored into this repo from the owner's own repositories at a pinned
// commit (scripts/vendor-game.mjs, VENDORED.json), or LifeXP's own game written in
// this repo (Flappy Bird, v2/public/games/flappy, GAME.json). The vendoring script removes
// third-party scripts (Gridlock's CrazyGames SDK), refuses a copy that still names an
// external host, and writes a Content-Security-Policy into each game page that allows
// only this origin: a game cannot load or send anything elsewhere (children play).
import { appRootUrl } from '@/lib/app-root';
import { Maximize2, RotateCcw, X } from 'lucide-preact';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { language, t } from '@/i18n';
import { enterFullscreen, exitFullscreen, fullscreenAvailable, isFullscreen } from '@/lib/fullscreen';
import { Button } from '@/ui/components/Button';
import { frameSrc, type GameDef } from './catalog';
import { usePlayTime } from './usePlayTime';

interface GameHostProps {
  uid: string;
  game: GameDef;
  onExit: () => void;
}

/** How long the rays shine, waiting for the second tap. */
const RAYS_MS = 1500;
/** How long "Zakończ" stays after the second tap (or Esc). */
const REVEAL_MS = 4000;

export function GameHost({ uid, game, onExit }: GameHostProps) {
  usePlayTime(uid, game.sessionName);
  const frame = useRef<HTMLIFrameElement>(null);
  const [hint, setHint] = useState(game.landscape === true);
  const [rays, setRays] = useState<{ x: number; on: boolean }>({ x: 0, on: false });
  const [revealed, setRevealed] = useState(false);
  const [fullscreen, setFullscreen] = useState(() => isFullscreen(document));
  const [reserved, setReserved] = useState(game.reserveTop === true);
  const canFullscreen = fullscreenAvailable(document);
  const name = t(`games.names.${game.id}`);

  // The game takes the keys and taps from the start.
  useEffect(() => frame.current?.focus(), []);
  useEffect(() => {
    if (!rays.on) return undefined;
    const timer = setTimeout(() => setRays((r) => ({ ...r, on: false })), RAYS_MS);
    return () => clearTimeout(timer);
  }, [rays]);
  useEffect(() => {
    if (!revealed) return undefined;
    const timer = setTimeout(() => setRevealed(false), REVEAL_MS);
    return () => clearTimeout(timer);
  }, [revealed]);
  // The system can leave full screen too (back gesture, Esc); leaving the game always does.
  useEffect(() => {
    const sync = () => setFullscreen(isFullscreen(document));
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      void exitFullscreen(document);
    };
  }, []);
  // Esc shows the way out: on this page and inside the game (same origin), on every page it loads.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRevealed(true);
    };
    let inGame: Window | null = null;
    const attach = () => {
      inGame?.removeEventListener('keydown', onKey);
      // A game that reserves its top only on some pages (Rush's editors): look at the page it loaded.
      if (game.reserveTop instanceof RegExp) {
        try {
          setReserved(game.reserveTop.test(frame.current?.contentWindow?.location.pathname ?? ''));
        } catch {
          setReserved(false);
        }
      }
      try {
        inGame = frame.current?.contentWindow ?? null;
        inGame?.addEventListener('keydown', onKey);
      } catch {
        inGame = null;
      }
    };
    const el = frame.current;
    document.addEventListener('keydown', onKey);
    el?.addEventListener('load', attach);
    attach();
    return () => {
      document.removeEventListener('keydown', onKey);
      el?.removeEventListener('load', attach);
      inGame?.removeEventListener('keydown', onKey);
    };
  }, []);

  /** A tap on the top strip: the first one lights the rays, a second one while they shine shows "Zakończ". */
  const tapStrip = (event: MouseEvent) => {
    if (rays.on) {
      setRays((r) => ({ ...r, on: false }));
      setRevealed(true);
      return;
    }
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setRays({ x: event.clientX - box.left, on: true });
  };

  const exit = () => {
    void exitFullscreen(document);
    onExit();
  };

  return createPortal(
    <section class={`game-host${reserved ? ' game-host--reserve-top' : ''}`} aria-label={name} data-game={game.id}>
      <iframe
        ref={frame}
        class="game-host__frame"
        src={frameSrc(game.src, language.value, appRootUrl())}
        title={t('games.frameTitle', { name })}
        sandbox={`allow-scripts allow-same-origin${game.downloads ? ' allow-downloads' : ''}`}
        allow=""
        referrerpolicy="no-referrer"
      />
      {hint && (
        <div class="game-host__hint" role="note">
          <RotateCcw aria-hidden="true" />
          <span>{t('games.rotate')}</span>
          <Button variant="quiet" onClick={() => setHint(false)}>
            {t('games.rotateDismiss')}
          </Button>
        </div>
      )}
      <div class="game-host__strip" aria-hidden="true" onClick={tapStrip} />
      <div class={`game-host__rays${rays.on ? ' game-host__rays--on' : ''}`} style={{ '--rays-x': `${rays.x}px` }} aria-hidden="true" />
      <div class={`game-host__controls game-host__controls--${game.exitCorner ?? 'top-right'}${revealed ? '' : ' game-host__controls--hidden'}`}>
        <Button variant="secondary" onClick={exit} aria-label={t('games.exitLabel')}>
          <X aria-hidden="true" />
          {t('games.exit')}
        </Button>
        {canFullscreen && !fullscreen && (
          <Button variant="secondary" onClick={() => void enterFullscreen(document).then(setFullscreen)}>
            <Maximize2 aria-hidden="true" />
            {t('games.fullscreen')}
          </Button>
        )}
      </div>
    </section>,
    document.body,
  );
}
