import { useState } from 'react';
import type { Miss, Player } from '../game/engine';
import { useT } from '../i18n';
import { SongArt } from './SongArt';

/**
 * A button under the lock-in button that opens the songs placed wrong so far,
 * newest first, with their real year and the teams that missed them.
 */
export function MissedSongs({ misses, players }: { misses: readonly Miss[] | undefined; players: readonly Player[] }) {
  const t = useT().game;
  const [open, setOpen] = useState(false);
  if (!misses?.length) return null;
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '';
  return (
    <section className="missed-songs">
      <button className="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? t.hideMissed : t.showMissed(misses.length)}
      </button>
      {open && (
        <ol className="timeline missed-list">
          {[...misses].reverse().map((miss, i) => (
            <li key={`${miss.song.id}-${i}`} className="song-card">
              <span className="year">{miss.song.year}</span>
              <span className="title">{miss.song.title}</span>
              <span className="artist">
                {miss.song.artist}
                <span className="from"> · {t.missedBy(miss.playerIds.map(nameOf).filter(Boolean).join(', '))}</span>
              </span>
              <SongArt song={miss.song} className="card-art" />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
