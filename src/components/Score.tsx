import { scoreOf, type Player } from '../game/engine';

/** How far a team has come, after its name: "(3/10)". */
export function Score({ player, target }: { player: Player; target: number }) {
  return (
    <span className="muted">
      ({scoreOf(player)}/{target})
    </span>
  );
}
