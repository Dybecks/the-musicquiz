import { describe, expect, it } from 'vitest';
import { applyMessage, allDueled, duelTeams, finishDuel, gameView, roomView, viewFor, HOST_ID, type Member, type Room } from '../multiplayer/protocol';
import { createDuelGame, duelHere, makePairs, nextDuel, revealDuel, type CountedSong } from './duel';
import { addPlayer, addSongs, canPlace, leadersAtTarget, scoreOf, type GameState } from './engine';

/** A small generator with a seed, so a failure can be run again. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

const songs = (n: number, plays = (i: number) => 1_000_000 * 1.4 ** (i % 12)): CountedSong[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: `Artist ${i}`, year: 1960 + (i % 60), plays: Math.round(plays(i)) }));

const game = (n = 60, target = 3): GameState =>
  createDuelGame({ players: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }], songs: songs(n), measure: 'spotify', asOf: '2026-12-31', targetCards: target, rng: seeded(1) })!;

const right = (g: GameState) => (g.duel!.counts[1] > g.duel!.counts[0] ? 1 : 0);

const member = (id: string, teamId: string | null, more: Partial<Member> = {}): Member => ({ id, name: id, teamId, connected: true, vote: null, locked: false, ...more });
const room = (...members: Member[]): Room => ({ code: 'ABCD', members: [member(HOST_ID, null, { watching: true }), ...members] });

describe('pairs', () => {
  it('uses every song once before any comes back, with a fair gap', () => {
    const pairs = makePairs(songs(60), seeded(2));
    expect(new Set(pairs.slice(0, 25).flat().map((s) => s.id)).size).toBe(50);
    for (const [a, b] of pairs) {
      const gap = Math.max(a.plays, b.plays) / Math.min(a.plays, b.plays);
      expect(gap).toBeGreaterThanOrEqual(1.15);
    }
  });

  it('never lets the same two meet twice', () => {
    const met = makePairs(songs(12), seeded(3)).map((p) => p.map((s) => s.id).sort().join());
    expect(met.length).toBeGreaterThan(12);
    expect(new Set(met).size).toBe(met.length);
  });

  it('puts the bigger song on either side', () => {
    const left = makePairs(songs(200), seeded(4)).filter(([a, b]) => a.plays > b.plays).length;
    expect(left).toBeGreaterThan(30);
    expect(left).toBeLessThan(70);
  });

  it('leaves out songs too close to call, and gives no game without pairs', () => {
    expect(makePairs(songs(30, (i) => 1_000_000 + i), seeded(5))).toEqual([]);
    expect(createDuelGame({ players: [{ id: 'p1', name: 'A' }], songs: songs(3), measure: 'youtube', asOf: '', targetCards: 5 })).toBeNull();
  });
});

describe('a game', () => {
  it('gives a point to every team that was right, and ends at the target', () => {
    let g = game();
    for (let i = 1; i <= 3; i++) {
      const side = right(g);
      g = revealDuel(g, g.round, { p1: side, p2: i === 1 ? side : null });
      expect(g.phase).toBe('revealed');
      expect(g.players.map(scoreOf)).toEqual([i, 1]);
      g = nextDuel(g);
    }
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p1']);
  });

  it('goes on at a tie until someone leads alone, and does nothing twice', () => {
    let g = game(60, 1);
    const once = revealDuel(g, 1, { p1: right(g), p2: right(g) });
    expect(revealDuel(once, 1, { p1: right(g), p2: right(g) })).toBe(once);
    expect(once.winnerIds).toEqual([]);
    expect(leadersAtTarget(once).map((p) => p.id)).toEqual(['p1', 'p2']);
    // Nobody, then both again: still a tie.
    g = nextDuel(once);
    g = nextDuel(revealDuel(g, 2, {}));
    g = nextDuel(revealDuel(g, 3, { p1: right(g), p2: right(g) }));
    expect(g.phase).toBe('guessing');
    g = nextDuel(revealDuel(g, 4, { p2: right(g) }));
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p2']);
    expect(nextDuel(g)).toBe(g);
  });

  it('shares a tie only when the songs are used up', () => {
    let g = { ...game(60, 1), deck: [] as GameState['deck'] };
    g = nextDuel(revealDuel(g, 1, { p1: right(g), p2: right(g) }));
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p1', 'p2']);
  });

  it('ends with the most points when the songs are used up', () => {
    let g = { ...game(), deck: [] as GameState['deck'] };
    g = nextDuel(revealDuel(g, 1, { p1: null, p2: right(g) }));
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p2']);
  });

  it('deals new songs each round and forgets the answers', () => {
    const g = duelHere(game(), 'p1', 1);
    const next = nextDuel(revealDuel(g, 1, { p1: 1 }));
    expect(next.duel!.pair).not.toEqual(g.duel!.pair);
    expect(next.duel!.here).toEqual({});
    expect(next.duel!.results).toBeNull();
    expect(next.current!.id).toBe(next.duel!.pair[0].id);
  });

  it('lets the host answer with their team, unless their screen is only for watching', () => {
    const g = game();
    const withHost = (watching: boolean): Room => ({ code: 'ABCD', members: [member(HOST_ID, 'p1', watching ? { watching } : {}), member('a', 'p1', { vote: 0, locked: true })] });
    const here = duelHere(g, 'p2', 0);
    expect(allDueled(withHost(true), here)).toBe(true);
    let r = withHost(false);
    expect(allDueled(r, here)).toBe(false);
    r = applyMessage(r, here, HOST_ID, { type: 'vote', slot: 1 });
    r = applyMessage(r, here, HOST_ID, { type: 'lock', locked: true });
    expect(duelTeams(r.members, g.players, ['p2'])[0]).toMatchObject({ split: true, here: false });
    r = applyMessage(r, here, HOST_ID, { type: 'lock', locked: false });
    r = applyMessage(r, here, HOST_ID, { type: 'vote', slot: 0 });
    r = applyMessage(r, here, HOST_ID, { type: 'lock', locked: true });
    expect(allDueled(r, here)).toBe(true);
    expect(finishDuel(r, here).duel!.results!.find((x) => x.playerId === 'p1')!.pick).toBe(0);
  });

  it('keeps the pairs for the end, and says nothing of them to the phones before', () => {
    let g = game(60, 2);
    const first = g.duel!.pair;
    g = nextDuel(revealDuel(g, 1, { p1: right(g) }));
    expect(gameView(g)!.duel!.played).toBeUndefined();
    g = nextDuel(revealDuel(g, 2, { p1: right(g) }));
    expect(g.phase).toBe('finished');
    expect(gameView(g)!.duel!.played!.map((p) => p.pair)[0]).toEqual(first);
    expect(g.duel!.played).toHaveLength(2);
  });

  it('takes no timeline spots and no songs from phones, but new players', () => {
    const g = { ...game(), solo: true };
    expect(canPlace(g, 'p1')).toBe(false);
    expect(addSongs(g, songs(100), undefined)).toBe(g);
    expect(addPlayer(g, 'p9', 'Late').players[2]).toMatchObject({ id: 'p9', timeline: [] });
  });
});

describe('with phones', () => {
  it('never sends the numbers or other teams\' votes before the reveal', () => {
    const g = duelHere(game(), 'p2', 1);
    const sent = JSON.stringify(gameView(g));
    expect(sent).not.toContain('plays');
    for (const n of g.duel!.counts) expect(sent).not.toContain(String(n));
    expect(gameView(g)!.duel).toMatchObject({ counts: null, here: ['p2'], results: null });
    const r = room(member('a', 'p1', { vote: 1 }), member('b', 'p2', { vote: 0 }));
    const view = viewFor(roomView(r, g), 'a');
    expect(view.members.map((m) => m.vote)).toEqual([null, 1, null]);
    expect(gameView(revealDuel(g, 1, {}))!.duel!.counts).toEqual(g.duel!.counts);
  });

  it('takes a vote for one of the two, and a lock after it', () => {
    const g = game();
    let r = room(member('a', 'p1'));
    expect(applyMessage(r, g, 'a', { type: 'vote', slot: 2 })).toBe(r);
    r = applyMessage(r, g, 'a', { type: 'lock', locked: true });
    expect(r.members[1].locked).toBe(false);
    r = applyMessage(r, g, 'a', { type: 'vote', slot: 1 });
    r = applyMessage(r, g, 'a', { type: 'lock', locked: true });
    expect(r.members[1]).toMatchObject({ vote: 1, locked: true });
    // After the reveal nothing changes.
    expect(applyMessage(r, revealDuel(g, 1, {}), 'a', { type: 'vote', slot: 0 })).toBe(r);
  });

  it('waits for every team that is here, and for a split team to agree', () => {
    const g = game();
    const side = right(g);
    const lock = { vote: side, locked: true };
    expect(allDueled(room(member('a', 'p1', lock)), g)).toBe(false);
    expect(allDueled(room(member('a', 'p1', lock)), duelHere(g, 'p2', 0))).toBe(true);
    expect(allDueled(room(member('a', 'p1', lock), member('b', 'p2', { connected: false })), g)).toBe(true);
    const split = room(member('a', 'p1', lock), member('b', 'p1', { vote: side ? 0 : 1, locked: true }), member('c', 'p2', lock));
    expect(duelTeams(split.members, g.players, [])[0]).toMatchObject({ split: true, ready: false });
    expect(allDueled(split, g)).toBe(false);
    // The host goes on without them: no answer for the team that couldn't agree.
    expect(finishDuel(split, g).duel!.results).toEqual([
      { playerId: 'p1', pick: null, right: false },
      { playerId: 'p2', pick: side, right: true },
    ]);
  });
});
