/** Who voted for this, on a spot or an answer. `label` says it for screen readers. */
export function VoteChips({ names, label }: { names: readonly string[]; label: string }) {
  return (
    <span className="votes" aria-label={label}>
      {names.map((name, i) => (
        <span key={i} className="vote-chip">
          {name}
        </span>
      ))}
    </span>
  );
}
