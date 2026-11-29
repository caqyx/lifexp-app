// The four games as cards: name, one line about it, today's play time and "Graj".
import { Clock, Play } from 'lucide-preact';
import { minutesByGame } from '@/domain/gaming';
import { t } from '@/i18n';
import { enterFullscreen, PHONE_QUERY } from '@/lib/fullscreen';
import type { GamingDayState } from '@/stores/gaming';
import { formatDuration } from '@/features/shared/activity';
import { ButtonLink } from '@/ui/components/ButtonLink';
import { IconTile } from '@/ui/components/Display';
import { Card } from '@/ui/components/Layout';
import { GAMES, type GameDef } from './catalog';

function todayText(minutes: number | undefined): string {
  if (minutes === undefined) return t('games.todayLoading');
  return minutes > 0 ? t('games.today', { time: formatDuration(minutes) }) : t('games.todayNone');
}

function GameCard({ game, minutes }: { game: GameDef; minutes: number | undefined }) {
  const name = t(`games.names.${game.id}`);
  const Icon = game.icon;
  return (
    <li class="game-card" data-game={game.id}>
      <Card>
      <div class="game-card__head">
        <IconTile>
          <Icon />
        </IconTile>
        <div class="game-card__text">
          <h2 class="game-card__name">{name}</h2>
          <p class="game-card__desc">{t(`games.descriptions.${game.id}`)}</p>
        </div>
      </div>
      <div class="game-card__foot">
        <p class="game-card__today numeric">
          <Clock aria-hidden="true" />
          {todayText(minutes)}
        </p>
        <ButtonLink variant="primary" href={`#/games/${game.id}`} label={t('games.playNamed', { name })} onClick={startFullscreenOnPhone}>
          <Play aria-hidden="true" />
          {t('games.play')}
        </ButtonLink>
      </div>
      </Card>
    </li>
  );
}

/** On a phone a game starts full screen (wt-phone2); elsewhere, and where the browser cannot, nothing changes. */
function startFullscreenOnPhone() {
  if (window.matchMedia?.(PHONE_QUERY).matches) void enterFullscreen(document);
}

/** Today's minutes of a game, under its name now and the names it had (Rush's modes). */
function minutesOf(byGame: Map<string, number>, game: GameDef): number {
  return [game.sessionName, ...(game.pastNames ?? [])].reduce((sum, name) => sum + (byGame.get(name) ?? 0), 0);
}

export function GamesList({ state }: { state: GamingDayState }) {
  const byGame = state.sessions && state.day ? minutesByGame(state.sessions, state.day) : undefined;
  return (
    <>
      <p class="games-note">{t('games.timeNote')}</p>
      {state.failed && (
        <p class="games-error" role="alert">
          {t('games.loadFailed')}
        </p>
      )}
      <ul class="games-list" aria-label={t('nav.games')}>
        {GAMES.map((game) => (
          <GameCard key={game.id} game={game} minutes={byGame ? minutesOf(byGame, game) : undefined} />
        ))}
      </ul>
    </>
  );
}
