import { useState } from 'react';
import { finalOrder, newYearStandings } from '../../game/newYear';
import { useT } from '../../i18n';
import { isPlaying, label, type ClientMessage, type RoomView } from '../../multiplayer/protocol';
import { finalTimes, LIST_STEPS_MS, lightOf, lookOf, marks, nameSize, SongFace, teamTimes, useMoments, YearTrack } from './parts';
import { Ranking } from './Ranking';
import { isNewYearSeason } from './partyDays';
import { Sky } from './Sky';

/** The New Year quiz on a player's phone: the month's songs to rank, how it went, and the final place. */
export function NewYearPhone({ view, me, send }: { view: RoomView; me: string; send: (msg: ClientMessage) => void }) {
  const t = useT().newYear;
  const [season] = useState(() => isNewYearSeason());
  const game = view.game!;
  const ny = game.newYear!;
  const mine = view.members.find((m) => m.id === me)!;
  const finished = game.phase === 'finished';
  const revealed = game.phase === 'revealed';
  const month = t.months[ny.month - 1];
  const look = lookOf(ny, finished);
  // The big screen shows the teams and the list first: a quicker phone would give it away to the room.
  const listAt = teamTimes(ny.results?.length ?? 0).at(-1)! + LIST_STEPS_MS[3];
  const listed = useMoments(revealed ? `list:${ny.month}` : null, [listAt]) > 0;
  const crownedAt = finalTimes(finished ? finalOrder(game.players, ny.points).length : 0).at(-2)!;
  const crowned = useMoments(finished ? 'winner' : null, [crownedAt]) > 0;
  const won = finished && game.winnerIds.includes(mine.teamId!);
  const winner = won ? t.you : game.players.filter((p) => game.winnerIds.includes(p.id)).map((p) => p.name).join(' & ');
  const result = ny.results?.find((r) => r.playerId === mine.teamId);
  const right = ny.places ? marks(result?.answer, ny.places) : [];
  const rightCount = right.filter(Boolean).length;
  const song = ny.songs[ny.step];
  const mates = view.members.filter((m) => m.teamId === mine.teamId && m.id !== me && isPlaying(m));
  const place = newYearStandings(game.players, ny.points).find((r) => r.player.id === mine.teamId);

  return (
    <div className="ny-phone-game" style={lightOf(look)}>
      <Sky look={look} fireworks={ny.welcome || (crowned && won)} quiet volley={listed && rightCount === 3 ? ny.month : 0} />

      {ny.welcome ? (
        <section className="ny-phone-wait">
          <h1 className="ny-greeting">{season ? t.greeting : t.setupTitle}</h1>
          <p>{t.waitForStart}</p>
          <p className="ny-rules">{t.rules}</p>
        </section>
      ) : finished ? (
        <section className="ny-phone-wait">
          {!crowned ? (
            <>
              <h1>{t.finalStandings}</h1>
              <p>{t.lookUp}</p>
            </>
          ) : (
            <>
              <h1 className="ny-greeting ny-name" style={nameSize(winner)}>
                {winner}
              </h1>
              <p>{game.winnerIds.length > 1 ? t.winners : t.winner}</p>
              {place && <p className="ny-own-place">{t.yourPlace(place.place, place.points)}</p>}
              {season && <p>{t.finalGreeting}</p>}
            </>
          )}
        </section>
      ) : (
        <>
          <YearTrack month={ny.month} revealed={revealed} />
          {!revealed ? (
            <>
              <h1 className="ny-phone-month">
                {month} <span>{t.songOf(ny.step + 1, 3)}</span>
              </h1>
              {song && (
                <p key={song.id} className="ny-phone-song">
                  <SongFace song={song} />
                </p>
              )}
              <h2 className="ny-question">{(ny.step === 2 ? t.questionLast : t.question)(month)}</h2>
              <p className="ny-measure">{(ny.byStreams ? t.byStreams : t.byChart)(month)}</p>
              <Ranking view={ny} code={mine.vote} locked={mine.locked} onChange={(code) => send({ type: 'vote', slot: code })} onLock={(locked) => send({ type: 'lock', locked })} />
              {mine.locked && (
                <p className="ny-wait" role="status">
                  {ny.step === 2 ? t.waitList : t.waitNext}
                </p>
              )}
              {mates.length > 0 && (
                <ul className="ny-mates">
                  {mates.map((m) => (
                    <li key={m.id}>
                      {label(m)}: {m.locked ? t.isReady : t.isThinking}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : !listed ? (
            <section className="ny-phone-wait">
              <h1>{t.topOf(month)}</h1>
              <p>{t.lookUp}</p>
            </section>
          ) : (
            <section className="ny-phone-list">
              <h1>{rightCount === 3 ? t.allRight : rightCount ? t.someRight(rightCount) : t.noneRight}</h1>
              <p className="ny-phone-points">
                <strong>{t.plus(result?.points ?? 0)}</strong> {ny.month === 12 && t.double}
              </p>
              <ol>
                {[1, 2, 3].map((at) => {
                  const i = ny.places!.indexOf(at);
                  const said = result?.answer[i];
                  return (
                    <li key={at} className={right[at - 1] ? 'right' : 'wrong'}>
                      <span className="ny-number">{at}</span>
                      <SongFace song={ny.songs[i]} streams={ny.streams?.[i]} />
                      <span className="ny-said" aria-hidden>
                        {right[at - 1] ? '✓' : said || '–'}
                      </span>
                    </li>
                  );
                })}
              </ol>
              {ny.streams && <p className="ny-streams-about">{ny.streams.some(Boolean) ? t.streamsAbout : t.streamsNone}</p>}
              {place && <p className="ny-own-place">{t.yourPlace(place.place, place.points)}</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}
