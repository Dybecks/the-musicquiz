import type { DuelView, Side } from '../../game/duel';
import { biggerSide } from '../../game/duel';
import { useT } from '../../i18n';
import { ReplayButton, type Replay } from '../Timeline';
import { wholeNumber } from './parts';

/** Under the final standings: every pair that met, with the numbers, and a play button on each song. */
export function DuelList({ duel, replay }: { duel: Pick<DuelView, 'played' | 'measure'>; replay?: Replay }) {
  const t = useT().duel;
  if (!duel.played?.length) return null;
  return (
    <section className="panel du-list">
      <h2>{t.played}</h2>
      <ol>
        {duel.played.map(({ pair, counts }, n) => (
          <li key={n}>
            {pair.map((song, i) => (
              <div key={song.id} className={`du-row ${biggerSide(counts) === i ? 'won' : ''} ${replay?.id === song.id && replay.playing ? 'on' : ''}`}>
                {replay?.songs.includes(song.id) && <ReplayButton song={song} replay={replay} />}
                <span className="du-row-text">
                  <strong>{song.title}</strong>
                  <span>{song.artist}</span>
                  <span className="du-row-count">{t.count[duel.measure](wholeNumber(counts[i as Side]))}</span>
                </span>
              </div>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}
