import { useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import type { GameState } from '../../game/engine';
import { answerHere, finalOrder, isFinalMonth, isRanking, newYearStandings, newYearView, nextMonth, presentationOrder, startYear } from '../../game/newYear';
import { GREETING_SONG } from '../../data/newYear2026';
import { isNewYearSeason } from './partyDays';
import { useT } from '../../i18n';
import { finishSong, HOST_ID, rankingTeams, turnOf } from '../../multiplayer/protocol';
import type { HostRoom } from '../../multiplayer/useHostRoom';
import type { PlaybackKind } from '../../spotify/playback';
import { FullscreenButton } from '../FullscreenButton';
import { JoinQr } from '../JoinQr';
import { SettingsGear } from '../SettingsGear';
import { savedVideos } from '../sound';
import { useTopOfPage } from '../useTopOfPage';
import { useWakeLock } from '../useWakeLock';
import { finalTimes, LIST_STEPS_MS, lightOf, lookOf, marks, nameSize, Podium, SongFace, teamTimes, useMoments, YearTrack } from './parts';
import { Ranking } from './Ranking';
import { Sky } from './Sky';
import { TeamResult } from './TeamResult';
import { useSongPlayer } from './useSongPlayer';

interface Props {
  state: GameState;
  mode: PlaybackKind;
  onModeChange: (mode: PlaybackKind) => void;
  onChange: Dispatch<SetStateAction<GameState | null>>;
  onQuit: () => void;
  onPlayAgain: () => void;
  host: HostRoom;
  /** The place in the header for the gear. */
  settingsPlace: HTMLElement | null;
}

/** How long a month is presented before its first song. */
const MONTH_CARD_MS = 3400;
/** Time to look at a month's list before the next month starts by itself. */
const LOOK_SECONDS = 12;

/**
 * The New Year quiz on the host's screen, a TV if there is one: the welcome with fireworks, the
 * twelve months, and the winner. The players answer on their phones (NewYearPhone.tsx); a team
 * without one answers here.
 */
export function NewYearGame({ state, mode, onModeChange, onChange, onQuit, onPlayAgain, host, settingsPlace }: Props) {
  const tt = useT();
  const t = tt.newYear;
  const ny = state.newYear!;
  const view = useMemo(() => newYearView(state)!, [state]);
  /** The rest of the year the quiz is a game mode like the others, without New Year wishes. */
  const [season] = useState(() => isNewYearSeason());
  const { room } = host;
  const month = t.months[view.month - 1];
  const finished = state.phase === 'finished';
  const revealed = state.phase === 'revealed';
  const ranking = isRanking(state);
  const look = lookOf(view, finished);
  useWakeLock(true);
  useTopOfPage(finished ? 'finished' : 'game');

  // On a phone the host plays along with their team. A bigger screen is for everyone to watch:
  // there the host only answers when they ask to.
  const [onPhone] = useState(() => window.matchMedia?.('(max-width: 759px)').matches ?? false);
  const [joins, setJoins] = useState(onPhone);
  const { watch, setLive, setAudio, onCommand } = host;
  const hostMember = room?.members.find((m) => m.id === HOST_ID);
  const hostHere = !!hostMember;
  useEffect(() => {
    if (hostHere) watch(!joins);
  }, [watch, hostHere, joins]);
  useEffect(() => () => watch(false), [watch]);

  // Each month is presented before its first song.
  const presented = useMoments(ranking && ny.step === 0 ? `month:${ny.at}` : null, [MONTH_CARD_MS]) > 0;
  const card = ranking && ny.step === 0 && !presented;

  const hiddenHost = useRef<HTMLDivElement>(null);
  const videoHost = useRef<HTMLDivElement>(null);
  const [videos] = useState(() => savedVideos() === 'on');
  const player = useSongPlayer({
    mode,
    onModeChange,
    videos,
    song: view.welcome || finished ? (season ? GREETING_SONG : null) : state.current,
    go: !card,
    hiddenHost,
    videoHost,
    setAudio,
  });

  const { playing } = player;
  useEffect(() => setLive({ playing: ranking && playing, hostPick: null }), [setLive, ranking, playing]);
  useEffect(() => () => setLive({ playing: false, hostPick: null }), [setLive]);

  // ---- The teams one at a time, the month's list, then on to the next month by itself.
  const order = useMemo(() => presentationOrder((revealed && ny.results) || [], ny.points), [revealed, ny.results, ny.points]);
  const times = teamTimes(order.length);
  const teamsShown = useMoments(revealed ? `teams:${ny.at}` : null, times);
  const [skipped, setSkipped] = useState<number | null>(null);
  const teamsDone = revealed && (teamsShown === times.length || skipped === ny.at);
  const onStage = revealed && !teamsDone ? order[Math.max(0, Math.ceil(teamsShown / 2) - 1)] : undefined;
  const staged = teamsShown > 0;
  const marked = staged && teamsShown % 2 === 0;
  /** The points of this month count once the team has been marked. */
  const totals = Object.fromEntries(
    state.players.map((p) => {
      const i = order.findIndex((r) => r.playerId === p.id);
      return [p.id, (ny.points[p.id] ?? 0) - (onStage && i !== -1 && teamsShown < 2 * i + 2 ? order[i].points : 0)];
    }),
  );
  const listShown = useMoments(teamsDone ? `list:${ny.at}` : null, LIST_STEPS_MS);
  const listDone = revealed && listShown === LIST_STEPS_MS.length;
  const [held, setHeld] = useState(false);
  const [left, setLeft] = useState(LOOK_SECONDS);
  useEffect(() => {
    setLeft(LOOK_SECONDS);
    setHeld(false);
  }, [ny.at, revealed]);
  useEffect(() => {
    if (!listDone || held) return;
    const timer = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [listDone, held]);
  const at = ny.at;
  const goOn = () => onChange((g) => (g?.newYear?.at === at ? nextMonth(g) : g));
  useEffect(() => {
    if (listDone && left <= 0) goOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listDone, left]);

  // What the phones ask for: play and pause, and the next month.
  const latest = useRef({ state, player, goOn });
  latest.current = { state, player, goOn };
  useEffect(
    () =>
      onCommand((cmd) => {
        const now = latest.current;
        if (cmd.type === 'next' && now.state.phase === 'revealed' && cmd.turn === turnOf(now.state)) now.goOn();
        if (cmd.type === 'play' && isRanking(now.state) && now.player.ready && cmd.playing !== now.player.playing) now.player.toggle();
      }),
    [onCommand],
  );

  // ---- The winner.
  const losers = finished ? finalOrder(state.players, ny.points) : [];
  const finalShown = useMoments(finished ? 'final' : null, finalTimes(losers.length));
  /** The team coming up, from last place to second. */
  const up = finalShown > 0 ? losers[finalShown - 1] : undefined;
  const crowned = finished && finalShown >= losers.length + 2;
  const allShown = finished && finalShown >= losers.length + 3;
  const isShown = (id: string) => {
    const i = losers.findIndex((r) => r.player.id === id);
    return i === -1 ? crowned : finalShown > i;
  };

  // ---- The teams, and answers given on this screen.
  const teams = rankingTeams(room, state);
  const waited = teams.filter((x) => x.waited);
  const ready = waited.filter((x) => x.ready).length;
  const nameOf = (id: string) => state.players.find((p) => p.id === id)?.name ?? '';
  const winners = state.winnerIds.map(nameOf).join(' & ');
  const [answering, setAnswering] = useState<string | null>(null);
  const open = teams.filter((x) => x.here && !x.ready);
  /** The host's own team, when others on it have phones: the host is one more to answer for it. */
  const hostTeam = teams.find((x) => !x.here && x.playerId === hostMember?.teamId)?.playerId;
  const hostVotes = joins && !!hostTeam;
  // The host's own answer goes first. With no phones at all, or on the host's phone, the teams without one take turns here.
  const picked = teams.find((x) => x.here && x.playerId === answering);
  const inTurn = (onPhone && !(hostVotes && !hostMember!.locked)) || teams.every((x) => x.here) ? open[0] : undefined;
  const answerer = ranking && !card ? (picked ?? inTurn) : undefined;
  const ownAnswer = ranking && !card && !answerer && hostVotes;
  const hereAnswer = answerer ? ny.here[answerer.playerId] : undefined;
  const songKey = `${ny.at}:${ny.step}`;
  useEffect(() => setAnswering(null), [songKey]);

  const quit = () => {
    if (!finished && !window.confirm(tt.game.confirmEnd)) return;
    if (room) host.stop('ended');
    onQuit();
  };

  const rows = newYearStandings(state.players, ny.points);
  /** The scores under a month's list, in so many columns: the more rows, the smaller the covers. */
  const columns = Math.min(rows.length, rows.length > 4 ? 3 : 2);
  const song = view.songs[view.step];
  const exact = !!onStage && marked && marks(onStage.answer, view.places!).every(Boolean);

  // Fireworks at a new month, at its number one, at a team with all three right, and up the podium.
  const occasion = exact ? `exact:${onStage.playerId}:${ny.at}` : listShown >= 3 ? `top:${ny.at}` : crowned ? 'winner' : up && up.place <= 3 ? `up:${up.player.id}` : `month:${ny.at}`;
  const [volley, setVolley] = useState(0);
  useEffect(() => setVolley((v) => v + 1), [occasion]);

  return (
    <main className={`ny ny-host ${view.welcome ? 'is-welcome' : finished ? 'is-final' : revealed ? 'is-list' : 'is-song'}`} style={lightOf(look)}>
      <Sky look={look} fireworks={view.welcome || crowned || exact} volley={volley} />
      {settingsPlace &&
        createPortal(
          <SettingsGear>
            <p className="hint">{t.source}</p>
            <FullscreenButton />
            <button className="ghost" onClick={quit}>
              {tt.game.endGame}
            </button>
          </SettingsGear>,
          settingsPlace,
        )}

      {view.welcome && (
        <section className="ny-welcome">
          <h1 className="ny-greeting">
            {(season ? t.greeting : t.setupTitle).split(' ').map((word) => (
              <span key={word}>{word} </span>
            ))}
          </h1>
          <div className="ny-welcome-below">
            <div>
              {season && <h2>{t.heading}</h2>}
              <ol className="ny-how">
                {t.how.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
              <p className="ny-rules">{t.rules}</p>
              <button className="ny-start" onClick={() => onChange((g) => g && startYear(g))}>
                {t.start}
              </button>
            </div>
            {room && <JoinQr code={room.code} className="ny-qr" />}
          </div>
        </section>
      )}

      {!view.welcome && !finished && <YearTrack month={view.month} revealed={revealed} />}

      {card && (
        <section key={ny.at} className="ny-month-card" role="status">
          <h1>{month}</h1>
          {isFinalMonth(ny) && <p>{t.double}</p>}
          <p className="ny-measure">{(view.byStreams ? t.byStreams : t.byChart)(month)}</p>
        </section>
      )}

      <div className={`ny-board ${ranking && !card ? '' : 'off'}`}>
        <section className="ny-now">
          <h1>
            {month} <span>{t.songOf(view.step + 1, 3)}</span>
          </h1>
          <div className={`ny-song ${player.video ? 'with-video' : ''}`}>
          <div className="ny-screen">
            <div ref={videoHost} className="ny-video" />
            {song && !player.video && (
              <div className={`ny-disc ${playing ? 'playing' : ''}`} key={song.id}>
                <SongFace song={song} />
              </div>
            )}
          </div>
          <div className="ny-title">
            {!player.silent && (
              <button className="ny-play" disabled={!player.ready} aria-label={playing ? tt.game.pause : tt.remote.playShort} onClick={player.toggle}>
                <span aria-hidden>{playing ? '❚❚' : '▶'}</span>
              </button>
            )}
            {song && (
              <p key={song.id}>
                <strong>{song.title}</strong>
                <span>{song.artist}</span>
              </p>
            )}
          </div>
          </div>
          {player.failed && ranking && (
            <p className="ny-problem" role="status">
              {t.noSound}{' '}
              <button className="link" onClick={player.again}>
                {t.tryAgain}
              </button>
            </p>
          )}
        </section>

        <aside className="ny-side">
          {answerer ? (
            <section className="ny-panel">
              <h2>{t.answerFor(nameOf(answerer.playerId))}</h2>
              <Ranking
                view={view}
                code={hereAnswer?.code ?? null}
                locked={!!hereAnswer?.locked}
                onChange={(code) => onChange((g) => g && answerHere(g, answerer.playerId, { code, locked: false }))}
                onLock={(locked) => {
                  onChange((g) => g && answerHere(g, answerer.playerId, { code: hereAnswer?.code ?? 0, locked }));
                  if (locked) setAnswering(null);
                }}
              />
            </section>
          ) : ownAnswer ? (
            <section className="ny-panel">
              <h2>{t.answerFor(nameOf(hostTeam!))}</h2>
              <Ranking view={view} code={hostMember!.vote} locked={hostMember!.locked} onChange={(code) => host.act({ type: 'vote', slot: code })} onLock={(locked) => host.act({ type: 'lock', locked })} />
            </section>
          ) : (
            <h2 className="ny-question">{(view.step === 2 ? t.questionLast : t.question)(month)}</h2>
          )}
          <p className="ny-measure">{(view.byStreams ? t.byStreams : t.byChart)(month)}</p>
          <ul className="ny-teams">
            {teams.map((x) => (
              <li key={x.playerId} className={x.ready ? 'ready' : x.waited ? '' : 'away'}>
                <span className="ny-check" aria-hidden>
                  {x.ready ? '✓' : ''}
                </span>
                <span className="ny-team-name">{nameOf(x.playerId)}</span>
                <span className="ny-team-state">
                  {x.here && !x.ready && answerer?.playerId !== x.playerId ? (
                    <button className="link" onClick={() => setAnswering(x.playerId)}>
                      {t.answerFor(nameOf(x.playerId))}
                    </button>
                  ) : x.playerId === hostTeam && !joins ? (
                    <button className="link" onClick={() => setJoins(true)}>
                      {t.answerFor(nameOf(x.playerId))}
                    </button>
                  ) : x.ready ? (
                    t.isReady
                  ) : x.waited ? (
                    t.isThinking
                  ) : (
                    t.isAway
                  )}
                </span>
                <strong>{ny.points[x.playerId] ?? 0}</strong>
              </li>
            ))}
          </ul>
          <p className="ny-count" role="status">
            {t.lockedCount(ready, waited.length)}
            {ready > 0 && ready < waited.length && (
              <button className="link" onClick={() => onChange((g) => (g && `${g.newYear?.at}:${g.newYear?.step}` === songKey ? finishSong(room, g) : g))}>
                {t.goOn}
              </button>
            )}
          </p>
        </aside>
      </div>

      {onStage && staged && <TeamResult result={onStage} view={view} name={nameOf(onStage.playerId)} marked={marked} players={state.players} totals={totals} />}
      {onStage && (
        <button className="link ny-skip" onClick={() => setSkipped(ny.at)}>
          {t.skip}
        </button>
      )}

      {teamsDone && (
        <section className="ny-list" style={{ '--columns': columns, '--rows': Math.ceil(rows.length / columns) } as CSSProperties}>
          <h1>{t.topOf(month)}</h1>
          <ol className="ny-top">
            {[1, 2, 3].map((place) => {
              const i = view.places!.indexOf(place);
              return (
                <li key={place} className={`place-${place} ${listShown >= 4 - place ? 'shown' : ''}`}>
                  <span className="ny-number">{place}</span>
                  <SongFace song={view.songs[i]} streams={view.streams?.[i]} />
                </li>
              );
            })}
          </ol>
          {view.streams && <p className={`ny-streams-about ${listShown >= 3 ? 'shown' : ''}`}>{view.streams.some(Boolean) ? t.streamsAbout : t.streamsNone}</p>}
          <ul className={`ny-scores ${listShown >= 4 ? 'shown' : ''}`}>
            {rows.map(({ player: p, points }) => {
              const r = ny.results!.find((x) => x.playerId === p.id);
              return (
                <li key={p.id} className={r?.points ? 'scored' : ''}>
                  <span className="ny-team-name">{p.name}</span>
                  <span className="ny-marks" aria-label={t.someRight(marks(r?.answer, view.places!).filter(Boolean).length)}>
                    {marks(r?.answer, view.places!).map((right, i) => (
                      <span key={i} className={right ? 'right' : 'wrong'} aria-hidden>
                        {i + 1}
                      </span>
                    ))}
                  </span>
                  <span className="ny-plus">{t.plus(r?.points ?? 0)}</span>
                  <strong key={points}>{points}</strong>
                </li>
              );
            })}
          </ul>
          <div className={`ny-next ${listDone ? 'shown' : ''}`}>
            <span role="timer">{held ? t.held : isFinalMonth(ny) ? t.winnerIn(Math.max(0, left)) : t.nextIn(t.months[view.month], Math.max(0, left))}</span>
            <button onClick={() => setHeld((h) => !h)}>{held ? t.carryOn : t.hold}</button>
            <button className="ny-go" onClick={goOn}>
              {isFinalMonth(ny) ? t.winnerNow : t.nextNow(t.months[view.month])}
            </button>
          </div>
        </section>
      )}

      {finished && (
        <section className="ny-final">
          {crowned ? (
            <h1 key="winner" className="ny-greeting ny-name" style={nameSize(winners)}>
              {winners}
            </h1>
          ) : up ? (
            <h1 key={up.player.id} className="ny-greeting ny-name ny-up" style={nameSize(up.player.name)}>
              {up.player.name}
            </h1>
          ) : (
            <h1 key={finalShown ? 'drums' : 'intro'} className={finalShown ? 'ny-drumroll' : 'ny-intro'}>
              {finalShown ? t.drumroll : t.finalStandings}
            </h1>
          )}
          <p className={`ny-title-won ${crowned || up ? 'shown' : ''}`} role="status">
            {crowned ? (state.winnerIds.length > 1 ? t.winners : t.winner) : up ? t.yourPlace(up.place, up.points) : ' '}
          </p>
          <Podium players={state.players} points={ny.points} shown={isShown} />
          {state.players.length > 3 && (
            <ol className="ny-rest">
              {newYearStandings(state.players, ny.points)
                .filter((r) => r.place > 3)
                .map((r) => (
                  <li key={r.player.id} className={isShown(r.player.id) ? 'shown' : ''}>
                    {r.place}. {r.player.name} <strong>{t.points(r.points)}</strong>
                  </li>
                ))}
            </ol>
          )}
          <div className={`ny-after ${allShown ? 'shown' : ''}`}>
            {season && <p className="ny-goodbye">{t.finalGreeting}</p>}
            <div className="ny-buttons">
              <button className="ny-go" onClick={onPlayAgain}>
                {tt.game.playAgain}
              </button>
              <button onClick={quit}>{tt.game.endGame}</button>
            </div>
          </div>
        </section>
      )}

      {/* Spotify's and YouTube's players without a picture. */}
      <div className="embed-wrap hidden" aria-hidden>
        <div ref={hiddenHost} className="embed-host" />
      </div>
    </main>
  );
}
