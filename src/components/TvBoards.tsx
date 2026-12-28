import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { scoreOf, type Player, type Song } from '../game/engine';
import { useT } from '../i18n';
import { fitBoards, fitRecap, fitStrips, stripColumns } from './fitBoards';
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

/**
 * Where the timelines go on the TV screen: beside the video, as one row per team under a
 * bigger video, or nowhere, for the biggest video (they are on the phones too).
 */
export type TvLayout = 'side' | 'under' | 'hidden';
export const TV_LAYOUTS: readonly TvLayout[] = ['side', 'under', 'hidden'];

/** Cards lower than this have room for one line of text, and from TALL a title can take two. */
const LOW = 30;
const TALL = 54;

/**
 * Tells styles.css how much of the TV screen's height is left under the header and the
 * scores (`--tv-top`), and its width (`--tv-width`), so the video and the timelines can share the rest.
 */
export function useTvTop(on: boolean) {
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const game = main.current;
    const scores = game?.querySelector<HTMLElement>(':scope > .scoreboard');
    if (!on || !game || !scores) return;
    const measure = () => {
      const bottom = scores.getBoundingClientRect().bottom + window.scrollY + parseFloat(getComputedStyle(scores).marginBottom);
      game.style.setProperty('--tv-top', `${Math.ceil(bottom)}px`);
      game.style.setProperty('--tv-width', `${game.clientWidth}px`);
    };
    measure();
    window.addEventListener('resize', measure);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(scores);
    // The header above the scores can change height too, which moves them.
    watch?.observe(document.body);
    return () => {
      window.removeEventListener('resize', measure);
      watch?.disconnect();
    };
  }, [on]);
  return main;
}

/** Steps of `data-fit` in styles.css, from full size to smallest. */
const FITS = 6;

/**
 * Beside a bigger video there is little room for the turn and the answer, and nobody can
 * scroll on a TV: their text is made smaller until it fits (`data-fit`), leaving out the
 * fun fact and then the picture when that isn't enough.
 */
export function useFitTurn(main: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const game = main.current;
    if (!on || !game) return;
    const fit = () => {
      const turn = game.querySelector<HTMLElement>('.turn');
      if (!turn) return;
      for (let step = 0; step < FITS; step++) {
        turn.dataset.fit = String(step);
        if (turn.scrollHeight <= turn.clientHeight + 1) break;
      }
    };
    fit();
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    size?.observe(game);
    // The fun fact and other texts come and go.
    const content = new MutationObserver(fit);
    content.observe(game, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', fit);
    // A picture takes its room first when it has loaded (load events don't bubble).
    game.addEventListener('load', fit, true);
    return () => {
      game.removeEventListener('load', fit, true);
      size?.disconnect();
      content.disconnect();
      window.removeEventListener('resize', fit);
      delete game.querySelector<HTMLElement>('.turn')?.dataset.fit;
    };
  }, [main, on]);
}

/**
 * Every team's timeline on the TV screen, all in view at once: nobody can scroll
 * there. The cards shrink with the number of teams and the longest timeline (fitBoards.ts).
 * Layout 'recap' is the small one under the video while the answer shows.
 */
export function TvBoards({ teams, targetCards, layout }: { teams: TvTeam[]; targetCards: number; layout: 'side' | 'under' | 'recap' }) {
  const t = useT();
  const grid = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const box = grid.current!;
    const measure = () => {
      // Rounded down: clientWidth can be up to half a pixel more than there is.
      const width = Math.floor(box.getBoundingClientRect().width);
      const height = box.clientHeight;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [layout]);

  // Room for one more card on every timeline, so nothing changes size when the answer comes.
  const cards = Math.max(...teams.map(({ player: { timeline }, highlightId }) => timeline.length + (timeline.some((c) => c.id === highlightId) ? 0 : 1)));
  const fitted = (): { className: string; style: Record<string, string | number> } => {
    if (layout === 'under') {
      const columns = stripColumns(teams.length, targetCards);
      const { name, card } = fitStrips(size.width, columns, cards);
      return { className: '', style: { '--columns': columns, '--name': `${name}px`, '--card-w': `${card}px` } };
    }
    if (layout === 'recap') {
      const { columns, name, card, line, titles } = fitRecap(size.width, size.height, teams.length, cards);
      return { className: titles ? '' : 'years', style: { '--columns': columns, '--name': `${name}px`, '--card-w': `${card}px`, '--line': `${line}px` } };
    }
    const { columns, row } = fitBoards(size.width, size.height, teams.length, cards);
    return { className: row < LOW ? 'low' : row >= TALL ? 'tall' : '', style: { '--columns': columns, '--row': `${row}px` } };
  };
  const { className, style } = fitted();

  return (
    <div className="tv-boards-place">
      <section className={`panel board-timeline tv-wall ${layout === 'side' ? 'tv-columns' : layout === 'under' ? 'tv-strips' : 'tv-strips tv-recap'}`}>
        <div ref={grid} className={`tv-grid ${className}`} style={style as CSSProperties}>
          {teams.map(({ player, active, locked, votes, highlightId, wrongCard }) => (
            <div key={player.id} className={`tv-team ${active ? 'active' : ''} ${player.out ? 'out' : ''}`}>
              <h2 className={locked ? 'locked' : undefined}>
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
