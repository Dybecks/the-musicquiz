import type { ReactNode, Ref } from 'react';
import { scoreOf, type LastGuess, type Player } from '../game/engine';
import { useT } from '../i18n';
import { SongArt } from './SongArt';
import { Timeline } from './Timeline';

/**
 * The music video, with what covers it: a vinyl until it may show (or the
 * song's picture at the answer, for a song without a video). Used by the game
 * screen and by a TV that joined the game (TvScreen.tsx).
 */
export function VideoStage({
  hostRef,
  video,
  covered,
  guessing,
  playing,
  lastGuess,
}: {
  /** YouTube's player goes in here; nothing else may, since it replaces the contents. */
  hostRef: Ref<HTMLDivElement>;
  /** A video is loaded. */
  video: boolean;
  covered: boolean;
  guessing: boolean;
  playing: boolean;
  lastGuess: LastGuess | null;
}) {
  const t = useT();
  return (
    <div className="tv-screen">
      <div ref={hostRef} className={`tv-video ${video ? '' : 'off'}`} />
      {(!video || covered) && (
        <div className="tv-cover">
          {!guessing && lastGuess ? (
            <>
              <SongArt song={lastGuess.song} className="tv-art" />
              {!video && <p className="hint">{t.tv.noVideo}</p>}
            </>
          ) : (
            <div className={`vinyl ${playing ? 'spinning' : ''}`} aria-hidden>
              ?
            </div>
          )}
        </div>
      )}
      {/* YouTube shows the video's title at the top now and then: covered until the answer. */}
      {video && !covered && guessing && <div className="tv-title-cover" />}
    </div>
  );
}

/** Every team's timeline side by side; `active` is the one of the team whose turn it is. */
export function TeamBoards({
  players,
  currentPlayerIndex,
  targetCards,
  active,
}: {
  players: readonly Player[];
  currentPlayerIndex: number;
  targetCards: number;
  active: ReactNode;
}) {
  return (
    <section className="panel board-timeline tv-boards">
      {players.map((p, i) => (
        <div key={p.id} className={`tv-team ${i === currentPlayerIndex ? 'active' : ''} ${p.out ? 'out' : ''}`}>
          <h2>
            {p.name}{' '}
            <span className="muted">
              ({scoreOf(p)}/{targetCards})
            </span>
          </h2>
          {i === currentPlayerIndex ? active : <Timeline cards={p.timeline} selectable={false} selectedSlot={null} onSelect={() => {}} compact />}
        </div>
      ))}
    </section>
  );
}
