import { useEffect, useRef, useState } from 'react';
import { asksForSong } from '../game/engine';
import { joinRoom, type ClientLink, type ClientStatus } from '../multiplayer/connection';
import {
  HOST_ID,
  connectedPhones,
  isValidCode,
  label,
  normalizeCode,
  votesByAnswer,
  votesBySlot,
  type GameView,
  type RoomView,
  type ScreenOrder,
  type ScreenReport,
} from '../multiplayer/protocol';
import { createYouTubePlayback } from '../youtube/playback';
import { createScreenFollower, type ScreenFollower } from '../youtube/screenPlayback';
import { videoCovered } from '../youtube/videoCover';
import { msg, useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { BonusQuestion } from './BonusQuestion';
import { BuzzBoard, Finished, Reveal, Scoreboard } from './Game';
import { closedReason, statusText } from './Remote';
import { Timeline } from './Timeline';
import { SpeedClock } from './TurnExtras';
import { TeamBoards, VideoStage } from './TvStage';
import { useTvPage } from './useTvPage';
import { useWakeLock } from './useWakeLock';

/** The game this TV shows, so a reload carries on. */
const TV_CODE_KEY = 'mq.tvCode';
/** Not the id this device has as a player, in case it is ever both. */
const TV_ID_KEY = 'mq.tvId';

export function savedTv(): string | null {
  try {
    const code = localStorage.getItem(TV_CODE_KEY) ?? '';
    return isValidCode(code) ? code : null;
  } catch {
    return null;
  }
}

function tvId(): string {
  let id = localStorage.getItem(TV_ID_KEY);
  if (!id) {
    id = `tv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(TV_ID_KEY, id);
  }
  return id;
}

/**
 * This screen is the TV: it joins the game with the code, shows it to everyone
 * and plays the music videos, while the host's phone runs the game.
 */
export function TvScreen({ initialCode, onLeave }: { initialCode?: string; onLeave: () => void }) {
  const [code, setCode] = useState<string | null>(() => initialCode ?? savedTv());
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (code) localStorage.setItem(TV_CODE_KEY, code);
  }, [code]);
  const forget = () => localStorage.removeItem(TV_CODE_KEY);
  const leave = () => {
    forget();
    onLeave();
  };
  if (!code) return <TvForm notice={notice} onJoin={setCode} onBack={leave} />;
  return (
    <ConnectedTv
      key={code}
      code={code}
      onLeave={leave}
      onClosed={forget}
      onNotFound={() => {
        forget();
        setNotice(msg().remote.notFound(code));
        setCode(null);
      }}
    />
  );
}

function TvForm({ notice, onJoin, onBack }: { notice: string | null; onJoin: (code: string) => void; onBack: () => void }) {
  const t = useT();
  const [code, setCode] = useState('');
  return (
    <main className="setup flow remote">
      <p>
        <button className="link" onClick={onBack}>
          ← {t.remote.back}
        </button>
      </p>
      <h2 className="screen-title">{t.tv.useAsTv}</h2>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (isValidCode(code)) onJoin(code);
        }}
      >
        <label className="field">
          <span>{t.tv.codeOnPhone}</span>
          <input
            className="code-input"
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            autoCapitalize="characters"
            autoComplete="off"
            autoFocus
            spellCheck={false}
            placeholder="ABCD"
            aria-label={t.remote.codeAria}
          />
        </label>
        {notice && <p className="warn">{notice}</p>}
        <button className="primary big" type="submit" disabled={!isValidCode(code)}>
          {t.tv.connect}
        </button>
      </form>
      <p className="hint center">{t.tv.connectHint}</p>
    </main>
  );
}

const NOTHING: ScreenReport = { load: 0, status: 'loading', playing: false, positionMs: 0, durationMs: 0 };

function ConnectedTv({ code, onLeave, onClosed, onNotFound }: { code: string; onLeave: () => void; onClosed: () => void; onNotFound: () => void }) {
  const t = useT();
  const [status, setStatus] = useState<ClientStatus>({ kind: 'connecting' });
  const [view, setView] = useState<RoomView | null>(null);
  /** When the last view arrived here, to count down the speed round's clock on this device. */
  const [viewAt, setViewAt] = useState(0);
  const [order, setOrder] = useState<ScreenOrder | null>(null);
  const [now, setNow] = useState<ScreenReport>(NOTHING);
  const videoHost = useRef<HTMLDivElement>(null);
  const follower = useRef<ScreenFollower | null>(null);
  const me = useRef(tvId()).current;
  useWakeLock(status.kind !== 'closed');
  useTvPage(true);

  useEffect(() => {
    let link: ClientLink | null = null;
    const f = createScreenFollower(
      () => createYouTubePlayback(videoHost.current!, { video: true }),
      (report) => {
        setNow(report);
        link?.send({ type: 'screen-report', report });
      },
    );
    follower.current = f;
    link = joinRoom(
      code,
      me,
      msg().tv.name,
      {
        onStatus: (s) => {
          setStatus(s);
          if (s.kind === 'not-found') onNotFound();
          if (s.kind === 'closed') {
            f.destroy();
            onClosed();
          }
        },
        onView: (v) => {
          setView(v);
          setViewAt(Date.now());
        },
        onScreen: (o) => {
          setOrder(o);
          f.order(o);
        },
      },
      { screen: true },
    );
    return () => {
      f.destroy();
      link?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, me]);

  const game = view?.game ?? null;
  const mine = view?.members.find((m) => m.id === me);
  const closed = status.kind === 'closed';
  const note = statusText(status);
  const phones = connectedPhones(view?.members ?? []);
  const onScreen = !!game && game.phase !== 'finished' && !closed;
  const guessing = game?.phase === 'guessing';
  const loaded = !!order && now.load === order.load && now.status === 'ready';
  const covered = videoCovered({
    guessing,
    atAnswer: !!view?.live.videoAtAnswer || (!!game && asksForSong(game)),
    showsTitle: order?.showsTitle,
    playing: now.playing,
    positionMs: now.positionMs,
    durationMs: now.durationMs,
  });

  return (
    <main className="game tv joined-tv">
      {game && !closed && <Scoreboard state={game} />}
      {/* Always here, only hidden, so YouTube's player survives from game to game. */}
      <section className={`tv-stage ${onScreen ? '' : 'hidden'}`}>
        <VideoStage hostRef={videoHost} video={loaded} covered={covered} guessing={guessing} playing={now.playing} lastGuess={game?.lastGuess ?? null} />
        {now.blocked && (
          <button className="primary big tv-tap" autoFocus onClick={() => follower.current?.tap()}>
            {t.tv.tapForSound}
          </button>
        )}
      </section>

      {closed ? (
        <section className="panel center">
          <h1>{t.remote.gameOver}</h1>
          <p>{closedReason(status.reason)}</p>
          {game?.phase === 'finished' && <Finished state={game} />}
        </section>
      ) : !game ? (
        <section className="panel center tv-wait">
          {view && mine ? (
            <>
              <h1>{t.tv.connected}</h1>
              {/* A host with an older version of the page takes this TV for a player. */}
              <p className={mine.screen ? '' : 'warn'}>{mine.screen ? t.tv.startOnPhone : t.tv.hostTooOld}</p>
              <p>
                <Rich text={t.tv.joinWithCode(code)} />
              </p>
              {phones.length > 0 && <p className="hint">{phones.map((m) => label(m)).join(' · ')}</p>}
              {note && <p className="warn">{note}</p>}
            </>
          ) : (
            <p className="hint">{note ?? t.remote.joining}</p>
          )}
        </section>
      ) : game.phase === 'finished' ? (
        <Finished state={game} />
      ) : (
        <Board game={game} view={view!} viewAt={viewAt} code={code} phones={phones.length} note={note} />
      )}

      <footer className="game-footer">
        <span className="muted">
          {t.remote.gameLabel} <strong>{code}</strong>
        </span>
        <button className="link" onClick={onLeave}>
          {t.tv.leave}
        </button>
      </footer>
    </main>
  );
}

function Board({ game, view, viewAt, code, phones, note }: { game: GameView; view: RoomView; viewAt: number; code: string; phones: number; note: string | null }) {
  const t = useT();
  const active = game.players[game.currentPlayerIndex];
  const guessing = game.phase === 'guessing';
  const buzz = game.mode === 'buzz';
  const shared = game.mode === 'shared';
  const voters = view.members.filter((m) => m.connected && m.teamId === active.id);
  // Same song for every team: the waiting teams don't see where the others vote.
  const votes = guessing && !shared ? votesBySlot(voters) : undefined;
  if (votes && view.live.hostPick !== null) {
    const host = view.members.find((m) => m.id === HOST_ID);
    const tag = t.remote.hostTag(host ? label(host) : t.app.defaultHost);
    votes.set(view.live.hostPick, [...(votes.get(view.live.hostPick) ?? []), tag]);
  }
  const question = guessing ? (game.question ?? null) : null;
  const guess = game.phase === 'revealed' ? game.lastGuess : null;
  const right = shared ? !!guess?.shared?.find((r) => r.playerId === active.id)?.correct : !!guess?.correct;
  return (
    <div className="board">
      <div className="board-main">
        <section className="panel turn">
          {note && <p className="warn">{note}</p>}
          {buzz ? (
            <h1>{t.modes.buzzHeading}</h1>
          ) : (
            <h1>
              {active.name}
              <span className="muted">{t.game.turnSuffix(active.name)}</span>
            </h1>
          )}
          {guess ? (
            <Reveal guess={guess} players={game.players} />
          ) : (
            <div className="mystery">
              {game.stealing && <p className="steal-banner">{t.modes.stealBanner}</p>}
              {/* Never the song itself, which the view holds then: this is the big screen. */}
              {buzz && game.buzzer && (
                <p className="steal-banner">
                  {t.modes.buzzedFirst(game.players.find((p) => p.id === game.buzzer!.playerId)?.name ?? '', game.buzzer.by)}
                </p>
              )}
              {shared && <p className="steal-banner">{t.modes.sharedBanner(game.picked?.length ?? 0, game.players.length)}</p>}
              {game.mode === 'speed' && <SpeedClock deadline={game.timeLeftMs !== undefined ? viewAt + game.timeLeftMs : null} />}
              {question && (
                <BonusQuestion kind={question.kind} choices={question.choices} selected={null} votes={shared ? undefined : votesByAnswer(voters)} />
              )}
              <p className="hint">
                <Rich text={phones ? t.tv.answerOnPhones : t.tv.joinWithCode(code)} />
              </p>
            </div>
          )}
        </section>
      </div>
      {buzz ? (
        <BuzzBoard players={game.players} targetCards={game.targetCards} highlightId={guess?.correct ? guess.song.id : undefined} />
      ) : (
        <TeamBoards
          players={game.players}
          currentPlayerIndex={game.currentPlayerIndex}
          targetCards={game.targetCards}
          active={
            <Timeline
              cards={active.timeline}
              selectable={false}
              selectedSlot={null}
              onSelect={() => {}}
              votes={votes}
              highlightId={guess && right ? guess.song.id : undefined}
              wrongCard={guess && !right ? guess.song : undefined}
            />
          }
        />
      )}
    </div>
  );
}
