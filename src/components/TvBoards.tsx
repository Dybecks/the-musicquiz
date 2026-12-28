import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { scoreOf, type Player, type Song } from '../game/engine';
import { useT } from '../i18n';
import { fitBoards } from './fitBoards';
import { Timeline } from './Timeline';

/** One team on the TV screen. */
export interface TvTeam {
  player: Player;
  /** It is this team's turn. */
  active?: boolean;
  /** The team has locked in its spot (mode 'shared'). */
  locked?: boolean;
  /** Votes from the team's phones, shown on the gaps between its cards. */
  votes?: Map<number, string[]>;
  /** The card the team just got, or the one it placed wrong. */
  highlightId?: string;
  wrongCard?: Song;
}

/** Space kept free under the boards. */
const BOTTOM = 12;
/** Cards lower than this have room for one line of text, and from TALL a title can take two. */
const LOW = 30;
const TALL = 54;
/** Never lower than this, so a very low window scrolls instead. */
const MIN_HEIGHT = 240;

/**
 * Every team's timeline on the TV screen, all in view at once: nobody can scroll
 * there. The cards shrink with the number of teams and the longest timeline (fitBoards.ts).
 */
export function TvBoards({ teams, targetCards }: { teams: TvTeam[]; targetCards: number }) {
  const t = useT();
  const place = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ height: 0, innerWidth: 0, innerHeight: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      if (!place.current || !grid.current) return;
      // From where the boards start on the unscrolled page down to the bottom of the window.
      const top = place.current.getBoundingClientRect().top + window.scrollY;
      const height = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - BOTTOM));
      const box = getComputedStyle(grid.current.parentElement!);
      const innerWidth = grid.current.clientWidth;
      const innerHeight = height - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom);
      setSize((s) => (s.height === height && s.innerWidth === innerWidth && s.innerHeight === innerHeight ? s : { height, innerWidth, innerHeight }));
    };
    measure();
    window.addEventListener('resize', measure);
    // The scores above can take more or less room, which moves the boards.
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(place.current!);
    watch?.observe(document.body);
    return () => {
      window.removeEventListener('resize', measure);
      watch?.disconnect();
    };
  }, []);

  // Room for one more card on every timeline, so nothing changes size when the answer comes.
  const rows = Math.max(...teams.map(({ player: { timeline }, highlightId }) => timeline.length + (timeline.some((c) => c.id === highlightId) ? 0 : 1)));
  const { columns, row } = fitBoards(size.innerWidth, size.innerHeight, teams.length, rows);

  return (
    <div className="tv-boards-place" ref={place}>
      <section className="panel board-timeline tv-wall" style={{ '--boards-h': `${size.height}px` } as CSSProperties}>
        <div ref={grid} className={`tv-grid ${row < LOW ? 'low' : row >= TALL ? 'tall' : ''}`} style={{ '--columns': columns, '--row': `${row}px` } as CSSProperties}>
          {teams.map(({ player, active, locked, votes, highlightId, wrongCard }) => (
            <div key={player.id} className={`tv-team ${active ? 'active' : ''} ${player.out ? 'out' : ''}`}>
              <h2>
                <span className="tv-team-name">{player.name}</span>
                <span className="muted tv-team-score">
                  {scoreOf(player)}/{targetCards}
                </span>
                {locked && (
                  <span className="tv-team-locked" title={t.modes.sharedLocked} aria-label={t.modes.sharedLocked}>
                    ✓
                  </span>
                )}
              </h2>
              <Timeline
                cards={player.timeline}
                selectable={false}
                selectedSlot={null}
                onSelect={() => {}}
                votes={votes}
                highlightId={highlightId}
                wrongCard={wrongCard}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
