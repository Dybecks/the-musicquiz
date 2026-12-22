/** A big button with an icon, for one choice on a setup screen. */
export function Choice(props: {
  icon: string;
  title: string;
  detail: string;
  tag?: string;
  tagKind?: 'ok' | 'warn';
  selected?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      role={props.selected === undefined ? undefined : 'radio'}
      aria-checked={props.selected}
      className={`choice ${props.selected ? 'selected' : ''}`}
      disabled={props.disabled}
      onClick={props.onSelect}
    >
      <span className="choice-icon" aria-hidden="true">
        {props.icon}
      </span>
      <strong>{props.title}</strong>
      <span>{props.detail}</span>
      {props.tag && <small className={`tag ${props.tagKind ?? 'ok'}`}>{props.tag}</small>}
    </button>
  );
}
