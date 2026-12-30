/** A row of chips where exactly one is chosen. */
export function ChoiceChips<T extends string | number | boolean>(props: {
  /** What is chosen, for screen readers. */
  label: string;
  options: readonly T[];
  value: T;
  onSelect: (value: T) => void;
  nameOf: (option: T) => string;
}) {
  return (
    <div className="chips" role="radiogroup" aria-label={props.label}>
      {props.options.map((option) => {
        const chosen = option === props.value;
        return (
          <button key={String(option)} role="radio" aria-checked={chosen} className={`chip ${chosen ? 'selected' : ''}`} onClick={() => props.onSelect(option)}>
            {props.nameOf(option)}
          </button>
        );
      })}
    </div>
  );
}
