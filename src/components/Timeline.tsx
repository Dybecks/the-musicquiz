import { Fragment, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { isOpenSlot, type Song } from '../game/engine';
import { msg, useT } from '../i18n';
import { SongArt } from './SongArt';
import { VoteChips } from './VoteChips';

/** The button that locks in the picked spot, shown at that spot. */
export interface Lock {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Already locked in: the button takes it back. */
  locked?: boolean;
}

/** Hearing the songs again, on the result page. */
export interface Replay {
  /** The songs that can be played. */
  songs: readonly string[];
  /** The song last asked for. */
  id: string | null;
  playing: boolean;
  loading: boolean;
  onToggle: (song: Song) => void;
}

interface Props {
  cards: Song[];
  /** The spots can be tapped. Without it the timeline is only shown. */
  selectable?: boolean;
  selectedSlot?: number | null;
  onSelect?: (slot: number) => void;
  /** Card to highlight as newly added. */
  highlightId?: string;
  /** A wrongly placed song, shown where it really belonged. */
  wrongCard?: Song;
  compact?: boolean;
  /** Votes from the team's phones, as slot → names. Shown on the gaps, even when they can't be tapped. */
  votes?: Map<number, string[]>;
  /** Locks in the picked spot. */
  lock?: Lock;
  /** A play button on each card. */
  replay?: Replay;
}

function slotLabel(cards: Song[], slot: number): string {
  const t = msg().timeline;
  if (cards.length === 0) return t.placeHere;
  if (slot === 0) return t.before(cards[0].year);
  if (slot === cards.length) return t.after(cards[cards.length - 1].year);
  return t.between(cards[slot - 1].year, cards[slot].year);
}

export function Timeline({ cards, selectable = false, selectedSlot = null, onSelect, highlightId, wrongCard, compact, votes, lock, replay }: Props) {
  const t = useT();
  // Where the wrong card really belongs (first card with a later year).
  let wrongIndex = -1;
  if (wrongCard) {
    wrongIndex = cards.findIndex((c) => c.year > wrongCard.year);
    if (wrongIndex === -1) wrongIndex = cards.length;
  }

  // No gap between two cards of the same year.
  // Only watching: a gap nobody has picked would look like something to tap.
  const hasSlot = (i: number) => (selectable || !!votes?.get(i)) && isOpenSlot(cards, i);

  const slot = (i: number) => {
    const voters = votes?.get(i);
    if (!hasSlot(i)) return null;
    return (
      <li key={`slot-${i}`} className={`slot-cell ${lock && selectedSlot === i ? 'picked' : ''}`}>
        <button
          className={`slot ${selectedSlot === i ? 'selected' : ''} ${voters ? 'voted' : ''}`}
          aria-pressed={selectable ? selectedSlot === i : undefined}
          disabled={!selectable}
          onClick={() => onSelect?.(i)}
        >
          <span>
            <span className="slot-mark">{selectedSlot === i ? '♪' : '+'}</span> <span className="slot-label">{slotLabel(cards, i)}</span>
          </span>
          {voters && <VoteChips names={voters} label={t.timeline.votes(voters)} />}
        </button>
        {lock && selectedSlot === i && <LockButton {...lock} />}
      </li>
    );
  };

  // On wide screens the timeline is a row, and these set how big its cards can be (styles.css).
  const sizes = {
    '--cards': Math.max(1, cards.length + (wrongCard ? 1 : 0)),
    '--slots': Array.from({ length: cards.length + 1 }, (_, i) => i).filter(hasSlot).length,
  } as CSSProperties;

  return (
    <ol className={`timeline ${compact ? 'compact' : ''} ${lock ? 'lockable' : ''}`} style={sizes}>
      {cards.map((card, i) => (
        <Fragment key={card.id}>
          {slot(i)}
          {i === wrongIndex && wrongCard && <WrongCard song={wrongCard} />}
          <li className={`song-card ${card.id === highlightId ? 'new' : ''}`}>
            <span className="year">{card.year}</span>
            <span className="title">{card.title}</span>
            <span className="artist">
              {card.artist}
              {card.from && <span className="from"> · {card.from}</span>}
            </span>
            <SongArt song={card} className="card-art" />
            {replay?.songs.includes(card.id) && <ReplayButton song={card} replay={replay} />}
          </li>
        </Fragment>
      ))}
      {slot(cards.length)}
      {wrongIndex === cards.length && wrongCard && <WrongCard song={wrongCard} />}
    </ol>
  );
}

/** Taps this soon after the button shows up (or changes) were meant for what was there before. */
const DOUBLE_TAP_MS = 350;

/** Beside the picked spot, or below it where the timeline is a row (styles.css). */
function LockButton({ label, onPress, disabled, locked }: Lock) {
  const ref = useRef<HTMLButtonElement>(null);
  const since = useRef(0);
  useEffect(() => {
    since.current = performance.now();
  }, [locked]);
  // A spot near the bottom of the screen: bring the button into view.
  useEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
  }, []);
  // In a row it is centred under a spot that is often narrower than the button:
  // near the ends, move it in so it stays inside the timeline's panel.
  useLayoutEffect(() => {
    const button = ref.current;
    const list = button?.closest('.timeline');
    const box = list?.parentElement;
    if (!button || !list || !box) return;
    const fit = () => {
      button.style.setProperty('--shift', '0px');
      const b = button.getBoundingClientRect();
      const { left, right } = box.getBoundingClientRect();
      const edge = 10;
      const shift = b.left < left + edge ? left + edge - b.left : b.right > right - edge ? right - edge - b.right : 0;
      button.style.setProperty('--shift', `${shift}px`);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(fit);
    watch.observe(list);
    watch.observe(box);
    return () => watch.disconnect();
  }, [label]);
  return (
    <button
      ref={ref}
      className={`lock ${locked ? 'ghost' : 'primary'}`}
      disabled={disabled}
      onClick={() => performance.now() - since.current > DOUBLE_TAP_MS && onPress()}
    >
      {label}
    </button>
  );
}

export function ReplayButton({ song, replay }: { song: Song; replay: Replay }) {
  const t = useT().timeline;
  const mine = replay.id === song.id;
  const on = mine && (replay.playing || replay.loading);
  const label = on ? t.pauseSong(song.title) : t.playSong(song.title);
  return (
    <button className={`replay ${on ? 'on' : ''}`} aria-label={label} title={label} aria-busy={mine && replay.loading} onClick={() => replay.onToggle(song)}>
      <span aria-hidden>{mine && replay.loading ? '…' : on ? '❚❚' : '▶'}</span>
    </button>
  );
}

function WrongCard({ song }: { song: Song }) {
  const t = useT();
  return (
    <li className="song-card ghost-card" aria-label={t.timeline.wrongPlace}>
      <span className="year">{song.year}</span>
      <span className="title">{song.title}</span>
      <span className="artist">{t.timeline.belongedHere}</span>
    </li>
  );
}
