import type { Player, Verdict } from '../game/engine';
import { useT } from '../i18n';

/** Mode 'buzz': the answers judged so far, newest first, for the host to change a verdict that came out wrong. */
export function VerdictList({ verdicts, players, onChange }: { verdicts: readonly Verdict[]; players: readonly Player[]; onChange: (index: number, right: boolean) => void }) {
  const tm = useT().modes;
  return (
    <ol className="verdict-list">
      {verdicts
        .map((verdict, index) => ({ verdict, index }))
        .reverse()
        .map(({ verdict: { song, playerId, right }, index }) => {
          const team = players.find((p) => p.id === playerId)?.name ?? '';
          return (
            <li key={index}>
              <span className="verdict-what">
                <strong>{team}</strong>
                <span className="muted">
                  {song.title} · {song.artist}
                </span>
              </span>
              <span className="setting-chips" role="group" aria-label={`${team}, ${song.title}`}>
                {[true, false].map((to) => (
                  <button key={String(to)} className={`chip ${right === to ? 'selected' : ''}`} aria-pressed={right === to} onClick={() => onChange(index, to)}>
                    {to ? tm.buzzRight : tm.buzzWrong}
                  </button>
                ))}
              </span>
            </li>
          );
        })}
    </ol>
  );
}
