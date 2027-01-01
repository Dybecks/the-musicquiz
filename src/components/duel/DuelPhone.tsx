import type { ReactNode } from 'react';
import { biggerSide, COUNT_MS, type Side } from '../../game/duel';
import { leadersAtTarget } from '../../game/engine';
import { useT } from '../../i18n';
import { duelTeams, isPlaying, label, type ClientMessage, type RoomView } from '../../multiplayer/protocol';
import { Scoreboard } from '../Game';
import { ReplayButton, type Replay } from '../Timeline';
import { beforePoints, DuelCount, DuelSong, useCountUp } from './parts';

/** The streaming duel on a player's phone: the two songs to choose between, then how it went. */
export function DuelPhone({ view, me, send, replay, next }: { view: RoomView; me: string; send: (msg: ClientMessage) => void; replay?: Replay; next: ReactNode }) {
  const tt = useT();
  const t = tt.duel;
  const game = view.game!;
  const duel = game.duel!;
  const mine = view.members.find((m) => m.id === me)!;
  const revealed = game.phase === 'revealed';
  // The host's screen counts first: a quicker phone would give it away to the room.
  const done = useCountUp(revealed ? `${game.round}` : null, COUNT_MS);
  const told = revealed && done === 1;
  const teams = duelTeams(view.members, game.players, duel.here);
  const split = !revealed && teams.find((x) => x.playerId === mine.teamId)?.split;
  const mates = view.members.filter((m) => m.teamId === mine.teamId && m.id !== me && isPlaying(m));
  const tied = told || !revealed ? leadersAtTarget(game) : [];
  const result = duel.results?.find((r) => r.playerId === mine.teamId);
  /** After the reveal it is the team's answer that counts. */
  const pick = revealed ? (result?.pick ?? null) : mine.vote;

  return (
    <>
      <Scoreboard state={{ ...game, players: told ? game.players : beforePoints(game.players, duel.results), picked: revealed ? [] : teams.filter((x) => x.ready).map((x) => x.playerId) }} ownTeamId={mine.teamId ?? undefined} />
      <section className="panel du-phone">
        {told ? (
          <h1 className={result?.right ? 'right' : 'wrong'} role="status">
            {result?.right ? tt.modes.ownRight : result?.pick === null || !result ? tt.modes.ownNoAnswer : tt.modes.ownWrong}
          </h1>
        ) : (
          <h1>{revealed ? t.lookUp : t.question[duel.measure]}</h1>
        )}
        {tied.length > 1 && <p className="du-tied">{tt.game.tiedAtTop(tied.map((p) => p.name))}</p>}
        <div className="du-choices" role="group" aria-label={t.question[duel.measure]}>
          {duel.pair.map((song, i) => {
            const won = told && biggerSide(duel.counts!) === i;
            return (
              <div key={`${game.round}:${i}`} className="du-option">
              <button
                className={`du-choice ${pick === i ? 'picked' : ''} ${told ? (won ? 'won' : 'lost') : ''}`}
                aria-pressed={pick === i}
                disabled={revealed || mine.locked}
                onClick={() => send({ type: 'vote', slot: i as Side })}
              >
                <DuelSong song={song} />
                {told && <DuelCount view={duel} side={i as Side} done={1} />}
              </button>
              {/* Which of the two plays on the host's screen: anyone's choice now that nobody is guessing. */}
              {told && replay?.songs.includes(song.id) && <ReplayButton song={song} replay={replay} />}
              </div>
            );
          })}
        </div>
        {!revealed && (
          <>
            <button className={`big ${mine.locked ? 'ghost' : 'primary'}`} disabled={mine.vote === null} onClick={() => send({ type: 'lock', locked: !mine.locked })}>
              {mine.locked ? t.unlock : mine.vote === null ? t.pickFirst : t.lock}
            </button>
            <p className="hint center" role="status">
              {split ? t.split : mine.locked ? t.waiting : ' '}
            </p>
            {mates.length > 0 && (
              <ul className="du-mates">
                {mates.map((m) => (
                  <li key={m.id}>{t.mate(label(m), m.vote === null ? null : duel.pair[m.vote as Side].title, m.locked)}</li>
                ))}
              </ul>
            )}
          </>
        )}
        {told && replay && <p className="hint center">{tt.remote.replayHint}</p>}
        {told && (game.winnerIds.length ? <p className="hint center">{t.winnerSoon}</p> : next)}
      </section>
    </>
  );
}
