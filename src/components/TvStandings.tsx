import type { CSSProperties } from 'react';
import { onePointAway, scoreOf, standings, type Player } from '../game/engine';
import { useT } from '../i18n';
import { OneAway } from './Game';

/**
 * The standings, big, in the video's place on the TV screen while mode 'buzz' waits for
 * a buzz: the video would give the song away there, so it is covered until the answer.
 */
export function TvStandings({ players, targetCards, playing }: { players: readonly Player[]; targetCards: number; playing: boolean }) {
  const t = useT();
  const close = onePointAway({ players, targetCards });
  return (
    <div className="tv-standings" style={{ '--rows': players.length } as CSSProperties}>
      <h2>
        <span className={`vinyl ${playing ? 'spinning' : ''}`} aria-hidden>
          ?
        </span>
        {t.tv.standings}
      </h2>
      <ol>
        {standings(players, []).map(({ player, place }) => {
          const score = scoreOf(player);
          return (
            <li key={player.id} className={place === 1 && score > 0 ? 'first' : ''} style={{ '--done': `${Math.max(0, Math.min(100, (score / targetCards) * 100))}%` } as CSSProperties}>
              <span className="tv-standings-name">{player.name}</span>
              {close.includes(player.id) && <OneAway />}
              <span className="tv-standings-score">
                {score}
                <span className="muted">/{targetCards}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
