import type { Player } from '../../game/engine';
import type { MonthResult, NewYearView } from '../../game/newYear';
import { useT } from '../../i18n';
import { marks, nameSize, SongFace } from './parts';

interface Props {
  result: MonthResult;
  view: NewYearView;
  name: string;
  /** Right and wrong are shown, and the points. */
  marked: boolean;
  players: readonly Player[];
  /** Every team's points so far: this month's are added as each team is marked. */
  totals: Record<string, number>;
}

/** One team after a month, on the big screen: its three songs on a podium as it placed them, then right or wrong. */
export function TeamResult({ result, view, name, marked, players, totals }: Props) {
  const t = useT().newYear;
  const right = marks(result.answer, view.places!);
  const count = right.filter(Boolean).length;
  const exact = marked && count === 3;
  return (
    <section className={`ny-list ny-team ${marked ? 'marked' : ''} ${exact ? 'exact' : ''}`}>
      <h1 key={result.playerId} className="ny-name" style={nameSize(name)}>
        {name}
      </h1>
      <p className="ny-verdict" role="status">
        {!marked ? (
          t.theirList(t.months[view.month - 1])
        ) : (
          <>
            {count === 3 ? t.allRight : count ? t.someRight(count) : t.noneRight} <strong>{t.plus(result.points)}</strong>
          </>
        )}
      </p>
      <ol key={`list:${result.playerId}`} className="ny-top">
        {[1, 2, 3].map((place) => {
          const song = view.songs[result.answer.indexOf(place)];
          return (
            <li key={place} className={`place-${place} shown ${marked ? (right[place - 1] ? 'right' : 'wrong') : ''}`}>
              <span className="ny-number">{place}</span>
              <span className="ny-cover-box">
                {song ? <SongFace song={song} /> : <span className="ny-cover ny-no-song">–</span>}
                {marked && (
                  <span className="ny-mark" role="img" aria-label={right[place - 1] ? t.isRight : t.isWrong}>
                    {right[place - 1] ? '✓' : '✕'}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <ul className="ny-totals" aria-label={t.totals}>
        {players.map((p) => (
          <li key={p.id} className={p.id === result.playerId ? 'now' : ''}>
            {p.name} <strong key={totals[p.id]}>{totals[p.id] ?? 0}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
