import { useEffect, useMemo, useRef, useState } from 'react';
import { useTopOfPage, useTopOfTurn } from './useTopOfPage';
import { LanguagePicker } from '../i18n/LanguagePicker';
import { useWakeLock } from './useWakeLock';
import { joinRoom, warmUp, type ClientLink, type ClientStatus } from '../multiplayer/connection';
import {
  cleanTeamName,
  HOST_ID,
  KICKED_REASON,
  canJudge,
  verdictVotes,
  freePlayers,
  isPlaying,
  MAX_TEAM_NAME,
  nextVotes,
  skipVotes,
  turnOf,
  isValidCode,
  label,
  normalizeCode,
  votesBySlot,
  votesByAnswer,
  readyToLock,
  type Audio,
  type ClientMessage,
  type Member,
  type RoomView,
} from '../multiplayer/protocol';
import { agrees, answerAhead, voteTurn, withAhead, type Ahead } from '../multiplayer/ahead';
import type { SpotifyProfile } from '../spotify/api';
import { AddMyMusic, type SongsAdded } from './AddMyMusic';
import { ListenHere } from './ListenHere';
import { AnswerCard, BuzzBoard, Finished, nextLabel, Reveal, Scoreboard, StillOpen } from './Game';
import { MissedSongs } from './MissedSongs';
import { Timeline } from './Timeline';
import { VerdictButtons, VerdictStatus } from './VerdictButtons';
import { BonusQuestion } from './BonusQuestion';
import { hasExtra, isSecret, modeOf, resultFor, teamsIn, upNext, type Song } from '../game/engine';
import { PowerUps } from './PowerUps';
import { Greeting } from './newyear/Greeting';
import { DuelList } from './duel/DuelList';
import { DuelPhone } from './duel/DuelPhone';
import { NewYearPhone } from './newyear/NewYearPhone';
import { BetPicker, BuzzedFirst, IntroInfo, SpeedClock } from './TurnExtras';
import { msg, useSoloTexts, useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { readJson, readStored, writeJson, writeStored } from '../lib/storage';
import { Score } from './Score';

/** The game this phone joined last, so a reload carries on. */
const REMOTE_KEY = 'mq.remote';
const MEMBER_KEY = 'mq.memberId';
const NAME_KEY = 'mq.remoteName';
/** '1': the music plays on this phone too, also after a reload. */
const LISTEN_KEY = 'mq.listenHere';

const savedListen = () => readStored(LISTEN_KEY) === '1';
const saveListen = (on: boolean) => writeStored(LISTEN_KEY, on ? '1' : '0');

/** A tap the host hasn't confirmed in this long is taken back on this phone. */
const AHEAD_MS = 3000;

interface Session {
  code: string;
  name: string;
}

export function savedRemote(): Session | null {
  const s = readJson<Session>(REMOTE_KEY);
  return s?.code && isValidCode(s.code) ? s : null;
}

function memberId(): string {
  let id = readStored(MEMBER_KEY);
  if (!id) {
    id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    writeStored(MEMBER_KEY, id);
  }
  return id;
}

interface Props {
  /** A code from a join link. */
  initialCode?: string;
  onLeave: () => void;
  /** A game is on, and fills the page: an ordinary one, or the New Year quiz with a look of its own. */
  onPlaying: (game: RemoteGame) => void;
  /** The background the game's music brings. */
  onBackdrop: (kind: string | undefined) => void;
  /** This phone's own Spotify login, if any (only for adding songs). */
  profile: SpotifyProfile | null;
}

/** What a phone follows, once a game is on and its team picked. */
export type RemoteGame = 'game' | 'newYear' | null;

/** A phone following a game hosted on another device: pick a team and vote. */
export function Remote({ initialCode, onLeave, onPlaying, onBackdrop, profile }: Props) {
  const [session, setSession] = useState<Session | null>(() => {
    const saved = savedRemote();
    return saved && (!initialCode || saved.code === initialCode) ? saved : null;
  });
  const [notice, setNotice] = useState<string | null>(null);

  const leave = () => {
    writeStored(REMOTE_KEY, null);
    onLeave();
  };

  if (!session) {
    return (
      <JoinForm
        initialCode={initialCode}
        notice={notice}
        onJoin={(s) => {
          writeJson(REMOTE_KEY, s);
          writeStored(NAME_KEY, s.name);
          setNotice(null);
          setSession(s);
        }}
        onBack={leave}
      />
    );
  }
  return (
    <Joined
      key={session.code}
      session={session}
      profile={profile}
      onLeave={leave}
      onPlaying={onPlaying}
      onBackdrop={onBackdrop}
      onNotFound={() => {
        writeStored(REMOTE_KEY, null);
        setNotice(msg().remote.notFound(session.code));
        setSession(null);
      }}
    />
  );
}

function JoinForm({
  initialCode,
  notice,
  onJoin,
  onBack,
}: {
  initialCode?: string;
  notice: string | null;
  onJoin: (s: Session) => void;
  onBack: () => void;
}) {
  const t = useT().remote;
  const [code, setCode] = useState(initialCode ?? '');
  const [name, setName] = useState(() => readStored(NAME_KEY) ?? '');
  useEffect(warmUp, []);
  const ok = isValidCode(code) && name.trim().length > 0;
  return (
    <main className="setup flow remote">
      <p>
        <button className="link" onClick={onBack}>
          ← {t.back}
        </button>
      </p>
      <h2 className="screen-title">{t.joinGame}</h2>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          // Silent until asked for: most are in the same room as the host's screen.
          saveListen(false);
          onJoin({ code, name: name.trim() });
        }}
      >
        <label className="field">
          <span>{t.codeLabel}</span>
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            placeholder="ABCD"
            aria-label={t.codeAria}
          />
        </label>
        <label className="field">
          <span>{t.yourName}</span>
          <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoComplete="nickname" autoFocus={!!initialCode && !name} placeholder={t.namePlaceholder} />
        </label>
        {notice && <p className="warn">{notice}</p>}
        <button className="primary big" type="submit" disabled={!ok}>
          {t.join}
        </button>
      </form>
      <p className="hint center">{t.joinHint}</p>
    </main>
  );
}

function statusText(status: ClientStatus): string | null {
  switch (status.kind) {
    case 'connecting':
      return msg().remote.connecting;
    case 'reconnecting':
      return msg().remote.reconnecting;
    case 'stuck':
      // What got through tells the host what to try (and us what broke).
      return `${msg().remote.stuck}\n${msg().remote.stuckDetail(status.server, status.relay)}`;
    case 'error':
      return status.message;
    default:
      return null;
  }
}

function Joined({
  session,
  profile,
  onLeave,
  onPlaying,
  onBackdrop,
  onNotFound,
}: {
  session: Session;
  profile: SpotifyProfile | null;
  onLeave: () => void;
  onPlaying: (game: RemoteGame) => void;
  /** The background the game's music brings. */
  onBackdrop: (kind: string | undefined) => void;
  onNotFound: () => void;
}) {
  const tt = useT();
  const t = tt.remote;
  const [status, setStatus] = useState<ClientStatus>({ kind: 'connecting' });
  const [hostView, setView] = useState<RoomView | null>(null);
  /** Everyone for themselves: this phone is a player of its own, with no team to pick. */
  const eachAlone = !!hostView?.solo;
  useSoloTexts(eachAlone);
  /** This phone's latest tap, shown right away while it is on its way to the host and back. */
  const [ahead, setAhead] = useState<Ahead | null>(null);
  /** When the last view arrived here, to count down the speed round's clock on this device. */
  const [viewAt, setViewAt] = useState(0);
  const [added, setAdded] = useState<SongsAdded | null>(null);
  /** The music plays on this phone too, in step with the host. */
  const [listenHere, setListenHere] = useState(savedListen);
  const [audio, setAudio] = useState<Audio | null>(null);
  const link = useRef<ClientLink | null>(null);
  const me = useRef(memberId()).current;

  useEffect(() => {
    const l = joinRoom(session.code, me, session.name, {
      onStatus: (s) => {
        setStatus(s);
        if (s.kind === 'not-found') onNotFound();
        if (s.kind === 'closed') writeStored(REMOTE_KEY, null);
      },
      onView: (v) => {
        setView(v);
        setViewAt(Date.now());
      },
      onSongsAdded: (n, skipped) => setAdded({ added: n, skipped }),
      onAudio: setAudio,
    });
    link.current = l;
    return () => l.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.code, session.name, me]);

  // Playing: the screen stays on. Waiting for the start too, so the phone is ready when it comes.
  useWakeLock(status.kind !== 'closed');
  // The lobby, the game and the result each start at their top.
  useTopOfPage(!hostView?.game ? 'lobby' : hostView.game.phase === 'finished' ? 'finished' : 'game');

  const playingGame = hostView?.game;
  useTopOfTurn(playingGame?.phase === 'guessing' && !playingGame.newYear ? turnOf(playingGame) : null);

  const hostMine = hostView?.members.find((m) => m.id === me);
  const turnNow = hostView?.game ? voteTurn(hostView.game) : null;
  // The host has it, or the turn is over: from here on it is the host's word that counts.
  const aheadDone = !!ahead && (ahead.turn !== turnNow || !hostMine || agrees(hostMine, ahead));
  useEffect(() => {
    if (!ahead) return;
    if (aheadDone) return setAhead(null);
    // The host said no, or never got it.
    const timer = setTimeout(() => setAhead(null), AHEAD_MS);
    return () => clearTimeout(timer);
  }, [ahead, aheadDone]);
  const view = useMemo(() => (hostView && ahead && !aheadDone ? withAhead(hostView, me, ahead) : hostView), [hostView, ahead, aheadDone, me]);

  const send = (msg: ClientMessage) => {
    if (!link.current?.send(msg) || turnNow === null) return;
    setAhead((cur) => answerAhead(cur, msg, turnNow));
  };
  const leave = () => {
    send({ type: 'team', teamId: null });
    onLeave();
  };

  const mine = view?.members.find((m) => m.id === me);

  /** The turn whose song has been playing: silence after that is a pause, not a wait for the start. */
  const turnKey = view?.game ? turnOf(view.game) : null;
  const [heard, setHeard] = useState<string | null>(null);
  useEffect(() => {
    if (view?.live.playing) setHeard(turnKey);
  }, [view?.live.playing, turnKey]);

  // Tell the host where this phone hears the music (again after the host's page reloads).
  const hostKnows = mine ? !!mine.listen === listenHere : true;
  useEffect(() => {
    if (!hostKnows) send({ type: 'listen', on: listenHere });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostKnows, listenHere, view]);
  const chooseListen = (on: boolean) => {
    saveListen(on);
    setListenHere(on);
    if (!on) setAudio(null);
    send({ type: 'listen', on });
  };

  // The New Year quiz has its own sky, once a team is picked.
  const newYear = !!view?.game?.newYear;
  const playing = !!view?.game && !(newYear && !view.teams.some((team) => team.id === mine?.teamId));
  useEffect(() => {
    onPlaying(!playing ? null : newYear ? 'newYear' : 'game');
    return () => onPlaying(null);
  }, [onPlaying, playing, newYear]);
  const backdrop = view?.game?.backdrop;
  useEffect(() => {
    onBackdrop(backdrop);
    return () => onBackdrop(undefined);
  }, [onBackdrop, backdrop]);

  const header = (
    <div className="remote-head">
      <span className="who">
        {mine?.emoji && (
          <button className="avatar-button small" title={tt.share.anotherPicture} onClick={() => send({ type: 'reroll' })}>
            {mine.emoji}
          </button>
        )}
        <span>
          {session.name} · {t.gameLabel} <strong>{session.code}</strong>
        </span>
      </span>
      <button className="link" onClick={leave}>
        {t.leave}
      </button>
    </div>
  );

  if (status.kind === 'closed') {
    return (
      <main className="remote">
        <section className="panel center">
          <h1>{status.reason === KICKED_REASON ? t.removed : t.gameOver}</h1>
          <p>{closedReason(status.reason)}</p>
          {view?.game && view.game.phase === 'finished' && <Finished state={view.game} />}
          <button className="primary big" onClick={onLeave}>
            {t.back}
          </button>
        </section>
      </main>
    );
  }

  const note = statusText(status);
  // Stays in sight however far down the timeline the phone is: nothing tapped now reaches the host.
  const noteLine = note && (
    <p className="conn-note status-note" role="status">
      {note}
    </p>
  );

  if (!view || !mine) {
    return (
      <main className="remote">
        {header}
        <section className="panel center connecting" role="status">
          <div className={`vinyl ${status.kind === 'error' ? '' : 'spinning'}`} aria-hidden>
            ♪
          </div>
          <h1>{status.kind === 'stuck' ? t.stuckTitle : status.kind === 'connecting' ? t.connecting : t.joining}</h1>
          <p className="hint status-note">{status.kind === 'connecting' ? t.connectingHint : note}</p>
          {(status.kind === 'stuck' || status.kind === 'error') && (
            <button className="ghost" onClick={leave}>
              {t.back}
            </button>
          )}
        </section>
      </main>
    );
  }

  const greeting = <Greeting silent />;
  const game = view.game;
  const myTeam = view.teams.find((t) => t.id === mine.teamId);
  const listenPanel = listenHere ? (
    <>
      <div className="hear-row">
        <strong>{t.musicHere}</strong>
        <button className="link" onClick={() => chooseListen(false)}>
          {t.musicHereOff}
        </button>
      </div>
      {game && game.phase !== 'finished' && <ListenHere audio={audio} />}
    </>
  ) : (
    <section className="panel hear">
      <p>
        <strong>{t.musicAtHost}</strong>
      </p>
      <p className="hint">{t.musicAtHostHint}</p>
      <button className="ghost" onClick={() => chooseListen(true)}>
        {t.musicHereToo}
      </button>
    </section>
  );
  const addMusic = <AddMyMusic
      profile={profile}
      added={added}
      onSend={(songs) => send({ type: 'songs', songs })}
      onSendLinks={(ids) => send({ type: 'song-links', ids })}
    />;

  const teamPicker = (
    <>
      {/* Without a team, the lobby's own heading asks already. */}
      {(myTeam || game) && <h2 className="screen-title">{myTeam ? t.switchTeam : t.whichTeam}</h2>}
      <div className="choices">
        {view.teams.map((t) => {
          const members = view.members.filter((m) => m.teamId === t.id);
          return (
            <button
              key={t.id}
              className={`choice team-choice ${t.id === mine.teamId ? 'selected' : ''}`}
              onClick={() => send({ type: 'team', teamId: t.id })}
            >
              <strong>{t.name}</strong>
              <span>{members.length ? members.map((m) => <Who key={m.id} member={m} />) : tt.remote.nobodyYet}</span>
            </button>
          );
        })}
      </div>
    </>
  );

  // Everyone for themselves, before the start: joining was all there was to do.
  if (!game && eachAlone) {
    return (
      <main className="remote">
        {header}
        {noteLine}
        {greeting}
        <section className="panel lobby">
          <h1>{t.waitingStart}</h1>
          {myTeam && (
            <p className="hint">
              <Rich text={t.onTeam(myTeam.name)} />
            </p>
          )}
          {view.pendingSongs > 0 && <p className="hint">{t.pendingSongs(view.pendingSongs)}</p>}
          <h2>{t.whoIsIn}</h2>
          <p className="solo-players">
            {view.teams.filter((p) => !view.members.some((m) => m.id === p.id && !m.connected)).map((p) => (
              <Who key={p.id} member={{ ...(view.members.find((m) => m.id === p.id) ?? { id: p.id, connected: true }), name: p.name }} />
            ))}
          </p>
        </section>
        {listenPanel}
        {addMusic}
      </main>
    );
  }

  // Before the game starts (or between games): pick a team and wait.
  if (!game) {
    return (
      <main className="remote">
        {header}
        {noteLine}
        {greeting}
        <section className="panel lobby">
          <h1>{myTeam ? t.waitingStart : t.whichTeam}</h1>
          <p className="hint">
            {myTeam ? (
              <>
                <Rich text={t.onTeam(myTeam.name)} /> {t.canSwitch}
              </>
            ) : (
              t.pickTeam
            )}
          </p>
          {myTeam && <TeamName team={myTeam} onRename={(name) => send({ type: 'team-name', name })} />}
          {view.pendingSongs > 0 && <p className="hint">{t.pendingSongs(view.pendingSongs)}</p>}
        </section>
        {teamPicker}
        {listenPanel}
        {addMusic}
      </main>
    );
  }

  if (!myTeam) {
    return (
      <main className="remote pick-first">
        {header}
        {noteLine}
        {/* In the same place as in the game below, so a phone playing the music keeps its player when a team is picked. */}
        {listenPanel}
        {eachAlone ? <JoinRunning view={view} send={send} /> : teamPicker}
        {addMusic}
      </main>
    );
  }

  /** Seldom needed while playing, so it opens on a tap. */
  const more = (
    <>
      <details className="share-more remote-more">
        <summary>{game.newYear || game.duel ? t.moreHere : t.more}</summary>
        <p className="hint center">
          <Rich text={t.onTeam(myTeam.name)} />{' '}
          {!eachAlone && (
            <button className="link" onClick={() => send({ type: 'team', teamId: null })}>
              {t.changeTeam}
            </button>
          )}
        </p>
        {!eachAlone && <TeamName team={myTeam} onRename={(name) => send({ type: 'team-name', name })} />}
        {!listenHere && listenPanel}
        {!game.newYear && !game.duel && addMusic}
      </details>
      {/* On phones the header makes room for the game (styles.css). */}
      <div className="remote-lang">
        <LanguagePicker />
      </div>
    </>
  );

  /** Play buttons for the songs, which sound on the host's device. */
  const replay = view.live.replay && { ...view.live.replay, onToggle: (song: Song) => send({ type: 'replay', songId: song.id, playing: !(view.live.replay!.id === song.id && (view.live.replay!.playing || view.live.replay!.loading)) }) };

  if (game.newYear) {
    return (
      <main className="remote game ny ny-phone">
        {header}
        {noteLine}
        {listenHere && listenPanel}
        <NewYearPhone view={view} me={me} send={send} />
        {more}
      </main>
    );
  }

  if (game.phase === 'finished') {
    return (
      <main className="remote game">
        {header}
        <Finished state={game} ownTeamId={myTeam.id} replay={replay} />
        {game.duel && <DuelList duel={game.duel} replay={replay} />}
        {view.live.replay && <p className="hint center">{t.replayHint}</p>}
        <p className="hint center">{t.stayHere}</p>
      </main>
    );
  }

  if (game.duel) {
    return (
      <main className="remote game">
        {header}
        {noteLine}
        {listenHere && listenPanel}
        <DuelPhone view={view} me={me} send={send} replay={replay} next={<NextSong view={view} me={me} send={send} />} />
        {more}
      </main>
    );
  }

  // With the same song for every team, each phone shows its own team.
  const gameMode = modeOf(game);
  const active = (gameMode === 'shared' && game.players.find((p) => p.id === myTeam.id)) || game.players[game.currentPlayerIndex];
  const teamMembers = view.members.filter((m) => m.teamId === active.id && isPlaying(m));
  /** Nobody else on the team to agree with: the guess is theirs alone. */
  const solo = teamMembers.length === 1 && teamMembers[0].id === me;
  /** Mode 'buzz': no turns; anyone buzzes in, and the others judge. */
  const buzz = gameMode === 'buzz';
  /** Mode 'shared': no turns either; every team places the song at the same time. */
  const shared = gameMode === 'shared';
  /** Out of the game (extra 'sudden'): this phone only follows along. */
  const out = !!game.players.find((p) => p.id === myTeam.id)?.out;
  /** Unless they take turns: then this is the team placing now. */
  const turnTeam = shared ? game.players.find((p) => p.id === game.sharedTurn) : undefined;
  const myTurn = !buzz && !out && game.phase === 'guessing' && (shared ? !game.picked?.includes(myTeam.id) && (!game.sharedTurn || game.sharedTurn === myTeam.id) : myTeam.id === active.id);
  const host = view.members.find((m) => m.id === HOST_ID);
  const question = game.phase === 'guessing' ? game.question ?? null : null;
  /** When the clock runs out, on this device: to lock in, or to say the answer after a buzz. */
  const deadline = game.timeLeftMs !== undefined ? viewAt + game.timeLeftMs : null;

  // The votes, plus the spot the host has tapped (when the host isn't voting on this team).
  const shownRight = shared ? !!game.lastGuess?.shared?.find((r) => r.playerId === active.id)?.correct : !!game.lastGuess?.correct;
  const split = shared ? !!view.splitTeams?.includes(myTeam.id) : view.split;
  const votes = game.phase === 'guessing' ? votesBySlot(teamMembers) : undefined;
  if (votes && !shared && view.live.hostPick !== null && host?.teamId !== active.id) {
    const tag = t.hostTag(host ? label(host) : tt.app.defaultHost);
    votes.set(view.live.hostPick, [...(votes.get(view.live.hostPick) ?? []), tag]);
  }

  const paused = game.buzzer ? t.songPaused : heard !== turnKey ? t.waitingSong : game.mode === 'intro' ? t.introOver : t.songPaused;
  /** The team on turn has the intro's own buttons, and nobody plays over a team that is answering. */
  const ownIntro = game.mode === 'intro' && myTurn;

  return (
    <main className="remote game">
      {header}
      {noteLine}
      {listenHere && listenPanel}
      <Scoreboard state={game} ownTeamId={myTeam.id} />
      <div className="board">
        <div className="board-main">
          <section className={`panel turn ${myTurn ? 'mine' : ''}`}>
            {buzz || (shared && !turnTeam) ? (
              <h1>{game.phase === 'revealed' ? tt.game.answerHeading : buzz ? tt.modes.buzzHeading : tt.modes.sharedHeading}</h1>
            ) : game.phase === 'revealed' ? (
              <h1>{isSecret(game.lastGuess) ? tt.modes.stealHeading : tt.game.answerHeading}</h1>
            ) : myTurn ? (
              <h1>{t.yourTurn}</h1>
            ) : (
              <h1>
                {(turnTeam ?? active).name}
                <span className="muted">{tt.game.turnSuffix((turnTeam ?? active).name)}</span>
              </h1>
            )}
            <StillOpen game={game} />
            {game.phase === 'revealed' && game.lastGuess ? (
              <>
                <Reveal guess={game.lastGuess} players={game.players} ownTeamId={myTeam.id} />
                <NextSong view={view} me={me} send={send} />
              </>
            ) : (
              <>
                <div className="now-playing">
                  <div className={`vinyl mini ${view.live.playing ? 'spinning' : ''}`} aria-hidden>
                    ?
                  </div>
                  <span className="hint">{view.live.playing ? t.playing : paused}</span>
                  {view.nextRule !== 'host' && !ownIntro && !game.buzzer && (
                    <button className="ghost" onClick={() => send({ type: 'play', playing: !view.live.playing })}>
                      {view.live.playing ? tt.game.pause : t.playShort}
                    </button>
                  )}
                </div>
                {buzz ? (
                  <BuzzPhone view={view} me={me} myTeamId={myTeam.id} deadline={deadline} send={send} />
                ) : myTurn ? (
                  <p>{solo ? t.soloHint : t.voteHint}</p>
                ) : out ? (
                  <p className="hint">{tt.modes.youAreOut}</p>
                ) : shared ? (
                  <p className="hint">{turnTeam && !game.picked?.includes(myTeam.id) ? tt.modes.sharedWaitTurn(turnTeam.name) : game.passed?.includes(myTeam.id) ? tt.modes.sharedPassedYou : tt.modes.sharedWaitOthers}</p>
                ) : (
                  <p className="hint">{(teamMembers.length ? t.otherVoting : t.otherAway)(active.name)}</p>
                )}
                {shared && <p className="steal-banner">{tt.modes.sharedCount(game.picked?.length ?? 0, teamsIn(game.players).length)}</p>}
                {game.stealing && <p className="steal-banner">{tt.modes.stealBanner}</p>}
                {hasExtra(game, 'betting') && (shared ? !out : game.bet !== undefined) && (
                  <BetPicker bet={(shared ? game.bets?.[myTeam.id] : game.bet) ?? 0} onSet={myTurn ? (amount) => send({ type: 'bet', amount }) : undefined} />
                )}
                {game.mode === 'speed' && <SpeedClock deadline={deadline} />}
                {game.mode === 'intro' && game.clipMs !== undefined && <IntroInfo clipMs={game.clipMs} onReplay={myTurn ? () => send({ type: 'intro', longer: false, turn: turnOf(game), clipMs: game.clipMs! }) : undefined} onLonger={myTurn ? () => send({ type: 'intro', longer: true, turn: turnOf(game), clipMs: game.clipMs! }) : undefined} />}
                {hasExtra(game, 'powerups') && (
                  <PowerUps game={game} onUse={myTurn ? (power, target) => send({ type: 'power', power, ...(target ? { target } : {}) }) : undefined} />
                )}
                {question && (
                  <BonusQuestion
                    kind={question.kind}
                    choices={question.choices}
                    selected={myTurn ? (mine.answer ?? null) : null}
                    onSelect={myTurn ? (choice) => send({ type: 'answer', choice }) : undefined}
                    votes={votesByAnswer(teamMembers)}
                  />
                )}
                {/* Alone on the team: the lock at the spot already says it. */}
                {!buzz && !solo && (!shared || myTurn || game.picked?.includes(myTeam.id)) && (
                  <ul className="voters">
                    {teamMembers.map((m) => (
                      <li key={m.id} className={m.locked ? 'locked' : m.vote !== null ? 'voted' : ''}>
                        <Who member={m} />
                        {m.id === me && t.you}: {m.locked ? t.lockedIn : m.vote !== null ? t.voted : t.thinking}
                      </li>
                    ))}
                  </ul>
                )}
                {split && <p className="warn">{question ? tt.modes.split : tt.game.split}</p>}
              </>
            )}
          </section>

          <MissedSongs misses={game.misses} players={game.players} />
        </div>

        {buzz ? (
          <BuzzBoard
            players={game.players}
            targetCards={game.targetCards}
            highlightId={game.phase === 'revealed' && game.lastGuess?.correct ? game.lastGuess.song.id : undefined}
          />
        ) : (
          <section className="panel board-timeline">
            <h2>
              {active.id === myTeam.id ? tt.game.yourTimeline : tt.game.timeline(active.name)}{' '}
              <Score player={active} target={game.targetCards} />
            </h2>
            <Timeline
              cards={active.timeline}
              selectable={myTurn}
              selectedSlot={myTurn ? mine.vote : null}
              onSelect={(slot) => send({ type: 'vote', slot: slot === mine.vote ? null : slot })}
              votes={votes}
              lock={
                myTurn
                  ? {
                      locked: mine.locked,
                      disabled: !mine.locked && !readyToLock(mine, !!question),
                      label: mine.locked ? tt.game.lockedTapToChange : readyToLock(mine, !!question) ? solo ? tt.game.lockGuess : tt.game.lockMyVote : tt.modes.answerToo,
                      onPress: () => send({ type: 'lock', locked: !mine.locked }),
                    }
                  : undefined
              }
              highlightId={game.phase === 'revealed' && shownRight ? game.lastGuess!.song.id : undefined}
              wrongCard={game.phase === 'revealed' && game.lastGuess && !shownRight && !(shared && !resultFor(game.lastGuess, active.id)) && !isSecret(game.lastGuess) ? game.lastGuess.song : undefined}
            />
          </section>
        )}
      </div>
      {more}
    </main>
  );
}

/**
 * Why the game ended, in this phone's language. Hosts send a code (see
 * connection.ts); older hosts sent the English text, which is matched too.
 */
function closedReason(reason: string): string {
  const t = msg().remote;
  if (reason === 'ended' || reason === 'The host ended the game.') return t.hostEnded;
  if (reason === 'stopped' || reason === 'The host stopped sharing the game.') return t.hostStopped;
  if (reason === KICKED_REASON) return t.removedText;
  return reason;
}

function Who({ member }: { member: Pick<Member, 'id' | 'name' | 'connected' | 'emoji'> }) {
  const t = useT();
  return (
    <span className={`who-chip ${member.connected ? '' : 'offline'}`}>
      {member.emoji && <span className="avatar">{member.emoji}</span>}
      {member.name}
      {member.id === HOST_ID && t.share.host}
    </span>
  );
}

/** Everyone for themselves, and the game has started: in as a new player, or as one whose phone is gone. */
function JoinRunning({ view, send }: { view: RoomView; send: (msg: ClientMessage) => void }) {
  const t = useT().remote;
  if (view.game!.phase === 'finished') return <p className="hint center">{t.stayHere}</p>;
  const free = freePlayers(view.teams, view.members);
  return (
    <>
      <h2 className="screen-title">{t.gameIsOn}</h2>
      <button className="primary big" disabled={!view.canJoin} onClick={() => send({ type: 'join' })}>
        {t.joinNow}
      </button>
      {(!view.canJoin || (view.game!.mode !== 'buzz' && !view.game!.newYear && !view.game!.duel)) && <p className="hint center">{view.canJoin ? t.joinNowHint : t.joinFull}</p>}
      {free.length > 0 && (
        <>
          <p className="hint">{t.takeOver}</p>
          <div className="choices">
            {free.map((p) => (
              <button key={p.id} className="choice team-choice" onClick={() => send({ type: 'team', teamId: p.id })}>
                <strong>{p.name}</strong>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Lets a team member rename their team; the host's screen and every phone follow. */
function TeamName({ team, onRename }: { team: { id: string; name: string }; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const t = useT().remote;
  const [name, setName] = useState(team.name);
  if (!editing)
    return (
      <p className="hint center">
        <button
          className="link"
          onClick={() => {
            setName(team.name);
            setEditing(true);
          }}
        >
          {t.renameTeam(team.name)}
        </button>
      </p>
    );
  const clean = cleanTeamName(name);
  return (
    <form
      className="team-rename"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean && clean !== team.name) onRename(clean);
        setEditing(false);
      }}
    >
      <input value={name} maxLength={MAX_TEAM_NAME} onChange={(e) => setName(e.target.value)} aria-label={t.teamName} autoFocus />
      <button type="submit" className="primary" disabled={!clean}>
        {t.save}
      </button>
      <button type="button" className="ghost" onClick={() => setEditing(false)}>
        {t.cancel}
      </button>
    </form>
  );
}

/** After the reveal: move on to the next song, as the host allows (one tap, or most players). */
function NextSong({ view, me, send }: { view: RoomView; me: string; send: (msg: ClientMessage) => void }) {
  const tt = useT();
  const t = tt.remote;
  const game = view.game!;
  const turn = turnOf(game);
  const label = nextLabel(tt, game, upNext(game).name, t.nextSong);
  if (view.nextRule === 'host') return <p className="hint center">{t.hostStartsNext}</p>;
  if (view.nextRule === 'anyone')
    return (
      <div className="action-bar">
        <button className="primary big" onClick={() => send({ type: 'next', turn })}>
          {label}
        </button>
      </div>
    );
  const want = view.members.find((m) => m.id === me)?.next === turn;
  const { yes, needed } = nextVotes(view.members, turn);
  return (
    <div className="action-bar">
      {want ? (
        <button className="ghost big" onClick={() => send({ type: 'next', turn, want: false })}>
          {t.readyTapToWait}
        </button>
      ) : (
        <button className="primary big" onClick={() => send({ type: 'next', turn, want: true })}>
          {label}
        </button>
      )}
      <p className="hint center vote-status">
        {t.wantNext(yes, needed)}
      </p>
    </div>
  );
}

/**
 * Mode 'buzz' on a phone: a buzzer while the song plays; once a team has buzzed
 * in, the answer and a verdict for the judges (the other teams), and a note for
 * the team that answers. When nobody else is here it gives the verdict itself,
 * without seeing the answer first.
 */
function BuzzPhone({ view, me, myTeamId, deadline, send }: { view: RoomView; me: string; myTeamId: string; deadline: number | null; send: (msg: ClientMessage) => void }) {
  const tm = useT().modes;
  const game = view.game!;
  const buzzer = game.buzzer;
  if (!buzzer) {
    const turn = turnOf(game);
    const wantsSkip = view.members.find((m) => m.id === me)?.skip === turn;
    const skips = skipVotes(view.members, turn);
    return (
      <>
        <p className="buzz-rules">{tm.buzzHint}</p>
        <div className="action-bar">
          <div className="buzz-buttons buzz-pad">
            <button className="primary big" onClick={() => send({ type: 'buzz' })}>
              {tm.buzzButton}
            </button>
          </div>
          <button className="ghost buzz-nobody" aria-pressed={wantsSkip} onClick={() => send({ type: 'skip', turn, want: !wantsSkip })}>
            {wantsSkip ? tm.skipTakeBack : tm.skipVote}
          </button>
          <p className="hint center vote-status">{tm.skipCount(skips.yes, skips.total)}</p>
        </div>
      </>
    );
  }
  const team = game.players.find((p) => p.id === buzzer.playerId)?.name ?? '';
  const judge = canJudge(view.members, game, me);
  const votes = verdictVotes(view.members, game);
  const ownTeam = buzzer.playerId === myTeamId;
  return (
    <>
      <BuzzedFirst team={team} by={buzzer.by} solo={!!view.solo} deadline={deadline} own={ownTeam} />
      {!judge ? (
        <>
          <p>{tm.buzzYouBuzzed}</p>
          {votes.total > 1 && <VerdictStatus votes={votes} />}
        </>
      ) : (
        <>
          <p>{ownTeam ? tm.buzzSelfJudge : tm.buzzJudgeHint}</p>
          {/* The team that answers never sees it before the verdict, not even when it judges itself. */}
          {!ownTeam && <AnswerCard song={buzzer.song} />}
          <div className="action-bar buzz-buttons">
            <VerdictButtons onJudge={(right) => send({ type: 'judge', right })} votes={votes} mine={view.members.find((m) => m.id === me)?.verdict} />
          </div>
        </>
      )}
    </>
  );
}
