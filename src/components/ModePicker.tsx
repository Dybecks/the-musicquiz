import { MODE_GROUPS, type GameMode } from '../game/engine';
import { useT } from '../i18n';

const MODE_ICON: Record<GameMode, string> = {
  classic: '🎵',
  shared: '🎶',
  bonus: '⭐',
  decades: '📅',
  betting: '🎲',
  steal: '🕵️',
  powerups: '🪙',
  sudden: '💀',
  speed: '⚡',
  intro: '🎧',
  buzz: '🔔',
};

/** The game modes by kind, each with a few words; the chosen one's full rules show under its group. */
export function ModePicker({ mode, onSelect }: { mode: GameMode; onSelect: (mode: GameMode) => void }) {
  const t = useT().modes;
  return (
    <div className="mode-picker" role="radiogroup" aria-label={t.title}>
      {MODE_GROUPS.map(({ id, modes }) => (
        <div key={id} className="mode-group" role="group" aria-label={t.groups[id]}>
          <h3>{t.groups[id]}</h3>
          <div className="mode-tiles">
            {modes.map((m) => (
              <button
                key={m}
                role="radio"
                aria-checked={m === mode}
                aria-describedby={m === mode ? 'mode-rules' : undefined}
                className={`mode mode-tile ${m === mode ? 'selected' : ''}`}
                onClick={() => onSelect(m)}
              >
                <strong>
                  <span aria-hidden="true">{MODE_ICON[m]}</span> {t[m]}
                </strong>
                <span>{t.short[m]}</span>
              </button>
            ))}
          </div>
          {modes.includes(mode) && (
            <p id="mode-rules" className="mode-rules" aria-live="polite">
              {t[`${mode}Detail`]}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
