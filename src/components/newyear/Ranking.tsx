import { answerPlaces, answersAll, withPlace, type NewYearView } from '../../game/newYear';
import { useT } from '../../i18n';

interface Props {
  view: Pick<NewYearView, 'songs' | 'step' | 'month'>;
  code: number | null;
  locked: boolean;
  onChange: (code: number) => void;
  onLock: (locked: boolean) => void;
}

/**
 * A team's list for the month: three places from the top. A tap on a place puts the song that
 * plays there, and the arrows swap two songs that are already on the list.
 */
export function Ranking({ view, code, locked, onChange, onLock }: Props) {
  const t = useT().newYear;
  const { songs, step } = view;
  const places = answerPlaces(code);
  const last = step === 2;
  const done = answersAll(code, step);
  const month = t.months[view.month - 1];
  const onPlace = (place: number) => places.indexOf(place);
  /** A song that has played, and so has a place to give up. */
  const canMove = (i: number, to: number) => i >= 0 && to >= 1 && to <= 3 && (onPlace(to) >= 0 || !last);
  return (
    <div className={`ny-ranking ${locked ? 'locked' : ''}`}>
      <ol>
        {[1, 2, 3].map((place) => {
          const i = onPlace(place);
          const song = i >= 0 ? songs[i] : undefined;
          const current = i === step;
          return (
            <li key={place} className={`${song ? 'filled' : 'free'} ${current ? 'current' : ''}`}>
              <button className="ny-place" disabled={locked || current} aria-pressed={current} onClick={() => onChange(withPlace(code, step, place))}>
                <span className="ny-number" aria-hidden>
                  {place}
                </span>
                <span className="ny-place-text">
                  <span className="ny-place-name">{t.place[place - 1]}</span>
                  {song ? <strong>{song.title}</strong> : <span className="ny-place-empty">{places[step] ? t.emptyLater : t.emptyPlace}</span>}
                </span>
              </button>
              {song && !locked && (
                <span className="ny-arrows">
                  <button disabled={!canMove(i, place - 1)} aria-label={t.moveUp(song.title)} onClick={() => onChange(withPlace(code, i, place - 1))}>
                    <span aria-hidden>▲</span>
                  </button>
                  <button disabled={!canMove(i, place + 1)} aria-label={t.moveDown(song.title)} onClick={() => onChange(withPlace(code, i, place + 1))}>
                    <span aria-hidden>▼</span>
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <button className={`ny-lock ${locked ? 'is-locked' : ''}`} disabled={!done && !locked} onClick={() => onLock(!locked)}>
        {locked ? t.locked : !done ? t.pickFirst : last ? t.lockMonth(month) : t.lock}
      </button>
    </div>
  );
}
