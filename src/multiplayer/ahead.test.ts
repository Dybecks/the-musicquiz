import { describe, expect, it } from 'vitest';
import { agrees, answerAhead, voteTurn, withAhead } from './ahead';
import type { GameView, Member, RoomView } from './protocol';

const mine: Member = { id: 'm1', name: 'Pelle', teamId: 'p1', connected: true, vote: null, locked: false };

describe('a tap shown before the host has answered', () => {
  it('is shown until the host says the same', () => {
    const ahead = answerAhead(null, { type: 'vote', slot: 2 }, 't1')!;
    const view = { members: [mine, { ...mine, id: 'm2' }] } as RoomView;
    expect(withAhead(view, 'm1', ahead).members.map((m) => m.vote)).toEqual([2, null]);
    expect(agrees(mine, ahead)).toBe(false);
    expect(agrees({ ...mine, vote: 2 }, ahead)).toBe(true);
  });

  it('counts the last of several quick taps', () => {
    let ahead = answerAhead(null, { type: 'vote', slot: 2 }, 't1');
    ahead = answerAhead(ahead, { type: 'lock', locked: true }, 't1');
    expect(ahead!.set).toEqual({ vote: 2, locked: true });
    // The host has the vote but not the lock yet.
    expect(agrees({ ...mine, vote: 2 }, ahead!)).toBe(false);
    // A changed vote has to be locked in again.
    ahead = answerAhead(ahead, { type: 'vote', slot: 0 }, 't1');
    expect(ahead!.set).toEqual({ vote: 0, locked: false });
  });

  it('starts over with a new turn, and takes back a wish for the next song', () => {
    const ahead = answerAhead({ turn: 't1', set: { vote: 2 } }, { type: 'next', turn: '1:0', want: false }, 't2')!;
    expect(ahead.set).toEqual({ next: undefined });
    expect(agrees(mine, ahead)).toBe(true);
    expect(agrees({ ...mine, next: '1:0' }, ahead)).toBe(false);
  });

  it('is dropped when the timeline gets a card (power-up "grab"): the spots are other spots then', () => {
    const game = (cards: number) => ({ round: 1, currentPlayerIndex: 0, phase: 'guessing', players: [{ timeline: Array(cards).fill({}) }] }) as unknown as GameView;
    expect(voteTurn(game(3))).toBe(voteTurn(game(3)));
    expect(voteTurn(game(4))).not.toBe(voteTurn(game(3)));
  });

  it('leaves everything else to the host', () => {
    expect(answerAhead(null, { type: 'buzz' }, 't1')).toBeNull();
  });
});
