import { describe, expect, it } from 'vitest';
import { allRanked, applyMessage, finishSong, roomView, unlockAnswers, viewFor, type Member, type Room } from '../multiplayer/protocol';
import { answerCode, answerHere, answerPlaces, answersAll, createNewYearGame, finalOrder, isAnswer, newYearView, nextMonth, pointsFor, presentationOrder, songDone, startYear, teamAnswer, withLastPlace, withPlace } from './newYear';
import { addPlayer, canAddPlayer, type GameState, type Song } from './engine';

const song = (id: string): Song => ({ id, title: id, artist: 'A', year: 2026 });
const chart = [1, 2].map((month) => ({ month, songs: [1, 2, 3].map((n) => song(`m${month}-${n}`)) }));
const players = [{ id: 'p1', name: 'Red' }, { id: 'p2', name: 'Blue' }];
const newGame = (solo = false) => startYear(createNewYearGame({ players, chart, solo }));

const member = (id: string, teamId: string | null, more: Partial<Member> = {}): Member => ({ id, name: id, teamId, connected: true, vote: null, locked: false, ...more });
const room = (...members: Member[]): Room => ({ code: 'ABCD', members: [member('host', null, { watching: true }), ...members] });

describe('answers in the New Year quiz', () => {
  it('fits an answer in one number and back', () => {
    expect(answerPlaces(answerCode([2, 3, 1]))).toEqual([2, 3, 1]);
    expect(answerPlaces(null)).toEqual([0, 0, 0]);
  });

  it('takes each place once, and only for songs that have played', () => {
    expect(isAnswer(answerCode([2, 0, 0]), 0)).toBe(true);
    expect(isAnswer(answerCode([2, 1, 0]), 0)).toBe(false);
    expect(isAnswer(answerCode([2, 2, 0]), 1)).toBe(false);
    for (const bad of [-1, 64, 1.5, NaN, '3', null]) expect(isAnswer(bad, 2)).toBe(false);
  });

  it('moves the song that was in the way', () => {
    expect(answerPlaces(withPlace(answerCode([1, 0, 0]), 1, 1))).toEqual([2, 1, 0]);
    expect(answerPlaces(withPlace(answerCode([1, 2, 3]), 0, 3))).toEqual([3, 2, 1]);
    expect(answerPlaces(withPlace(answerCode([1, 2, 0]), 2, 2))).toEqual([1, 3, 2]);
  });

  it('gives the last song the place that is left', () => {
    expect(answerPlaces(withLastPlace(answerCode([3, 1, 0])))).toEqual([3, 1, 2]);
    expect(withLastPlace(answerCode([3, 0, 0]))).toBe(answerCode([3, 0, 0]));
    expect(withLastPlace(null)).toBeNull();
  });

  it('knows when every song that has played has a place', () => {
    expect(answersAll(answerCode([3, 0, 0]), 0)).toBe(true);
    expect(answersAll(answerCode([3, 0, 0]), 1)).toBe(false);
    expect(answersAll(null, 0)).toBe(false);
  });

  it('makes one list of a team’s', () => {
    expect(teamAnswer([answerCode([1, 2, 3]), answerCode([1, 3, 2]), answerCode([1, 3, 2])])).toEqual([1, 3, 2]);
    // Equal: the first member decides, and the list is always whole.
    expect(teamAnswer([answerCode([1, 2, 3]), answerCode([3, 2, 1])])).toEqual([1, 2, 3]);
    expect(teamAnswer([null, answerCode([1, 2, 0])])).toEqual([0, 0, 0]);
  });
});

describe('points', () => {
  it('gives 2 for the number one, 1 for the others, 1 more for all three, and double in the last month', () => {
    const places = [3, 1, 2];
    expect(pointsFor([3, 1, 2], places)).toBe(5);
    expect(pointsFor([2, 1, 3], places)).toBe(2);
    expect(pointsFor([3, 2, 1], places)).toBe(1);
    expect(pointsFor([1, 2, 3], places)).toBe(0);
    expect(pointsFor([0, 0, 0], places)).toBe(0);
    expect(pointsFor([3, 1, 2], places, true)).toBe(10);
  });
});

/** Everyone answers the month right (or as told), song by song. */
function playMonth(start: GameState, answers: (places: number[]) => Record<string, number[]>): GameState {
  let g = start;
  const { at, months } = g.newYear!;
  for (const step of [0, 1, 2]) g = songDone(g, at, step, answers(months[at].places));
  return g;
}

describe('the year', () => {
  it('plays every month’s three songs, then crowns the most points', () => {
    let g = newGame();
    expect(g.current).toEqual(g.newYear!.months[0].songs[0]);
    g = playMonth(g, (p) => ({ p1: p }));
    expect(g.phase).toBe('revealed');
    expect(g.newYear!.points).toEqual({ p1: 5, p2: 0 });
    g = nextMonth(g);
    expect(g.phase).toBe('guessing');
    expect(g.newYear!.at).toBe(1);
    g = nextMonth(playMonth(g, (p) => ({ p2: p })));
    expect(g.phase).toBe('finished');
    expect(g.newYear!.points).toEqual({ p1: 5, p2: 10 });
    expect(g.winnerIds).toEqual(['p2']);
  });

  it('shares the win', () => {
    let g = newGame();
    for (const _ of chart) g = nextMonth(playMonth(g, (p) => ({ p1: p, p2: p })));
    expect(g.winnerIds).toEqual(['p1', 'p2']);
  });

  it('moves on from a song only once', () => {
    const g = songDone(newGame(), 0, 0, {});
    expect(g.newYear!.step).toBe(1);
    expect(songDone(g, 0, 0, {})).toBe(g);
  });

  it('keeps the places right however the songs are mixed', () => {
    for (let i = 0; i < 20; i++) for (const m of newGame().newYear!.months) m.songs.forEach((s, k) => expect(s.id.endsWith(`-${m.places[k]}`)).toBe(true));
  });

  it('lets someone in late when everyone plays for themselves', () => {
    const g = newGame(true);
    expect(canAddPlayer(g)).toBe(true);
    expect(addPlayer(g, 'x', 'Late').players.map((p) => p.id)).toEqual(['p1', 'p2', 'x']);
  });
});

describe('phones in the New Year quiz', () => {
  const vote = (r: Room, g: GameState, id: string, answer: number[], lock = true) => {
    const voted = applyMessage(r, g, id, { type: 'vote', slot: answerCode(answer) });
    return lock ? applyMessage(voted, g, id, { type: 'lock', locked: true }) : voted;
  };

  it('goes on when all have locked in, and keeps the answers for the next song', () => {
    const g = newGame();
    let r = room(member('a', 'p1'), member('b', 'p2'));
    r = vote(r, g, 'a', [1, 0, 0]);
    expect(allRanked(r, g)).toBe(false);
    r = vote(r, g, 'b', [2, 0, 0]);
    expect(allRanked(r, g)).toBe(true);
    const next = finishSong(r, g);
    expect(next.newYear!.step).toBe(1);
    r = unlockAnswers(r, 1);
    expect(r.members.slice(1).map((m) => [answerPlaces(m.vote)[0], m.locked])).toEqual([[1, false], [2, false]]);
    expect(allRanked(r, next)).toBe(false);
  });

  it('refuses a lock without a whole answer, and answers for songs to come', () => {
    const g = newGame();
    let r = room(member('a', 'p1'));
    r = applyMessage(r, g, 'a', { type: 'lock', locked: true });
    expect(r.members[1].locked).toBe(false);
    expect(vote(r, g, 'a', [1, 2, 0]).members[1].vote).toBeNull();
  });

  it('does not wait for a phone that is gone, but counts what it said', () => {
    const places = newGame();
    let g = places;
    for (const step of [0, 1]) g = songDone(g, 0, step, {});
    const right = answerCode(g.newYear!.months[0].places);
    const r = room(member('a', 'p1', { vote: right, locked: true }), member('b', 'p2', { vote: right, connected: false }));
    expect(allRanked(r, g)).toBe(true);
    expect(finishSong(r, g).newYear!.points).toEqual({ p1: 5, p2: 5 });
    // With nobody here, nothing happens.
    expect(allRanked(room(member('b', 'p2', { connected: false }), member('a', 'p1', { connected: false })), g)).toBe(false);
  });

  it('waits for a team that answers on the host’s screen', () => {
    let g = newGame();
    const r = vote(room(member('a', 'p1')), g, 'a', [1, 0, 0]);
    expect(allRanked(r, g)).toBe(false);
    g = answerHere(g, 'p2', { code: answerCode([3, 0, 0]), locked: true });
    expect(allRanked(r, g)).toBe(true);
    const next = finishSong(r, g);
    expect(next.newYear!.here.p2).toEqual({ code: answerCode([3, 0, 0]), locked: false });
  });

  it('never tells a phone the places, the songs to come or what others answered', () => {
    const g = newGame();
    const r = vote(room(member('a', 'p1'), member('b', 'p2')), g, 'a', [1, 0, 0]);
    const seen = viewFor(roomView(r, g), 'b');
    expect(seen.game!.newYear!.places).toBeNull();
    expect(seen.game!.newYear!.songs).toHaveLength(1);
    expect(seen.members.find((m) => m.id === 'a')).toMatchObject({ vote: null, locked: true });
    expect(JSON.stringify(seen)).not.toContain(g.newYear!.months[0].songs[1].id);
  });
});

describe('the presentation', () => {
  const result = (playerId: string, points: number) => ({ playerId, answer: [1, 2, 3], points });

  it('takes the teams of a month from the fewest points to the most, the leader last when equal', () => {
    const order = presentationOrder([result('a', 5), result('b', 1), result('c', 1)], { a: 5, b: 9, c: 4 });
    expect(order.map((r) => r.playerId)).toEqual(['c', 'b', 'a']);
  });

  it('ends with last place first and leaves the winners for the drum roll', () => {
    const teams = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    expect(finalOrder(teams, { a: 7, b: 2, c: 7, d: 4 }).map((r) => [r.player.id, r.place])).toEqual([['b', 4], ['d', 3]]);
    expect(finalOrder(teams, {})).toEqual([]);
  });
});

describe('streams', () => {
  it('follow their songs, and reach phones only with the places', () => {
    const counted = chart.map((m) => ({ ...m, streams: [300, 200, null] }));
    let g = startYear(createNewYearGame({ players, chart: counted }));
    expect(newYearView(g)!.streams).toBeNull();
    expect(newYearView(g)!.byStreams).toBe(true);
    expect(newYearView(newGame())!.byStreams).toBe(false);
    g = playMonth(g, (p) => ({ p1: p }));
    const { places, streams } = newYearView(g)!;
    expect(places!.map((p) => [300, 200, null][p - 1])).toEqual(streams);
  });
});

it('never plays a song twice in a row, also when it is in two months', () => {
  const twice = [1, 2, 3].map((month) => ({ month, songs: [song('same'), song(`a${month}`), song(`b${month}`)] }));
  for (let i = 0; i < 60; i++) {
    const ids = createNewYearGame({ players, chart: twice }).newYear!.months.flatMap((m) => m.songs.map((s) => s.id));
    expect(ids.every((id, n) => id !== ids[n + 1])).toBe(true);
  }
});
