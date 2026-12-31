import { EXTRAS_FOR, EXTRA_GROUPS, MODE_GROUPS, type Extra, type GameMode } from '../game/engine';
import { useT } from '../i18n';

const ICON: Record<GameMode | Extra, string> = {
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

/**
 * The game modes by kind, each with a few words, and under them the extras to add to a mode that
 * can have them, as many as wanted. The full rules of what is chosen show under its group.
 */
export function ModePicker({ mode, onSelect, extras, onToggle, yearQuiz }: { mode: GameMode; onSelect: (mode: GameMode) => void; extras: Extra[]; onToggle: (extra: Extra) => void; yearQuiz?: { chosen: boolean; onSelect: () => void } }) {
  const { modes: t, newYear } = useT();
  const inYearQuiz = !!yearQuiz?.chosen;
  const allowed = inYearQuiz ? [] : EXTRAS_FOR[mode];
  return (
    <div className="mode-picker">
      <div className="mode-picker" role="radiogroup" aria-label={t.title}>
        {MODE_GROUPS.map(({ id, modes }) => (
          <div key={id} className="mode-group" role="group" aria-label={t.groups[id]}>
            <h3>{t.groups[id]}</h3>
            <div className="mode-tiles">
              {modes.map((m) => (
                <Tile key={m} id={m} role="radio" chosen={m === mode && !inYearQuiz} onPress={() => onSelect(m)} />
              ))}
            </div>
            {modes.includes(mode) && !inYearQuiz && (
              <p id={`rules-${mode}`} className="mode-rules" aria-live="polite">
                {t[`${mode}Detail`]}
              </p>
            )}
          </div>
        ))}
        {/* The New Year quiz, when it isn't New Year: no GameMode, but picked like one. */}
        {yearQuiz && (
          <div className="mode-group" role="group" aria-label={t.groups.hits}>
            <h3>{t.groups.hits}</h3>
            <div className="mode-tiles">
              <button role="radio" aria-checked={inYearQuiz} aria-describedby={inYearQuiz ? 'rules-year-quiz' : undefined} className={`mode mode-tile ${inYearQuiz ? 'selected' : ''}`} onClick={yearQuiz.onSelect}>
                <strong>
                  <span aria-hidden="true">🏆</span> {newYear.setupTitle}
                </strong>
                <span>{newYear.modeShort}</span>
              </button>
            </div>
            {inYearQuiz && (
              <p id="rules-year-quiz" className="mode-rules" aria-live="polite">
                {newYear.modeDetail}
              </p>
            )}
          </div>
        )}
      </div>
      {allowed.length > 0 && (
        <div className="mode-picker mode-extras" role="group" aria-label={t.extrasTitle}>
          <div>
            <h3>{t.extrasTitle}</h3>
            <p className="hint">{t.extrasHint(t[mode])}</p>
          </div>
          {EXTRA_GROUPS.map(({ id, extras: group }) => {
            const chosen = group.filter((e) => extras.includes(e));
            return (
              <div key={id} className="mode-group" role="group" aria-label={t.groups[id]}>
                <h3>{t.groups[id]}</h3>
                <div className="mode-tiles">
                  {group.map((e) => (
                    <Tile key={e} id={e} role="checkbox" chosen={extras.includes(e)} onPress={() => onToggle(e)} unavailable={allowed.includes(e) ? undefined : t.notWith(t[mode])} />
                  ))}
                </div>
                {chosen.map((e) => (
                  <p key={e} id={`rules-${e}`} className="mode-rules">
                    <strong>{t[e]}:</strong> {t[`${e}Detail`]}
                    {e === 'sudden' && mode === 'shared' && <> {t.sharedSuddenDetail}</>}
                  </p>
                ))}
                {chosen.includes('bonus') && chosen.includes('decades') && <p className="hint mode-both">{t.bothQuestions}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Tile({ id, role, chosen, onPress, unavailable }: { id: GameMode | Extra; role: 'radio' | 'checkbox'; chosen: boolean; onPress: () => void; unavailable?: string }) {
  const t = useT().modes;
  return (
    <button
      role={role}
      aria-checked={chosen}
      aria-describedby={chosen ? `rules-${id}` : undefined}
      className={`mode mode-tile ${chosen ? 'selected' : ''}`}
      disabled={!!unavailable}
      onClick={onPress}
    >
      <strong>
        <span aria-hidden="true">{ICON[id]}</span> {t[id]}
      </strong>
      {role === 'checkbox' && <i className="tick" aria-hidden="true">{chosen && '✓'}</i>}
      <span>{unavailable ?? t.short[id]}</span>
    </button>
  );
}
