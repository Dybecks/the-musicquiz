import { useEffect, useState, type CSSProperties } from 'react';
import type { Player, Song } from '../../game/engine';
import { newYearStandings, type NewYearView } from '../../game/newYear';
import { useT } from '../../i18n';
import { SongArt } from '../SongArt';
import { MONTH_SKIES, NIGHT, type SkyLook } from './skies';

/** When each part of a month's list shows, in ms after the teams were presented: third, second, first, the scores. */
export const LIST_STEPS_MS = [900, 2700, 4900, 6700];

/** A month's teams, one at a time: when each comes up with its answer, when it is marked, and last when all are done. */
export function teamTimes(teams: number): number[] {
  const each = teams <= 4 ? 5600 : teams <= 7 ? 4600 : 3800;
  return [...Array.from({ length: teams }, (_, i) => [400 + i * each, 400 + i * each + each * 0.36]).flat(), 400 + teams * each];
}

/** The very end: each team from the last place up, the drum roll, the winner, everything. */
export function finalTimes(losers: number): number[] {
  const each = losers <= 5 ? 2900 : 2100;
  const drums = 2000 + losers * each;
  return [...Array.from({ length: losers }, (_, i) => 2000 + i * each), drums, drums + 2800, drums + 4800];
}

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

export const lightOf = (look: SkyLook) => ({ '--light': look.light, '--deep': look.sky[1] }) as CSSProperties;

/** The song: its cover, title and artist, and in the result how much it was streamed that month. */
export function SongFace({ song, streams }: { song: Song; streams?: number | null }) {
  const t = useT().newYear;
  return (
    <>
      <span className="ny-cover" aria-hidden>
        <span>♪</span>
        <SongArt song={song} className="ny-art" />
      </span>
      <span className="ny-song-text">
        <strong>{song.title}</strong>
        <span>{song.artist}</span>
        {streams !== undefined && <span className="ny-streams">{streams === null ? t.streamsUnknown : t.streams(streams)}</span>}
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

/** Makes a big name small enough for its longest word to stay whole. */
export const nameSize = (name: string) => ({ '--longest': Math.max(...name.split(/\s/).map((w) => w.length)) }) as CSSProperties;

/** The top three on their steps. A step rises with the first team on it; teams with the same points share one. */
export function Podium({ players, points, shown }: { players: readonly Player[]; points: Record<string, number>; shown: (id: string) => boolean }) {
  const t = useT().newYear;
  const rows = newYearStandings(players, points);
  const steps = [2, 1, 3].map((place) => ({ place, on: rows.filter((r) => r.place === place) })).filter((s) => s.on.length);
  return (
    <ol className="ny-podium">
      {steps.map(({ place, on }) => (
        <li key={place} className={`place-${place} ${on.some((r) => shown(r.player.id)) ? 'shown' : ''}`}>
          <span className="ny-podium-names">
            {on
              .filter((r) => shown(r.player.id))
              .map((r) => (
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
