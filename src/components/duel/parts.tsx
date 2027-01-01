import { useEffect, useState, type CSSProperties } from 'react';
import type { Player, Song } from '../../game/engine';
import { biggerSide, type DuelView, type Side } from '../../game/duel';
import { locale, useT } from '../../i18n';
import { SongArt } from '../SongArt';
import './duel.css';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Runs from 0 to 1 in `ms`, slower towards the end, each time `key` changes. 0 without a key. */
export function useCountUp(key: string | null, ms: number): number {
  const [at, setAt] = useState<{ key: string | null; done: number }>({ key: null, done: 0 });
  useEffect(() => {
    if (key === null) return;
    // The time is the same for those who want less motion: the phones wait for it.
    if (calm()) {
      const timer = setTimeout(() => setAt({ key, done: 1 }), ms);
      return () => clearTimeout(timer);
    }
    const start = performance.now();
    let frame = 0;
    // A hidden tab draws no frames, and the game must go on.
    const end = setTimeout(() => setAt({ key, done: 1 }), ms);
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / ms);
      setAt({ key, done: t === 1 ? 1 : 1 - (1 - t) ** 3 });
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      clearTimeout(end);
      cancelAnimationFrame(frame);
    };
  }, [key, ms]);
  return key !== null && at.key === key ? at.done : 0;
}

export const wholeNumber = (n: number) => Math.round(n).toLocaleString(locale());

/** The players with the points they had before the numbers came up: the new ones would tell who was right. */
export const beforePoints = <P extends Player>(players: readonly P[], results: DuelView['results']): P[] =>
  players.map((p) => (results?.find((r) => r.playerId === p.id)?.right ? { ...p, stars: (p.stars ?? 0) - 1 } : p));

/** A song's picture, title and artist. */
export function DuelSong({ song }: { song: Song }) {
  return (
    <>
      <span className="du-cover" aria-hidden>
        <span>♪</span>
        <SongArt song={song} className="du-art" />
      </span>
      <span className="du-song">
        <strong>{song.title}</strong>
        <span>{song.artist}</span>
      </span>
    </>
  );
}

/** How often the song has been played, with a bar beside the other's. `done` is how far the count has come (0 to 1). */
export function DuelCount({ view, side, done }: { view: DuelView; side: Side; done: number }) {
  const t = useT().duel;
  if (!view.counts) return null;
  const most = view.counts[biggerSide(view.counts)];
  // Both count together, so the smaller one stops first.
  const shown = done === 1 ? view.counts[side] : Math.min(view.counts[side], most * done);
  return (
    <span className="du-count" style={{ '--share': `${(shown / most) * 100}%` } as CSSProperties}>
      <strong>{wholeNumber(shown)}</strong>
      <span>{t.plays[view.measure]}</span>
    </span>
  );
}
