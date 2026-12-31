import { useEffect, useState, type CSSProperties } from 'react';
import type { Player, Song } from '../../game/engine';
import { newYearStandings, type NewYearView } from '../../game/newYear';
import { useT } from '../../i18n';
import { SongArt } from '../SongArt';
import { MONTH_SKIES, NIGHT, type SkyLook } from './skies';

/** When each part of a month's list shows, in ms after everyone locked in: third, second, first, the teams' answers, the points. */
export const LIST_STEPS_MS = [900, 2700, 4900, 6700, 8300];
/** The winner: third, second, first, everyone. */
export const WINNER_STEPS_MS = [2600, 4400, 7000, 8800];

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** How many of the moments in `times` have passed since `key` came up. Null: none. */
export function useMoments(key: string | null, times: readonly number[]): number {
  const [passed, setPassed] = useState<{ key: string | null; n: number }>({ key: null, n: 0 });
  useEffect(() => {
    if (key === null) return;
    const timers = times.map((ms, i) => setTimeout(() => setPassed({ key, n: i + 1 }), calm() ? ms / 3 : ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key !== null && passed.key === key ? passed.n : 0;
}

export const lookOf = (view: Pick<NewYearView, 'welcome' | 'month'>, finished: boolean): SkyLook => (view.welcome || finished ? NIGHT : MONTH_SKIES[view.month - 1]);

export const lightOf = (look: SkyLook) => ({ '--light': look.light }) as CSSProperties;

/** The song: its cover, title and artist. */
export function SongFace({ song }: { song: Song }) {
  return (
    <>
      <span className="ny-cover" aria-hidden>
        <span>♪</span>
        <SongArt song={song} className="ny-art" />
      </span>
      <span className="ny-song-text">
        <strong>{song.title}</strong>
        <span>{song.artist}</span>
      </span>
    </>
  );
}

/** The twelve months in a row, lit one by one as the year goes. */
export function YearTrack({ month, revealed }: { month: number; revealed: boolean }) {
  const t = useT().newYear;
  return (
    <ol className="ny-year" aria-label={t.yearLabel}>
      {t.monthsShort.map((name, i) => (
        <li key={name} className={i + 1 < month || (i + 1 === month && revealed) ? 'done' : i + 1 === month ? 'now' : ''} aria-current={i + 1 === month ? 'step' : undefined}>
          {name}
        </li>
      ))}
    </ol>
  );
}

/** The top three on their steps. Those not presented yet stand empty; teams with the same points share a step. */
/** Makes a big name small enough for its longest word to stay whole. */
export const nameSize = (name: string) => ({ '--longest': Math.max(...name.split(/\s/).map((w) => w.length)) }) as CSSProperties;

export function Podium({ players, points, shown }: { players: readonly Player[]; points: Record<string, number>; shown: number }) {
  const t = useT().newYear;
  const rows = newYearStandings(players, points);
  const steps = [2, 1, 3].map((place) => ({ place, on: rows.filter((r) => r.place === place) })).filter((s) => s.on.length);
  return (
    <ol className="ny-podium">
      {steps.map(({ place, on }) => (
        <li key={place} className={`place-${place} ${shown >= 4 - place ? 'shown' : ''}`}>
          <span className="ny-podium-names">
            {on.map((r) => (
              <strong key={r.player.id}>{r.player.name}</strong>
            ))}
          </span>
          <span className="ny-podium-step">
            <span className="ny-podium-number">{place}</span>
            <span>{t.points(on[0].points)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Whether the month's number 1, 2 and 3 were in the right place in an answer. */
export const marks = (answer: readonly number[] | undefined, places: readonly number[]): boolean[] => [1, 2, 3].map((place) => answer?.[places.indexOf(place)] === place);
