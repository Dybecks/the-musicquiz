import { turnOf, type ClientMessage, type GameView, type Member, type RoomView } from './protocol';

/**
 * What a phone just tapped, shown on that phone before the host has answered.
 * Through the relay the way there and back can take half a second, and a tap
 * that shows nothing gets tapped again. Only the phone's own vote, answer, lock
 * and wish for the next song or to skip this one, and its verdict: everything else is the host's to say.
 */
export interface Ahead {
  /** The turn it was tapped in (see voteTurn). */
  turn: string;
  set: Partial<Pick<Member, 'vote' | 'answer' | 'locked' | 'next' | 'skip' | 'verdict'>>;
}

/** Names what a vote is for: the host clears the votes when this changes (turnKey in useHostRoom.ts). */
export const voteTurn = (game: GameView) => `${turnOf(game)}:${game.phase}:${game.newYear?.step ?? ''}:${game.powers?.missedSlot ?? ''}:${game.players[game.currentPlayerIndex]?.timeline.length}`;

/** The taps so far with one more, as the host will take them (applyMessage in protocol.ts). */
export function answerAhead(ahead: Ahead | null, msg: ClientMessage, turn: string): Ahead | null {
  const set = ahead?.turn === turn ? ahead.set : {};
  switch (msg.type) {
    case 'vote':
      return { turn, set: { ...set, vote: msg.slot, locked: false } };
    case 'answer':
      return { turn, set: { ...set, answer: msg.choice, locked: false } };
    case 'lock':
      return { turn, set: { ...set, locked: msg.locked } };
    case 'next':
      return { turn, set: { ...set, next: msg.want === false ? undefined : msg.turn } };
    case 'skip':
      return { turn, set: { ...set, skip: msg.want ? msg.turn : undefined } };
    case 'judge':
      return { turn, set: { ...set, verdict: msg.right } };
    case 'team':
      return null;
    default:
      return ahead;
  }
}

/** The host says the same as the phone shows. */
export const agrees = (mine: Member, { set }: Ahead) =>
  (Object.keys(set) as (keyof Ahead['set'])[]).every((key) => (mine[key] ?? null) === (set[key] ?? null));

export const withAhead = (view: RoomView, memberId: string, { set }: Ahead): RoomView => ({
  ...view,
  members: view.members.map((m) => (m.id === memberId ? { ...m, ...set } : m)),
});
