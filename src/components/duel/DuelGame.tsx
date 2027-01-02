import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { leadersAtTarget, type GameState, type Song } from '../../game/engine';
import { biggerSide, COUNT_MS, duelHere, duelView, nextDuel, type Side } from '../../game/duel';
import { useT } from '../../i18n';
import { duelTeams, finishDuel, HOST_ID, nextRuleOf, turnOf, type Live } from '../../multiplayer/protocol';
import type { HostRoom } from '../../multiplayer/useHostRoom';
import type { PlaybackKind } from '../../spotify/playback';
import { FullscreenButton } from '../FullscreenButton';
import { Finished, Scoreboard } from '../Game';
import { JoinQr } from '../JoinQr';
import { useSongPlayer } from '../newyear/useSongPlayer';
import { SettingsGear } from '../SettingsGear';
import { savedVideos } from '../sound';
import type { Replay } from '../Timeline';
import { useTopOfPage } from '../useTopOfPage';
import { useWakeLock } from '../useWakeLock';
import { DuelList } from './DuelList';
import { beforePoints, DuelCount, DuelSong, useCountUp } from './parts';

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

/** How long the first song plays before the other one takes over by itself. */
const TASTE_MS = 25_000;
/** Time to see the numbers that decided the game, before the final standings. */
const WINNER_MS = 5000;

const SIDES: readonly Side[] = [0, 1];

/**
 * The streaming duel on the host's screen, a TV if there is one: two songs side by side, played one
 * after the other, and then how often each has been played. The players answer on their phones
 * (DuelPhone.tsx); a team without one answers here.
 */
export function DuelGame({ state, mode, onModeChange, onChange, onQuit, onPlayAgain, host, settingsPlace }: Props) {
  const tt = useT();
  const t = tt.duel;
  const view = useMemo(() => duelView(state)!, [state]);
  const { room } = host;
  const { round } = state;
  const guessing = state.phase === 'guessing';
  const revealed = state.phase === 'revealed';
  const finished = state.phase === 'finished';
  useWakeLock(true);
  useTopOfPage(finished ? 'finished' : 'game');

  // On a phone the host plays along with their team. A bigger screen is for everyone to watch:
  // there the host only answers when they ask to.
  const [joins, setJoins] = useState(() => window.matchMedia?.('(max-width: 759px)').matches ?? false);
  const { watch, setLive, setAudio, onCommand } = host;
  const hostMember = room?.members.find((m) => m.id === HOST_ID);
  const hostHere = !!hostMember;
  useEffect(() => {
    if (hostHere) watch(!joins);
  }, [watch, hostHere, joins]);
  useEffect(() => () => watch(false), [watch]);

  // ---- The two songs: the first, and after a while the other. A tap on one of them plays it.
  const [turn, setTurn] = useState<{ round: number; side: Side; chosen: boolean }>({ round, side: 0, chosen: false });
  const { side, chosen } = turn.round === round ? turn : { side: 0 as Side, chosen: false };
  /** On the final standings: the song asked for. Until then the last one plays on. */
  const [again, setAgain] = useState<Song | null>(null);
  const song = finished && again ? again : view.pair[side];
  const hiddenHost = useRef<HTMLDivElement>(null);
  const videoHost = useRef<HTMLDivElement>(null);
  const [videos] = useState(() => savedVideos() === 'on');
  const player = useSongPlayer({ mode, onModeChange, videos, song, go: true, hiddenHost, videoHost, setAudio });
  const { playing, failed } = player;
  useEffect(() => {
    if (!guessing || side === 1 || chosen || !(playing || failed)) return;
    const timer = setTimeout(() => setTurn({ round, side: 1, chosen: false }), failed ? 4000 : TASTE_MS);
    return () => clearTimeout(timer);
  }, [guessing, side, chosen, playing, failed, round]);
  const listen = (to: Side) => (to === side ? player.toggle() : setTurn({ round, side: to, chosen: true }));

  useEffect(() => () => setLive({ playing: false, hostPick: null }), [setLive]);

  // ---- The numbers, and on.
  const done = useCountUp(revealed ? `${round}` : null, COUNT_MS);
  const told = revealed && done === 1;
  const goOn = () => onChange((g) => (g && g.round === round ? nextDuel(g) : g));
  const decided = told && state.winnerIds.length > 0;
  useEffect(() => {
    if (!decided) return;
    const timer = setTimeout(goOn, WINNER_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decided]);

  // ---- Any of the songs again: the two that met once the numbers are out, and all of them at the end.
  const songs = finished ? (view.played ?? []).flatMap((p) => p.pair) : told ? view.pair : [];
  const onToggle = (wanted: Song) => {
    if (wanted.id === song.id) {
      if (player.ready) player.toggle();
      else if (failed) player.again();
    } else if (finished) setAgain(wanted);
    else listen(view.pair[0].id === wanted.id ? 0 : 1);
  };
  const replay: Replay | undefined =
    songs.length && !player.silent ? { songs: [...new Set(songs.map((s) => s.id))], id: song.id, playing, loading: !player.ready && !failed, onToggle } : undefined;
  /** As text, so the phones hear of it only when something changed. */
  const phonesReplay = replay && room && nextRuleOf(room) !== 'host' ? JSON.stringify({ ...replay, onToggle: undefined }) : null;
  useEffect(() => setLive({ playing, hostPick: null, ...(phonesReplay ? { replay: JSON.parse(phonesReplay) as Live['replay'] } : {}) }), [setLive, playing, phonesReplay]);

  // What the phones ask for: play and pause, one of the songs, and the next two.
  const latest = useRef({ state, player, goOn, told, songs, replay });
  latest.current = { state, player, goOn, told, songs, replay };
  /** Most of them asked for the next pair while the numbers were still counting. */
  const [asked, setAsked] = useState<number | null>(null);
  useEffect(
    () =>
      onCommand((cmd) => {
        const now = latest.current;
        if (cmd.type === 'next' && now.state.phase === 'revealed' && cmd.turn === turnOf(now.state)) {
          if (now.told) now.goOn();
          else setAsked(now.state.round);
        }
        if (cmd.type === 'replay' && now.replay) {
          const wanted = now.songs.find((s) => s.id === cmd.songId);
          // Two taps at once ask for the same thing: only the first counts.
          const on = now.replay.id === cmd.songId && (now.replay.playing || now.replay.loading);
          if (wanted && on !== cmd.playing) now.replay.onToggle(wanted);
        }
        if (cmd.type === 'play' && now.player.ready && cmd.playing !== now.player.playing) now.player.toggle();
      }),
    [onCommand],
  );
  useEffect(() => {
    if (told && asked === round) goOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [told, asked, round]);

  const teams = duelTeams(room?.members ?? [], state.players, view.here);
  const nameOf = (id: string) => state.players.find((p) => p.id === id)?.name ?? '';
  const waited = teams.filter((x) => x.waited);
  const ready = waited.filter((x) => x.ready);
  const here = teams.filter((x) => x.here);
  /** The host's own team, when others on it have phones: the host is one more to answer for it. */
  const hostTeam = teams.find((x) => !x.here && x.playerId === hostMember?.teamId)?.playerId;
  const tied = told || guessing ? leadersAtTarget(state) : [];
  const split = teams.filter((x) => x.split);
  const bigger = view.counts ? biggerSide(view.counts) : null;

  const quit = () => {
    if (!finished && !window.confirm(tt.game.confirmEnd)) return;
    if (room) host.stop('ended');
    onQuit();
  };

  return (
    <main className={`game duel ${revealed ? 'is-told' : ''}`}>
      {settingsPlace &&
        createPortal(
          <SettingsGear>
            {room && !finished && <JoinQr code={room.code} className="du-qr" />}
            <p className="hint">{t.source(view.asOf)}</p>
            <FullscreenButton />
            <button className="ghost" onClick={quit}>
              {tt.game.endGame}
            </button>
          </SettingsGear>,
          settingsPlace,
        )}
      {finished ? (
        <>
          <Finished state={state} onPlayAgain={onPlayAgain} />
          <button className="ghost big" onClick={quit}>
            {tt.game.endGame}
          </button>
          {failed && again && <p className="warn center">{t.cantPlay(again.title)}</p>}
          <DuelList duel={view} replay={replay} />
        </>
      ) : (
        <Scoreboard state={{ ...state, players: revealed && !told ? beforePoints(state.players, view.results) : state.players, picked: guessing ? ready.map((x) => x.playerId) : [] }} />
      )}

      {/* Stays in place under the final standings too: the players live in it. */}
      <div className={finished ? 'du-off' : ''}>
        <h1 className="du-question">{t.question[view.measure]}</h1>
        {tied.length > 1 && <p className="du-tied">{tt.game.tiedAtTop(tied.map((p) => p.name))}</p>}
        <div className={`du-arena at-${side} ${player.video ? 'with-video' : ''}`}>
          {SIDES.map((i) => {
            const song = view.pair[i];
            const picked = view.results?.filter((r) => r.pick === i) ?? [];
            return (
              <article key={i} className={`du-card ${i === side && playing ? 'playing' : ''} ${told ? (bigger === i ? 'won' : 'lost') : ''}`}>
                <DuelSong key={song.id} song={song} />
                {!player.silent && (
                  <button className="du-play" aria-label={i === side && playing ? tt.game.pause : t.playSong(song.title)} disabled={i === side && !player.ready} onClick={() => listen(i)}>
                    <span aria-hidden>{i === side && playing ? '❚❚' : '▶'}</span>
                  </button>
                )}
                {revealed && <DuelCount view={view} side={i} done={done} />}
                {told && (
                  <ul className="du-picked" aria-label={t.pickedThis}>
                    {picked.map((r) => (
                      <li key={r.playerId} className={r.right ? 'right' : 'wrong'}>
                        <span aria-hidden>{r.right ? '✓' : '✗'}</span> {nameOf(r.playerId)}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
          <span className="du-versus" aria-hidden>
            {t.versus}
          </span>
          <div ref={videoHost} className="du-video" />
        </div>
        {failed && !revealed && (
          <p className="warn center" role="status">
            {tt.newYear.noSound}{' '}
            <button className="link" onClick={player.again}>
              {tt.newYear.tryAgain}
            </button>
          </p>
        )}

        {guessing && (
          <section className="du-answers">
            {(here.length > 0 || (hostTeam && joins)) && (
              <ul className="du-here">
                {hostTeam && joins && (
                  <li>
                    <span className="du-team">{nameOf(hostTeam)}</span>
                    {SIDES.map((i) => (
                      <button key={i} aria-pressed={hostMember!.vote === i} disabled={hostMember!.locked} onClick={() => host.act({ type: 'vote', slot: i })}>
                        {view.pair[i].title}
                      </button>
                    ))}
                    <button className={`du-lock ${hostMember!.locked ? 'ghost' : 'primary'}`} disabled={hostMember!.vote === null} onClick={() => host.act({ type: 'lock', locked: !hostMember!.locked })}>
                      {hostMember!.locked ? t.unlock : hostMember!.vote === null ? t.pickFirst : t.lock}
                    </button>
                  </li>
                )}
                {here.map((x) => (
                  <li key={x.playerId}>
                    <span className="du-team">
                      {nameOf(x.playerId)} {x.ready && <span className="badge">{tt.modes.sharedLocked}</span>}
                    </span>
                    {SIDES.map((i) => (
                      <button key={i} onClick={() => onChange((g) => (g && g.round === round ? duelHere(g, x.playerId, i) : g))}>
                        {view.pair[i].title}
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            )}
            {split.length > 0 && <p className="warn center">{t.splitTeams(split.map((x) => nameOf(x.playerId)))}</p>}
            {hostTeam && !joins && (
              <p className="hint center">
                <button className="link" onClick={() => setJoins(true)}>
                  {tt.newYear.answerFor(nameOf(hostTeam))}
                </button>
              </p>
            )}
            <p className="hint center" role="status">
              {t.lockedCount(ready.length, waited.length)}{' '}
              {ready.length > 0 && ready.length < waited.length && (
                <button className="link" onClick={() => onChange((g) => (g && g.round === round ? finishDuel(room, g) : g))}>
                  {tt.newYear.goOn}
                </button>
              )}
            </p>
          </section>
        )}
        {told && !decided && (
          <div className="du-next">
            <button className="primary big" onClick={goOn}>
              {t.next}
            </button>
          </div>
        )}
        {decided && <p className="hint center">{t.winnerSoon}</p>}
      </div>

      {/* Spotify's and YouTube's players without a picture. */}
      <div className="embed-wrap hidden" aria-hidden>
        <div ref={hiddenHost} className="embed-host" />
      </div>
    </main>
  );
}
