// Runs one game over the whole screen (docs/v2/PLAN.md 9.1, stage g-1), with
// "Zakończ" always visible and the play time counted (usePlayTime). Since wt-phone2 the game
// has the whole viewport: "Zakończ" floats small in a corner (GameDef.exitCorner) and fades
// back after a few seconds; "Pełny ekran" (where the browser has the Fullscreen API and the
// page is not full screen yet — on a phone "Graj" already asked for it) shows under it for
// those first seconds; the "turn your phone" note is a strip under the game until dismissed.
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

/** The floating controls go quiet after this long, so they do not distract from the game. */
const CONTROLS_QUIET_MS = 4000;

export function GameHost({ uid, game, onExit }: GameHostProps) {
  usePlayTime(uid, game.sessionName);
  const frame = useRef<HTMLIFrameElement>(null);
  const [hint, setHint] = useState(game.landscape === true);
  const [quiet, setQuiet] = useState(false);
  const [fullscreen, setFullscreen] = useState(() => isFullscreen(document));
  const canFullscreen = fullscreenAvailable(document);
  const name = t(`games.names.${game.id}`);

  // The game takes the keys and taps from the start.
  useEffect(() => frame.current?.focus(), []);
  // Loud for a few seconds after opening and after any change of full screen, then quiet.
  useEffect(() => {
    if (quiet) return undefined;
    const timer = setTimeout(() => setQuiet(true), CONTROLS_QUIET_MS);
    return () => clearTimeout(timer);
  }, [quiet]);
  // The system can leave full screen too (back gesture, Esc); leaving the game always does.
  useEffect(() => {
    const sync = () => {
      setFullscreen(isFullscreen(document));
      setQuiet(false);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      void exitFullscreen(document);
    };
  }, []);

  const exit = () => {
    void exitFullscreen(document);
    onExit();
  };

  return createPortal(
    <section class="game-host" aria-label={name} data-game={game.id}>
      <iframe
        ref={frame}
        class="game-host__frame"
        src={frameSrc(game.src, language.value)}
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
      <div class={`game-host__controls game-host__controls--${game.exitCorner ?? 'top-right'}${quiet ? ' game-host__controls--quiet' : ''}`}>
        <Button variant="secondary" onClick={exit}>
          <X aria-hidden="true" />
          {t('games.exit')}
        </Button>
        {canFullscreen && !fullscreen && !quiet && (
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
