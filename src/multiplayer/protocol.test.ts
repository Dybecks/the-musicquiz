import { describe, expect, it } from 'vitest';
import { setBet, applyPower, buzzIn, createGame, placeCurrent, placeFor, type GameState, type Song } from '../game/engine';
import { withPlace } from '../game/newYear';
import {
  AVATARS,
  HOST_ID,
  applyMessage,
  isKicked,
  kickMember,
  majorityWantsNext,
  nextVotes,
  turnOf,
  voteNext,
  letBackIn,
  moveMember,
  renameLobbyTeam,
  teamRename,
  cleanSongs,
  dropMissingTeams,
  followTeams,
  lobbyTeams,
  clearVotes,
  gameView,
  isValidCode,
  newRoomCode,
  normalizeCode,
  roomView,
  setConnected,
  setWatching,
  teamDecision,
  sharedPlacements,
  viewFor,
  powerRequest,
  betRequest,
  mayReplayIntro,
  buzzRequest,
  everyoneSkips,
  skipVotes,
  voteSkip,
  canJudge,
  verdictVotes,
  judgeRequest,
  label,
  rankingTeams,
  votesBySlot,
  cleanAudio,
  listeners,
  spotifyIdOf,
  claimOwnPlayers,
  soloPlayers,
  type Member,
  type Room,
} from './protocol';

const songs: Song[] = Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: 'A', year: 1960 + i * 3 }));
const game = (): GameState => createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, rng: () => 0.5 });

function roomWith(g: GameState, ...members: [id: string, team: string | null][]): Room {
  let room: Room = { code: 'ABCD', members: [] };
  for (const [id, team] of members) {
    room = applyMessage(room, g, id, { type: 'hello', memberId: id, name: id });
    room = applyMessage(room, g, id, { type: 'team', teamId: team });
  }
  return room;
}

describe('room codes', () => {
  it('makes valid codes and tidies typed ones', () => {
    for (let i = 0; i < 50; i++) expect(isValidCode(newRoomCode())).toBe(true);
    expect(normalizeCode(' ab-cd ')).toBe('ABCD');
    expect(isValidCode('AB0D')).toBe(false); // 0 is left out, it looks like O
  });
});

describe('votes', () => {
  it('only lets the team whose turn it is vote, on a real slot', () => {
    const g = game();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p2']);
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'bob', { type: 'vote', slot: 0 });
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 99 });
    expect(room.members.map((m) => m.vote)).toEqual([1, null]);
  });

  it('does not take a vote for the gap between two cards of the same year', () => {
    const g0 = game();
    const g = { ...g0, players: g0.players.map((p, i) => (i === g0.currentPlayerIndex ? { ...p, timeline: [songs[0], { ...songs[1], year: songs[0].year }] } : p)) };
    let room = roomWith(g, ['ann', 'p1']);
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 1 });
    expect(room.members[0].vote).toBeNull();
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 2 });
    expect(room.members[0].vote).toBe(2);
  });

  it('ignores a team that is not in the game', () => {
    const g = game();
    const room = roomWith(g, ['ann', 'nope']);
    expect(room.members[0].teamId).toBeNull();
  });

  it('waits until every connected member has locked in, then places the most voted spot', () => {
    const g = game();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p1'], ['cid', 'p1']);
    expect(teamDecision(room, g)).toEqual({ kind: 'waiting', locked: 0, total: 3 });
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'ann', { type: 'lock', locked: true });
    room = applyMessage(room, g, 'bob', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'bob', { type: 'lock', locked: true });
    room = applyMessage(room, g, 'cid', { type: 'lock', locked: true }); // no vote yet: can't lock
    expect(teamDecision(room, g)).toEqual({ kind: 'waiting', locked: 2, total: 3 });
    room = applyMessage(room, g, 'cid', { type: 'vote', slot: 0 });
    room = applyMessage(room, g, 'cid', { type: 'lock', locked: true });
    expect(teamDecision(room, g)).toEqual({ kind: 'place', slot: 1, answer: null });
  });

  it('reports a split vote instead of guessing', () => {
    const g = game();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p1']);
    for (const [id, slot] of [['ann', 0], ['bob', 1]] as const) {
      room = applyMessage(room, g, id, { type: 'vote', slot });
      room = applyMessage(room, g, id, { type: 'lock', locked: true });
    }
    expect(teamDecision(room, g)).toEqual({ kind: 'split' });
    expect(roomView(room, g).split).toBe(true);
    // Changing a vote unlocks it.
    room = applyMessage(room, g, 'bob', { type: 'vote', slot: 0 });
    expect(teamDecision(room, g)).toEqual({ kind: 'waiting', locked: 1, total: 2 });
  });

  it("doesn't wait for members who dropped out", () => {
    const g = game();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p1']);
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'ann', { type: 'lock', locked: true });
    room = setConnected(room, 'bob', false);
    expect(teamDecision(room, g)).toEqual({ kind: 'place', slot: 1, answer: null });
    expect(votesBySlot(room.members).get(1)).toEqual([`${room.members[0].emoji} ann`]);
  });

  it('leaves the decision to the host when nobody on the team has joined', () => {
    const g = game();
    expect(teamDecision(roomWith(g, ['bob', 'p2']), g)).toEqual({ kind: 'none' });
  });

  it('clears votes for a new turn', () => {
    const g = game();
    let room = roomWith(g, ['ann', 'p1']);
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 1 });
    room = clearVotes(room);
    expect(room.members[0]).toMatchObject({ vote: null, locked: false, teamId: 'p1' });
  });
});

describe('what phones see', () => {
  it('never includes the song that is playing or the deck', () => {
    const g = game();
    const view = gameView(g)!;
    expect(JSON.stringify(view)).not.toContain(`"${g.current!.id}"`);
    expect(view).not.toHaveProperty('deck');
    expect(view).not.toHaveProperty('current');
  });
});

describe('before the game starts', () => {
  it('lets people pick a team from the names typed in setup, with the ids the game will use', () => {
    const teams = lobbyTeams(['Red', ' ', 'Blue']);
    expect(teams).toEqual([
      { id: 'p1', name: 'Red' },
      { id: 'p2', name: 'Blue' },
    ]);
    let room: Room = { code: 'ABCD', members: [] };
    room = applyMessage(room, null, 'ann', { type: 'hello', memberId: 'ann', name: 'Ann' }, teams);
    room = applyMessage(room, null, 'ann', { type: 'team', teamId: 'p2' }, teams);
    expect(room.members[0].teamId).toBe('p2');
    // Same ids as createGame gives the players.
    const g = createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs });
    expect(g.players.map((p) => p.id)).toEqual(['p1', 'p2']);
    // The team is removed in setup: choose again.
    room = dropMissingTeams(room, lobbyTeams(['Red']));
    expect(room.members[0].teamId).toBeNull();
  });
});

describe('profile pictures', () => {
  it('gives everyone a different emoji, and a new one on request', () => {
    const g = game();
    const room = roomWith(g, ['ann', 'p1'], ['bob', 'p1'], ['cid', 'p2']);
    const emojis = room.members.map((m) => m.emoji);
    expect(emojis.every((e) => e && AVATARS.includes(e))).toBe(true);
    expect(new Set(emojis).size).toBe(3);
    const after = applyMessage(room, g, 'ann', { type: 'reroll' });
    expect(after.members[0].emoji).not.toBe(emojis[0]);
    // Reconnecting keeps the picture.
    const again = applyMessage(after, g, 'ann', { type: 'hello', memberId: 'ann', name: 'Ann' });
    expect(again.members[0].emoji).toBe(after.members[0].emoji);
  });
});

describe('songs from phones', () => {
  it('keeps only well-formed songs', () => {
    const out = cleanSongs([
      { id: 'sp:1', title: 'Song', artist: 'Band', year: 1984, spotifyId: '4uLU6hMCjMI75M1A2tKUQC' },
      { title: 'No year', artist: 'Band' },
      { title: 'Bad id', artist: 'Band', year: 1990, spotifyId: '../../x' },
      'nonsense',
    ]);
    expect(out).toHaveLength(2);
    expect(out[1]).not.toHaveProperty('spotifyId');
    expect(cleanSongs('nope')).toEqual([]);
  });
});

describe('the host managing the room', () => {
  const teams = [
    { id: 'p1', name: 'Red' },
    { id: 'p2', name: 'Blue' },
  ];

  it('moves a member to another team, clearing their vote', () => {
    let room = roomWith(game(), ['a', 'p1']);
    room = applyMessage(room, game(), 'a', { type: 'vote', slot: 0 });
    room = moveMember(room, 'a', 'p2', teams);
    expect(room.members[0]).toMatchObject({ teamId: 'p2', vote: null, locked: false });
    expect(moveMember(room, 'a', 'nope', teams)).toBe(room);
  });

  it('removes a member, remembers them until let back in, and never removes the host', () => {
    let room = roomWith(game(), ['a', 'p1'], ['b', 'p2']);
    room = kickMember(room, 'a');
    expect(room.members.map((m) => m.id)).toEqual(['b']);
    expect(isKicked(room, 'a')).toBe(true);
    expect(isKicked(letBackIn(room, 'a'), 'a')).toBe(false);
    const withHost = roomWith(game(), [HOST_ID, 'p1']);
    expect(kickMember(withHost, HOST_ID)).toBe(withHost);
  });

  it('lets only a team’s own members rename it, with a tidy name', () => {
    const room = roomWith(game(), ['a', 'p1'], ['b', null]);
    expect(teamRename(room, teams, 'a', '  The   Rockers ')).toEqual({ teamId: 'p1', name: 'The Rockers' });
    expect(teamRename(room, teams, 'b', 'Sneaky')).toBeNull();
    expect(teamRename(room, teams, 'a', '   ')).toBeNull();
    expect(teamRename(room, teams, 'a', 'x'.repeat(50))?.name).toHaveLength(24);
  });

  it('renames the right setup name, skipping blank ones', () => {
    expect(renameLobbyTeam(['Red', '', 'Blue'], 'p2', 'Green')).toEqual(['Red', '', 'Green']);
    expect(lobbyTeams(renameLobbyTeam(['Red', '', 'Blue'], 'p2', 'Green'))[1]).toEqual({ id: 'p2', name: 'Green' });
  });
});

describe('a host on a team, at the TV screen', () => {
  it('is not waited for, as nobody can vote there', () => {
    const g = game();
    let room = roomWith(g, [HOST_ID, 'p1'], ['a', 'p1']);
    room = applyMessage(room, g, 'a', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'a', { type: 'lock', locked: true });
    expect(teamDecision(room, g)).toEqual({ kind: 'waiting', locked: 1, total: 2 });
    expect(teamDecision(setWatching(room, true), g)).toEqual({ kind: 'place', slot: 1, answer: null });
    expect(teamDecision(setWatching(setWatching(room, true), false), g).kind).toBe('waiting');
  });

  it('does not count as a judge', () => {
    const g = buzzIn(createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'buzz' }), 'p2');
    const room = roomWith(g, [HOST_ID, 'p1'], ['b', 'p2']);
    expect(canJudge(room.members, g, 'b')).toBe(false);
    expect(canJudge(setWatching(room, true).members, g, 'b')).toBe(true);
  });
});

describe('moving on after the reveal', () => {
  const revealed = () => placeCurrent(game(), 0);

  it('goes on when more than half of the connected players want to', () => {
    const g = revealed();
    const turn = turnOf(g);
    let room = roomWith(g, [HOST_ID, 'p1'], ['a', 'p1'], ['b', 'p2'], ['c', null]);
    room = voteNext(room, 'a', turn);
    expect(nextVotes(room.members, turn)).toEqual({ yes: 1, needed: 2 });
    expect(majorityWantsNext(room, g)).toBe(false);
    room = voteNext(room, 'b', turn);
    expect(majorityWantsNext(room, g)).toBe(true);
    // Taken back, or the rule changed: no.
    expect(majorityWantsNext(voteNext(room, 'b', turn, false), g)).toBe(false);
    expect(majorityWantsNext({ ...room, nextRule: 'host' }, g)).toBe(false);
  });

  it('does not wait for a phone that has not picked a team, which has no button for it', () => {
    const g = revealed();
    const room = voteNext(roomWith(g, ['a', 'p1'], ['b', null]), 'a', turnOf(g));
    expect(majorityWantsNext(room, g)).toBe(true);
  });

  it('ignores votes for an earlier turn and players who left', () => {
    const g = revealed();
    let room = roomWith(g, ['a', 'p1'], ['b', 'p2']);
    room = voteNext(room, 'a', 'old');
    expect(majorityWantsNext(room, g)).toBe(false);
    room = setConnected(voteNext(room, 'a', turnOf(g)), 'b', false);
    expect(majorityWantsNext(room, g)).toBe(true);
    expect(clearVotes(room).members.every((m) => m.next === undefined)).toBe(true);
  });
});

describe('bonus question votes', () => {
  const bands: Song[] = Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: `Band ${i}`, year: 1960 + i * 3 }));
  const bonusGame = () => createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs: bands, mode: 'bonus' });

  it('shows phones the question but not the answer', () => {
    const g = bonusGame();
    const view = gameView(g)!;
    expect(view.question?.choices).toEqual(g.question!.choices);
    expect(view.question).not.toHaveProperty('answer');
  });

  it('needs a spot and an answer to lock in, then places both', () => {
    const g = bonusGame();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p1']);
    room = applyMessage(room, g, 'ann', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'ann', { type: 'lock', locked: true });
    expect(room.members[0].locked).toBe(false);
    room = applyMessage(room, g, 'ann', { type: 'answer', choice: 2 });
    room = applyMessage(room, g, 'ann', { type: 'lock', locked: true });
    room = applyMessage(room, g, 'bob', { type: 'vote', slot: 1 });
    room = applyMessage(room, g, 'bob', { type: 'answer', choice: 2 });
    room = applyMessage(room, g, 'bob', { type: 'lock', locked: true });
    expect(teamDecision(room, g)).toEqual({ kind: 'place', slot: 1, answer: 2 });
  });

  it('rejects answers that are not among the choices, and splits on a tie', () => {
    const g = bonusGame();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p1']);
    room = applyMessage(room, g, 'ann', { type: 'answer', choice: 9 });
    expect(room.members[0].answer ?? null).toBeNull();
    for (const [id, choice] of [['ann', 0], ['bob', 1]] as const) {
      room = applyMessage(room, g, id, { type: 'vote', slot: 0 });
      room = applyMessage(room, g, id, { type: 'answer', choice });
      room = applyMessage(room, g, id, { type: 'lock', locked: true });
    }
    expect(teamDecision(room, g)).toEqual({ kind: 'split' });
    // Changing the answer unlocks.
    room = applyMessage(room, g, 'bob', { type: 'answer', choice: 0 });
    expect(room.members[1].locked).toBe(false);
  });

  it('ignores answers in classic', () => {
    const g = game();
    const room = applyMessage(roomWith(g, ['ann', 'p1']), g, 'ann', { type: 'answer', choice: 0 });
    expect(room.members[0].answer ?? null).toBeNull();
  });
});

describe('power-ups from phones', () => {
  const pg = () => createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'powerups' });

  it('lets only the team whose turn it is use a known power-up', () => {
    const g = pg();
    const room = roomWith(g, ['ann', 'p1'], ['bob', 'p2']);
    expect(powerRequest(room, g, 'ann', { type: 'power', power: 'hint' })).toEqual({ power: 'hint' });
    expect(powerRequest(room, g, 'ann', { type: 'power', power: 'freeze', target: 'p2' })).toEqual({ power: 'freeze', target: 'p2' });
    expect(powerRequest(room, g, 'bob', { type: 'power', power: 'hint' })).toBeNull();
    expect(powerRequest(room, g, 'ann', { type: 'power', power: 'nuke' })).toBeNull();
    expect(powerRequest(room, game(), 'ann', { type: 'power', power: 'hint' })).toBeNull();
  });

  it('shows phones the hint decade only once bought', () => {
    const g = pg();
    expect(gameView(g)!.powers).toBeUndefined();
    const hinted = applyPower(g, 'hint');
    expect(gameView(hinted)!.powers?.hintDecade).toBe(Math.floor(g.current!.year / 10) * 10);
  });
});

describe('betting, speed and intro on phones', () => {
  it('takes bets only from the team whose turn it is', () => {
    const g = createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'betting' });
    const room = roomWith(g, ['ann', 'p1'], ['bob', 'p2']);
    expect(betRequest(room, g, 'ann', { type: 'bet', amount: 2 })).toBe(2);
    expect(betRequest(room, g, 'bob', { type: 'bet', amount: 2 })).toBeNull();
    expect(betRequest(room, g, 'ann', { type: 'bet', amount: 'lots' })).toBeNull();
    expect(gameView(g)!.bet).toBe(0);
  });

  it('lets only the team on turn play the intro again', () => {
    const g = createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'intro' });
    const room = roomWith(g, ['ann', 'p1'], ['bob', 'p2']);
    expect(mayReplayIntro(room, g, 'ann')).toBe(true);
    expect(mayReplayIntro(room, g, 'bob')).toBe(false);
    expect(mayReplayIntro(room, { ...g, mode: 'classic' }, 'ann')).toBe(false);
    expect(mayReplayIntro(room, { ...g, phase: 'revealed' }, 'ann')).toBe(false);
  });

  it('sends the time left rather than the host clock', () => {
    const g = { ...createGame({ playerNames: ['Red'], targetCards: 5, songs, mode: 'speed' }), deadline: 50_000 };
    expect(gameView(g, 40_000)!.timeLeftMs).toBe(10_000);
    expect(gameView(g, 60_000)!.timeLeftMs).toBe(0);
  });

  it('shows the clip length in the intro challenge', () => {
    const g = createGame({ playerNames: ['Red'], targetCards: 5, songs, mode: 'intro' });
    expect(gameView(g)!.clipMs).toBe(2000);
  });
});

describe('buzz (name that song)', () => {
  const buzzGame = () => createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'buzz', rng: () => 0.5 });

  it('lets any member on a team buzz in once, for their team', () => {
    const g = buzzGame();
    const room = roomWith(g, ['a', 'p1'], ['b', 'p2'], ['c', null]);
    expect(buzzRequest(room, g, 'b')).toEqual({ playerId: 'p2', by: label(room.members[1]) });
    expect(buzzRequest(room, g, 'c')).toBeNull();
    expect(buzzRequest(room, buzzIn(g, 'p1'), 'b')).toBeNull();
    expect(buzzRequest(room, game(), 'a')).toBeNull();
  });

  it('shows phones the song only once someone has buzzed in', () => {
    const g = buzzGame();
    expect(gameView(g)!.buzzer).toBeUndefined();
    expect(gameView(buzzIn(g, 'p1', 'x'))!.buzzer).toEqual({ playerId: 'p1', by: 'x', song: g.current });
  });

  it('tells phones how long the team has left to answer', () => {
    const g = { ...buzzGame(), answerSeconds: 10 };
    expect(gameView(g)!.timeLeftMs).toBeUndefined();
    expect(gameView(buzzIn(g, 'p1', undefined, 1000), 4000)!.timeLeftMs).toBe(7000);
    expect(gameView(buzzIn(buzzGame(), 'p1'))!.timeLeftMs).toBeUndefined();
  });

  it('skips the song only when every phone on a team wants to', () => {
    const g = buzzGame();
    const turn = turnOf(g);
    const member = (id: string, teamId: string | null, connected = true) => ({ id, name: id, teamId, connected, vote: null, locked: false });
    // The host's screen, a phone without a team and one that dropped off aren't waited for.
    let room: Room = { code: 'ABCD', members: [member(HOST_ID, 'p1'), member('a', 'p1'), member('b', 'p2'), member('c', null), member('d', 'p2', false)] };
    expect(everyoneSkips(room, g)).toBe(false);
    room = voteSkip(room, 'a', turn, true);
    expect(skipVotes(room.members, turn)).toEqual({ yes: 1, total: 2 });
    expect(everyoneSkips(room, g)).toBe(false);
    room = voteSkip(room, 'b', turn, true);
    expect(everyoneSkips(room, g)).toBe(true);
    // Not over a team that answers, nor in other modes, for another turn, or once taken back or cleared.
    expect(everyoneSkips(room, buzzIn(g, 'p1'))).toBe(false);
    expect(everyoneSkips(room, { ...g, mode: 'classic' })).toBe(false);
    expect(everyoneSkips(room, { ...g, round: g.round + 1 })).toBe(false);
    expect(everyoneSkips(voteSkip(room, 'b', turn, false), g)).toBe(false);
    expect(everyoneSkips(clearVotes(room), g)).toBe(false);
  });

  it('lets the other teams judge, and the team itself only when nobody else is here', () => {
    const g = buzzIn(buzzGame(), 'p1');
    let room = roomWith(g, ['a', 'p1'], ['b', 'p2']);
    expect(judgeRequest(room, g, 'b', { type: 'judge', right: true })).toBe(true);
    expect(judgeRequest(room, g, 'b', { type: 'judge', right: 'yes' })).toBeNull();
    expect(judgeRequest(room, g, 'a', { type: 'judge', right: true })).toBeNull();
    expect(judgeRequest(room, buzzGame(), 'b', { type: 'judge', right: true })).toBeNull();
    room = setConnected(room, 'b', false);
    expect(canJudge(room.members, g, 'a')).toBe(true);
    expect(judgeRequest(room, g, 'a', { type: 'judge', right: false })).toBe(false);
  });

  it('lets most of the judges decide, and a vote be changed at a tie', () => {
    const g = buzzIn(buzzGame(), 'p1');
    let room = roomWith(g, ['a', 'p1'], ['b', 'p2'], ['c', 'p2'], ['d', 'p2']);
    const judge = (id: string, right: boolean) => (room = applyMessage(room, g, id, { type: 'judge', right }));
    judge('a', true); // the team that answers has no say
    judge('b', true);
    expect(verdictVotes(room.members, g)).toEqual({ right: 1, wrong: 0, total: 3, needed: 2, decided: null, tie: false });
    judge('c', false);
    judge('d', false);
    expect(verdictVotes(room.members, g).decided).toBe(false);
    // One of them drops off: two are left, and they don't agree.
    room = setConnected(room, 'd', false);
    expect(verdictVotes(room.members, g)).toMatchObject({ total: 2, needed: 2, decided: null, tie: true });
    judge('c', true);
    expect(verdictVotes(room.members, g)).toMatchObject({ decided: true, tie: false });
    expect(verdictVotes(clearVotes(room).members, g)).toMatchObject({ right: 0, wrong: 0, decided: null });
    // A single judge decides alone.
    const one = applyMessage(roomWith(g, ['a', 'p1'], ['b', 'p2']), g, 'b', { type: 'judge', right: false });
    expect(verdictVotes(one.members, g).decided).toBe(false);
  });

  it('leaves votes alone for buzz and judge messages', () => {
    const g = buzzGame();
    const room = roomWith(g, ['a', 'p1']);
    expect(applyMessage(room, g, 'a', { type: 'buzz' })).toBe(room);
    expect(applyMessage(room, g, 'a', { type: 'judge', right: true })).toBe(room);
  });
});

describe('playing the music on a phone too', () => {
  const lobby = (): Room => ({
    code: 'ABCD',
    members: [
      { id: HOST_ID, name: 'Host', teamId: null, connected: true, vote: null, locked: false },
      { id: 'a', name: 'Ann', teamId: null, connected: true, vote: null, locked: false },
      { id: 'b', name: 'Bo', teamId: null, connected: true, vote: null, locked: false },
    ],
  });

  it('remembers who listens on their own device, and only counts those who are here', () => {
    let room = applyMessage(lobby(), null, 'a', { type: 'listen', on: true });
    room = applyMessage(room, null, HOST_ID, { type: 'listen', on: true });
    expect(listeners(room.members).map((m) => m.id)).toEqual(['a']);
    expect(applyMessage(room, null, 'a', { type: 'listen', on: true })).toBe(room);
    expect(listeners(setConnected(room, 'a', false).members)).toEqual([]);
    room = applyMessage(room, null, 'a', { type: 'listen', on: false });
    expect(room.members.find((m) => m.id === 'a')).not.toHaveProperty('listen');
    expect(listeners(room.members)).toEqual([]);
  });

  it('keeps votes and locks when someone changes where they listen', () => {
    const g = game();
    const room: Room = { ...lobby(), members: lobby().members.map((m) => (m.id === 'a' ? { ...m, teamId: 'p1', vote: 0, locked: true } : m)) };
    const after = applyMessage(room, g, 'a', { type: 'listen', on: true }).members.find((m) => m.id === 'a')!;
    expect(after).toMatchObject({ vote: 0, locked: true, listen: true });
  });

  it('never puts the song in what every phone sees', () => {
    const room = applyMessage(lobby(), null, 'a', { type: 'listen', on: true });
    const g = game();
    const view = JSON.stringify(roomView(room, g, [], { playing: true, hostPick: null }));
    expect(view).not.toContain(`"${g.current!.id}"`);
    expect(view).not.toContain(`"${g.current!.title}"`);
  });

  it('only plays well-formed songs from the host', () => {
    expect(cleanAudio({ spotifyId: '5kI61e8YOAxhQO7UBKQ0CW', playing: true, positionMs: 1234 })).toEqual({
      spotifyId: '5kI61e8YOAxhQO7UBKQ0CW',
      playing: true,
      positionMs: 1234,
    });
    expect(cleanAudio({ youtubeId: 'dQw4w9WgXcQ', playing: 'yes', positionMs: -5 })).toEqual({ youtubeId: 'dQw4w9WgXcQ', playing: false, positionMs: 0 });
    expect(cleanAudio({ spotifyId: 'javascript:alert(1)', playing: true, positionMs: 0 })).toBeNull();
    expect(cleanAudio({ youtubeId: '"><script>', playing: true })).toBeNull();
    expect(cleanAudio(null)).toBeNull();
    expect(cleanAudio('spotify:track:5kI61e8YOAxhQO7UBKQ0CW')).toBeNull();
  });

  it('reads the track id from a Spotify uri', () => {
    expect(spotifyIdOf('spotify:track:5kI61e8YOAxhQO7UBKQ0CW')).toBe('5kI61e8YOAxhQO7UBKQ0CW');
    expect(spotifyIdOf('spotify:album:5kI61e8YOAxhQO7UBKQ0CW')).toBeNull();
    expect(spotifyIdOf(null)).toBeNull();
  });
});

describe('teams changed in the lobby', () => {
  const lobby = (names: string[]) => lobbyTeams(names);
  const member = (id: string, teamId: string | null) => ({ id, name: id, teamId, connected: true, vote: null, locked: false });
  const room = { code: 'ABCD', members: [member('a', 'p1'), member('b', 'p2'), member('c', 'p3')] };
  const teamIds = (r: typeof room) => r.members.map((m) => m.teamId);

  it('keeps everyone in their own team when one before it is removed', () => {
    expect(teamIds(followTeams(room, lobby(['Red', 'Blue', 'Green']), lobby(['Blue', 'Green'])) as typeof room)).toEqual([null, 'p1', 'p2']);
    expect(teamIds(followTeams(room, lobby(['Red', 'Blue', 'Green']), lobby(['Red', 'Blue'])) as typeof room)).toEqual(['p1', 'p2', null]);
  });
  it('leaves the teams alone when one is renamed or added last', () => {
    expect(followTeams(room, lobby(['Red', 'Blue', 'Green']), lobby(['Red', 'Navy', 'Green']))).toBe(room);
    expect(teamIds(followTeams(room, lobby(['Red', 'Blue', 'Green']), lobby(['Red', 'Blue', 'Green', 'Pink'])) as typeof room)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('a phone without a proper name', () => {
  it('still joins, as "Player"', () => {
    const bad = { type: 'hello', memberId: 'x' } as unknown as Parameters<typeof applyMessage>[3];
    expect(applyMessage({ code: 'ABCD', members: [] }, null, 'x', bad).members[0].name).toBe('Player');
  });
});

describe('same song: every team votes at the same time', () => {
  const start = () => createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'shared', sameCard: true });
  const vote = (room: Room, g: GameState, id: string, slot: number) =>
    applyMessage(applyMessage(room, g, id, { type: 'vote', slot }), g, id, { type: 'lock', locked: true });

  it('places a team as soon as everyone on it has locked in, whichever team it is', () => {
    const g = start();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p2'], ['cia', 'p2']);
    room = vote(room, g, 'bob', 1);
    expect(sharedPlacements(room, g)).toEqual([]);
    room = vote(room, g, 'cia', 1);
    expect(sharedPlacements(room, g)).toEqual([{ playerId: 'p2', slot: 1, answer: null }]);
    const after = placeFor(g, 'p2', 1);
    expect(sharedPlacements(room, after)).toEqual([]);
    // Locked in: no more changes, while the other team can still vote.
    expect(applyMessage(room, after, 'bob', { type: 'vote', slot: 0 })).toBe(room);
    expect(sharedPlacements(vote(room, after, 'ann', 0), after)).toEqual([{ playerId: 'p1', slot: 0, answer: null }]);
  });

  it('takes votes only from the team whose turn it is, when they take turns', () => {
    const g = createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'shared', takeTurns: true });
    const room = roomWith(g, ['ann', 'p1'], ['bob', 'p2']);
    expect(gameView(g)!.sharedTurn).toBe('p1');
    expect(vote(room, g, 'bob', 1)).toEqual(room);
    expect(sharedPlacements(vote(room, g, 'ann', 1), g)).toEqual([{ playerId: 'p1', slot: 1, answer: null }]);
    const after = placeFor(g, 'p1', 1);
    expect(gameView(after)!.sharedTurn).toBe('p2');
    expect(sharedPlacements(vote(room, after, 'bob', 0), after)).toEqual([{ playerId: 'p2', slot: 0, answer: null }]);
  });

  it('takes each team’s answer and bet too, and keeps them from the other teams', () => {
    const g = createGame({ playerNames: ['Red', 'Blue'], targetCards: 5, songs, mode: 'shared', extras: ['decades', 'betting'] });
    const room = roomWith(g, ['ann', 'p1'], ['bob', 'p2']);
    // Not without an answer.
    expect(sharedPlacements(vote(room, g, 'ann', 1), g)).toEqual([]);
    const answered = vote(applyMessage(room, g, 'ann', { type: 'answer', choice: 2 }), g, 'ann', 1);
    expect(sharedPlacements(answered, g)).toEqual([{ playerId: 'p1', slot: 1, answer: 2 }]);
    expect(betRequest(room, g, 'bob', { type: 'bet', amount: 2 })).toBe(2);
    const bets = setBet(setBet(g, 2, 'p2'), 3, 'p1');
    expect(viewFor(roomView(room, bets), 'bob').game!.bets).toEqual({ p2: 2 });
    const placed = placeFor(bets, 'p1', 1, 2);
    expect(betRequest(room, placed, 'ann', { type: 'bet', amount: 1 })).toBeNull();
    expect(JSON.stringify(roomView(room, placed))).not.toContain('answers');
  });

  it('says which team is split', () => {
    const g = start();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p2'], ['cia', 'p2']);
    room = vote(vote(room, g, 'bob', 0), g, 'cia', 1);
    expect(roomView(room, g).splitTeams).toEqual(['p2']);
  });

  it('sends a phone only its own team\'s votes', () => {
    const g = start();
    let room = roomWith(g, ['ann', 'p1'], ['bob', 'p2'], ['cia', 'p2'], ['dan', null]);
    room = vote(vote(room, g, 'ann', 0), g, 'bob', 1);
    const seen = (id: string) => viewFor(roomView(room, g), id).members.map((m) => m.vote);
    expect(seen('ann')).toEqual([0, null, null, null]);
    expect(seen('cia')).toEqual([null, 1, null, null]);
    expect(seen('dan')).toEqual([null, null, null, null]);
  });
});

describe('the New Year quiz with a host who plays', () => {
  const rankedAll = [0, 1, 2].reduce<number | null>((code, i) => withPlace(code, i, i + 1), null);
  const m = (id: string, teamId: string, more: Partial<Member> = {}): Member => ({ id, name: id, teamId, connected: true, vote: null, locked: false, ...more });
  const ny = { newYear: { step: 2, here: {} }, phase: 'guessing', players: [{ id: 'p1' }, { id: 'p2' }] } as unknown as GameState;
  const at = (host: Partial<Member>, mate: Partial<Member> = {}): Room => ({ code: 'ABCD', members: [m(HOST_ID, 'p1', host), m('a', 'p1', mate), m('b', 'p2')] });

  it('waits for the host beside a teammate with a phone', () => {
    const done = { vote: rankedAll, locked: true };
    expect(rankingTeams(at({}, done), ny)[0]).toMatchObject({ here: false, waited: true, ready: false });
    expect(rankingTeams(at(done, done), ny)[0].ready).toBe(true);
    expect(rankingTeams(at({}, { connected: false }), ny)[0].waited).toBe(true);
  });

  it('does not when the screen is only for watching', () => {
    expect(rankingTeams(at({ watching: true }, { vote: rankedAll, locked: true }), ny)[0].ready).toBe(true);
    expect(rankingTeams(at({ watching: true }, { connected: false }), ny)[0].waited).toBe(false);
  });
});

describe('everyone for themselves', () => {
  const member = (id: string, name: string, more: Partial<Member> = {}): Member => ({ id, name, teamId: null, connected: true, vote: null, locked: false, ...more });
  const host = member(HOST_ID, 'Host');
  const start = (mode: GameState['mode'] = 'classic') =>
    createGame({ playerNames: ['Anna', 'Bo'], playerIds: ['a', 'b'], solo: true, targetCards: 5, songs, mode });

  it('makes a player of everyone who is typed in or has a phone, but not of the host', () => {
    const typed = lobbyTeams(['Anna', ' '], 's');
    expect(soloPlayers(typed, [host, member('a', 'anna'), member('b', 'Bo')])).toEqual([
      { id: 's1', name: 'Anna' },
      { id: 'a', name: 'anna 2' },
      { id: 'b', name: 'Bo' },
    ]);
  });

  it('puts each phone on its own player', () => {
    const room = claimOwnPlayers({ code: 'ABCD', members: [{ ...host, teamId: 'p1' }, member('a', 'Anna', { teamId: 'p2' })] });
    expect(room.members.map((m) => m.teamId)).toEqual([null, 'a']);
    expect(claimOwnPlayers(room)).toBe(room);
  });

  it('decides as soon as the one phone has locked in', () => {
    const room: Room = { code: 'ABCD', members: [host, member('a', 'Anna', { teamId: 'a', vote: 0, locked: true }), member('b', 'Bo', { teamId: 'b' })] };
    expect(teamDecision(room, start())).toMatchObject({ kind: 'place', slot: 0 });
  });

  it('lets a phone take over a player only when that phone is gone', () => {
    const g = start();
    const room: Room = { code: 'ABCD', members: [member('a', 'Anna', { teamId: 'a' }), member('b', 'Bo', { teamId: 'b', connected: false }), member('c', 'Cia')] };
    expect(applyMessage(room, g, 'c', { type: 'team', teamId: 'a' })).toBe(room);
    expect(applyMessage(room, g, 'c', { type: 'team', teamId: 'b' }).members.map((m) => m.teamId)).toEqual(['a', null, 'b']);
  });

  it('tells the phones', () => {
    const room: Room = { code: 'ABCD', members: [host] };
    expect(roomView(room, start())).toMatchObject({ solo: true, canJoin: true });
    expect(roomView(room, null, [], undefined, true)).toMatchObject({ solo: true });
    expect(roomView(room, game()).solo).toBeUndefined();
  });
});
