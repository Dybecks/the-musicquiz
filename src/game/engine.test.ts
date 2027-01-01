import { describe, expect, it } from 'vitest';
import { standings, addPlayer, addSongs, canAddPlayer, applyPower, buzzIn, changeVerdict, canPlace, canUsePower, EXTRAS, EXTRAS_FOR, EXTRA_GROUPS, extrasOf, modeOf, teamsIn, usesStars, type Extra, judgeBuzz, nobodyKnows, songKeyOf, clipMs, correctYear, createGame, currentPlayer, GAME_MODES, MODE_GROUPS, decadeQuestion, insertSorted, isCorrectPlacement, isOpenSlot, lockedTeams, longerClip, makeQuestion, nextTurn, onePointAway, placeCurrent, placeFor, resultFor, scoreOf, sharedTurn, setBet, skipSong, spreadSongs, startClock, startOf, startPositionMs, SPEED_MS, timeUp, waitingForSongs, type GameState, type Song } from './engine';
import { gameView } from '../multiplayer/protocol';

const song = (year: number, id = `s${year}`): Song => ({ id, title: `Song ${year}`, artist: 'Artist', year });
const songs = [1960, 1970, 1980, 1990, 2000, 2010, 2020].map((y) => song(y));
// Deterministic "rng" that never shuffles (always picks the last index).
const noShuffle = () => 0.999999;

describe('isCorrectPlacement', () => {
  const timeline = [song(1970), song(1990)];
  it('accepts a year before the first card', () => expect(isCorrectPlacement(timeline, 0, 1965)).toBe(true));
  it('accepts a year between cards', () => expect(isCorrectPlacement(timeline, 1, 1980)).toBe(true));
  it('accepts a year after the last card', () => expect(isCorrectPlacement(timeline, 2, 2005)).toBe(true));
  it('rejects a wrong slot', () => {
    expect(isCorrectPlacement(timeline, 0, 1980)).toBe(false);
    expect(isCorrectPlacement(timeline, 2, 1980)).toBe(false);
  });
  it('treats equal years as correct on both sides', () => {
    expect(isCorrectPlacement(timeline, 0, 1970)).toBe(true);
    expect(isCorrectPlacement(timeline, 1, 1970)).toBe(true);
  });
  it('rejects out-of-range slots', () => expect(isCorrectPlacement(timeline, 5, 1980)).toBe(false));
});

describe('same-year cards', () => {
  const timeline = [song(1990, 'a'), song(2003, 'b'), song(2003, 'c'), song(2010, 'd')];
  it('has no slot between two cards of the same year', () => {
    expect([0, 1, 2, 3, 4].map((i) => isOpenSlot(timeline, i))).toEqual([true, true, false, true, true]);
    expect(isOpenSlot(timeline, -1)).toBe(false);
    expect(isOpenSlot(timeline, 5)).toBe(false);
    expect(isOpenSlot([], 0)).toBe(true);
  });
  it('counts either side of a same-year pair as right for that year', () => {
    expect(isCorrectPlacement(timeline, 1, 2003)).toBe(true);
    expect(isCorrectPlacement(timeline, 3, 2003)).toBe(true);
    expect(isCorrectPlacement(timeline, 1, 1995)).toBe(true);
    expect(isCorrectPlacement(timeline, 3, 2005)).toBe(true);
    expect(isCorrectPlacement(timeline, 3, 1995)).toBe(false);
  });
  it('ignores a placement in the closed gap', () => {
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 5, songs, rng: noShuffle });
    const p = g.players[g.currentPlayerIndex];
    const pair = { ...g, players: g.players.map((pl) => (pl.id === p.id ? { ...pl, timeline: [song(2003, 'x'), song(2003, 'y')] } : pl)) };
    expect(placeCurrent(pair, 1)).toBe(pair);
    expect(placeCurrent(pair, 0)).not.toBe(pair);
  });
});

describe('insertSorted', () => {
  it('keeps the timeline ordered by year', () => {
    expect(insertSorted([song(1970), song(1990)], song(1980)).map((s) => s.year)).toEqual([1970, 1980, 1990]);
  });
});

describe('game flow', () => {
  it('deals one starting card per player and draws a song', () => {
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 3, songs, rng: noShuffle });
    expect(g.players.map((p) => p.timeline.length)).toEqual([1, 1]);
    expect(g.current).not.toBeNull();
    expect(g.deck.length).toBe(songs.length - 3);
  });

  it('adds the card on a correct guess and moves to the next player', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 3, songs, rng: noShuffle });
    const start = g.players[0].timeline[0].year;
    const slot = g.current!.year < start ? 0 : 1;
    g = placeCurrent(g, slot);
    expect(g.lastGuess?.correct).toBe(true);
    expect(g.players[0].timeline).toHaveLength(2);
    g = nextTurn(g);
    expect(g.currentPlayerIndex).toBe(1);
    expect(g.phase).toBe('guessing');
  });

  it('discards the card on a wrong guess', () => {
    let g = createGame({ playerNames: ['A'], targetCards: 3, songs, rng: noShuffle });
    const start = g.players[0].timeline[0].year;
    const wrongSlot = g.current!.year < start ? 1 : 0;
    g = placeCurrent(g, wrongSlot);
    expect(g.lastGuess?.correct).toBe(false);
    expect(g.players[0].timeline).toHaveLength(1);
  });

  it('lists the songs placed wrong, and keeps them after they are dealt again', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 99, songs: songs.slice(0, 3), rng: noShuffle });
    const missed = g.current!;
    g = placeCurrent(g, 99);
    expect(g.misses).toEqual([{ song: missed, playerIds: ['p1'] }]);
    expect(gameView(g)?.misses).toEqual(g.misses);
    g = nextTurn(g); // the missed song is dealt again
    expect(g.misses).toEqual([{ song: missed, playerIds: ['p1'] }]);
    const start = g.players[1].timeline[0].year;
    g = placeCurrent(g, g.current!.year < start ? 0 : 1); // right this time
    expect(g.misses).toHaveLength(1);
  });

  it('ends the game when a player reaches the target', () => {
    let g = createGame({ playerNames: ['A'], targetCards: 2, songs, rng: noShuffle });
    const start = g.players[0].timeline[0].year;
    g = placeCurrent(g, g.current!.year < start ? 0 : 1);
    expect(g.winnerIds).toEqual(['p1']);
    // Straight to the result, which still tells what the last song was.
    expect(g.phase).toBe('finished');
    expect(g.current).toBeNull();
    expect(gameView(g)?.lastGuess?.song.id).toBe(songs[1].id);
  });

  it('goes straight to the result in every mode, and shows the answer as usual before that', () => {
    for (const mode of GAME_MODES) {
      let g = createGame({ playerNames: ['A', 'B'], targetCards: 3, songs, mode, rng: noShuffle });
      const right = (id: string) => g.players.find((p) => p.id === id)!.timeline.filter((s) => s.year < g.current!.year).length;
      const phases: string[] = [];
      for (let turn = 0; turn < 20 && g.phase !== 'finished'; turn++) {
        if (mode === 'buzz') g = judgeBuzz(buzzIn(g, 'p1'), true);
        else if (mode === 'shared') g = placeFor(placeFor(g, 'p2', 99), 'p1', right('p1'));
        else g = placeCurrent(g, currentPlayer(g).id === 'p1' ? right('p1') : 99);
        phases.push(g.phase);
        if (g.phase === 'revealed') g = nextTurn(g);
      }
      expect(phases.length, mode).toBeGreaterThan(0);
      expect(phases, mode).toEqual([...phases.slice(1).map(() => 'revealed'), 'finished']);
      expect(g.winnerIds, mode).toEqual(['p1']);
    }
  });

  it('shuffles the songs placed wrong back in when the deck runs out, instead of ending', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 99, songs: songs.slice(0, 3), rng: noShuffle });
    const missed = g.current!;
    g = nextTurn(placeCurrent(g, 99)); // invalid slot = wrong guess, deck now empty
    expect(g.phase).toBe('guessing');
    expect(g.currentPlayerIndex).toBe(1);
    expect(g.current?.id).toBe(missed.id);
  });

  it('plays on until a team reaches the target, however small the deck', () => {
    for (const mode of [...GAME_MODES, ...EXTRAS]) {
      let g = createGame({ playerNames: ['A', 'B'], targetCards: 4, songs: songs.slice(0, 6), mode, rng: noShuffle });
      for (let turn = 0; turn < 200 && g.phase !== 'finished'; turn++) {
        if (g.phase === 'guessing') {
          const p = currentPlayer(g);
          // Team B always misses; team A gets every second song right.
          const right = p.id === 'p1' && turn % 4 === 0;
          const slot = right ? p.timeline.filter((s) => s.year < g.current!.year).length : 99;
          // Name that song has no turns: A knows every second song, B buzzes in wrong on the rest.
          if (mode === 'buzz') g = judgeBuzz(buzzIn(g, turn % 4 === 0 ? 'p1' : 'p2'), turn % 4 === 0);
          // Same song: both place every song.
          else if (mode === 'shared') g = placeFor(placeFor(g, 'p2', 99), 'p1', turn % 4 === 0 ? slot : 99);
          else g = placeCurrent(g, slot);
        } else g = nextTurn(g);
      }
      if (mode === 'sudden') {
        // B is out after its first miss, so A is the last team left.
        expect(g.winnerIds).toEqual(['p1']);
        continue;
      }
      expect(g.phase, mode).toBe('finished');
      expect(g.winnerIds, mode).toEqual(['p1']);
      expect(scoreOf(g.players[0]), mode).toBeGreaterThanOrEqual(4);
    }
  });

  it('ends with the most cards only when no song is left at all', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 99, songs: songs.slice(0, 3), rng: noShuffle });
    const start = g.players[0].timeline[0].year;
    g = nextTurn(placeCurrent(g, g.current!.year < start ? 0 : 1)); // right, deck now empty
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p1']);
  });

  it('fetches new songs before playing missed ones again', () => {
    let g: GameState = { ...createGame({ playerNames: ['A', 'B'], targetCards: 99, songs: songs.slice(0, 3), rng: noShuffle }), refill: { more: true } };
    g = placeCurrent(g, 99); // wrong: the only song left is missed
    expect(waitingForSongs(g)).toBe(true);
    expect(nextTurn(g)).toBe(g);
    // The playlist has nothing more: now the missed song comes back.
    g = nextTurn({ ...g, refill: undefined });
    expect(g.phase).toBe('guessing');
    expect(g.current?.id).toBe(songs[2].id);
  });

  it('waits for more songs when the deck is empty and a list is still fetching', () => {
    let g: GameState = { ...createGame({ playerNames: ['A', 'B'], targetCards: 99, songs: songs.slice(0, 3), rng: noShuffle }), refill: { more: true } };
    const start = g.players[0].timeline[0].year;
    g = placeCurrent(g, g.current!.year < start ? 0 : 1);
    expect(waitingForSongs(g)).toBe(true);
    expect(nextTurn(g)).toBe(g);
    g = nextTurn(addSongs(g, [song(1999, 'late')], undefined));
    expect(g.phase).toBe('guessing');
    expect(g.current?.id).toBe('late');
  });

  it('skipSong swaps the current song without changing the player', () => {
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 3, songs, rng: noShuffle });
    const skipped = skipSong(g);
    expect(skipped.current?.id).not.toBe(g.current?.id);
    expect(skipped.currentPlayerIndex).toBe(0);
  });
});

describe('default deck', () => {
  it('has enough songs with Spotify ids to play without logging in', async () => {
    const DEFAULT_SONGS = (await import('../data/decks')).BUILT_IN.classic;
    expect(DEFAULT_SONGS.length).toBeGreaterThanOrEqual(50);
    expect(DEFAULT_SONGS.every((s) => /^[0-9A-Za-z]{22}$/.test(s.spotifyId ?? ''))).toBe(true);
    expect(new Set(DEFAULT_SONGS.map((s) => s.id)).size).toBe(DEFAULT_SONGS.length);
  });
});

describe('spreadSongs', () => {
  it('draws each decade about equally often, however many songs it has', () => {
    // 90 songs from the 2010s, 10 from the 1970s.
    const many = [...Array.from({ length: 90 }, (_, i) => song(2010 + (i % 10), `n${i}`)), ...Array.from({ length: 10 }, (_, i) => song(1970 + i, `o${i}`))];
    let seventies = 0;
    for (let run = 0; run < 50; run++) seventies += spreadSongs(many).slice(0, 10).filter((s) => s.year < 1980).length;
    // A plain shuffle would give about 1 in 10; spreading gives about 5 in 10.
    expect(seventies / 50).toBeGreaterThan(3);
  });

  it('keeps every song exactly once', () => {
    const out = spreadSongs(songs);
    expect(out.map((s) => s.id).sort()).toEqual(songs.map((s) => s.id).sort());
  });
});

describe('addSongs', () => {
  it('appends new songs and leaves out ones already dealt or in the deck', () => {
    const g = createGame({ playerNames: ['A'], targetCards: 3, songs: songs.slice(0, 3), rng: noShuffle });
    const dealt = g.players[0].timeline[0];
    const next = addSongs(g, [dealt, g.deck[0], song(1955), song(1955, 'other-release')], { more: true }, noShuffle);
    expect(next.deck.map((s) => s.year).sort()).toEqual([...g.deck.map((s) => s.year), 1955].sort());
    expect(next.refill).toEqual({ more: true });
  });
  it('mixes a batch from one decade in with the rest instead of queueing it at the end', () => {
    const g = { ...createGame({ playerNames: ['A'], targetCards: 5, songs: [1990, 1991, 1992, 1993, 1994, 1995].map((y) => song(y)) }), deck: [] };
    const nineties = [1996, 1997, 1998, 1999].map((y) => song(y));
    const eighties = [1981, 1982, 1983, 1984].map((y) => song(y));
    // The same "random" numbers every time, so the count below doesn't depend on luck.
    let seed = 1;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let mixedFirstHalf = 0;
    for (let i = 0; i < 50; i++) {
      const deck = addSongs(addSongs(g, nineties, undefined, rng), eighties, undefined, rng).deck;
      if (deck.slice(0, 4).some((s) => s.year < 1990)) mixedFirstHalf++;
    }
    expect(mixedFirstHalf).toBeGreaterThan(40);
  });
  it('remembers drawn songs so they are not added again', () => {
    let g = createGame({ playerNames: ['A'], targetCards: 5, songs, rng: noShuffle });
    const first = g.current!;
    g = skipSong(g);
    expect(addSongs(g, [first], undefined).deck).toHaveLength(g.deck.length);
  });
});

describe('bonus questions', () => {
  const band = (year: number, i: number): Song => ({ id: `b${i}`, title: `Title ${i}`, artist: `Band ${i}`, year });
  const many = Array.from({ length: 12 }, (_, i) => band(1960 + i * 5, i));

  it('asks with the right answer and three different wrong ones', () => {
    const q = makeQuestion(many[0], many)!;
    expect(q.choices).toHaveLength(4);
    expect(new Set(q.choices).size).toBe(4);
    const right = q.kind === 'artist' ? many[0].artist : many[0].title;
    expect(q.choices[q.answer]).toBe(right);
  });

  it('never offers the same artist as a wrong answer', () => {
    const pool = [...many, { ...many[1], id: 'x', artist: 'Band 0' }];
    for (let i = 0; i < 20; i++) {
      const q = makeQuestion(many[0], pool)!;
      expect(q.choices.filter((c) => c === 'Band 0').length).toBeLessThanOrEqual(1);
    }
  });

  it('asks where a soundtrack song is from', () => {
    const films = many.map((s, i) => ({ ...s, from: `Film ${i}` }));
    const q = makeQuestion(films[3], films)!;
    expect(q.kind).toBe('from');
    expect(q.choices[q.answer]).toBe('Film 3');
  });

  it('gives up when there are too few different answers', () => {
    expect(makeQuestion(many[0], many.slice(0, 2))).toBeNull();
  });

  it('gives a star for the right answer, and stars count toward the target', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 3, songs: many, mode: 'bonus' });
    expect(g.question).toBeTruthy();
    const q = g.question!;
    g = placeCurrent(g, 0, q.answer);
    expect(g.players[0].stars).toBe(1);
    expect(g.lastGuess?.bonus).toMatchObject({ pick: q.answer, correct: true });
    expect(scoreOf(g.players[0])).toBe(g.players[0].timeline.length + 1);
  });

  it('gives no star for a wrong or missing answer', () => {
    let g = createGame({ playerNames: ['A'], targetCards: 5, songs: many, mode: 'bonus' });
    g = placeCurrent(g, 0, (g.question!.answer + 1) % g.question!.choices.length);
    expect(g.players[0].stars ?? 0).toBe(0);
    g = nextTurn(g);
    expect(g.question).toBeTruthy();
    g = placeCurrent(g, 0, null);
    expect(g.players[0].stars ?? 0).toBe(0);
    expect(g.lastGuess?.bonus?.pick).toBeNull();
  });

  it('wins on cards plus stars', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 2, songs: many, mode: 'bonus' });
    // A wrong spot but the right answer: 1 card + 1 star.
    const year = g.current!.year;
    const start = g.players[0].timeline[0].year;
    const wrongSlot = year >= start ? 0 : 1;
    g = placeCurrent(g, year === start ? 99 : wrongSlot, g.question!.answer);
    expect(g.winnerIds).toEqual([]);
    // The other team had its chance and missed.
    expect(placeCurrent(nextTurn(g), 99).winnerIds).toEqual(['p1']);
  });

  it('asks nothing in classic', () => {
    const g = createGame({ playerNames: ['A'], targetCards: 3, songs: many });
    expect(g.question).toBeUndefined();
    expect(placeCurrent(g, 0, 0).lastGuess?.bonus).toBeUndefined();
  });

  it('asks a new question for a skipped song', () => {
    const g = createGame({ playerNames: ['A'], targetCards: 3, songs: many, mode: 'bonus' });
    const s = skipSong(g);
    expect(s.current?.id).not.toBe(g.current?.id);
    const q = s.question!;
    const right = q.kind === 'artist' ? s.current!.artist : s.current!.title;
    expect(q.choices[q.answer]).toBe(right);
  });
});

describe('steal', () => {
  const many = Array.from({ length: 20 }, (_, i): Song => ({ id: `t${i}`, title: `T${i}`, artist: `A${i}`, year: 1950 + i * 3 }));
  /** A slot that is wrong for the current song on the current timeline. */
  const wrongSlot = (g: GameState) => {
    const tl = currentPlayer(g).timeline;
    for (let i = 0; i <= tl.length; i++) if (!isCorrectPlacement(tl, i, g.current!.year)) return i;
    return 99;
  };
  const rightSlot = (g: GameState) => {
    const tl = currentPlayer(g).timeline;
    for (let i = 0; i <= tl.length; i++) if (isCorrectPlacement(tl, i, g.current!.year)) return i;
    return 0;
  };

  it('gives a missed song to the next team, who then plays its own turn', () => {
    let g = createGame({ playerNames: ['A', 'B', 'C'], targetCards: 9, songs: many, mode: 'steal' });
    const song = g.current!;
    g = placeCurrent(g, wrongSlot(g));
    expect(g.lastGuess?.stealNext).toBe('p2');
    g = nextTurn(g);
    expect(g.stealing).toBe(true);
    expect(g.currentPlayerIndex).toBe(1);
    expect(g.current).toBe(song);
    g = placeCurrent(g, rightSlot(g));
    expect(g.lastGuess).toMatchObject({ steal: true, correct: true });
    expect(g.players[1].timeline).toContain(song);
    g = nextTurn(g);
    // B's own turn, with a new song.
    expect(g.currentPlayerIndex).toBe(1);
    expect(g.stealing).toBe(false);
    expect(g.current).not.toBe(song);
  });

  it('keeps the song secret, on phones and in the list of misses, until the steal is over', () => {
    const start = createGame({ playerNames: ['A', 'B', 'C'], targetCards: 9, songs: many, mode: 'steal' });
    const song = start.current!;
    // With its quotes: "T1" is also the start of "T12".
    const title = JSON.stringify(song.title);
    const missed = placeCurrent(start, wrongSlot(start));
    expect(missed.misses).toBeUndefined();
    expect(JSON.stringify(gameView(missed))).not.toContain(title);
    const stealing = nextTurn(missed);
    expect(JSON.stringify(gameView(stealing))).not.toContain(title);
    const stolen = placeCurrent(stealing, rightSlot(stealing));
    expect(stolen.misses).toEqual([{ song, playerIds: ['p1'] }]);
    expect(gameView(stolen)!.lastGuess!.song).toEqual(song);
    expect(placeCurrent(stealing, wrongSlot(stealing)).misses).toEqual([{ song, playerIds: ['p1', 'p2'] }]);
  });

  it('offers no steal of a missed steal', () => {
    let g = createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many, mode: 'steal' });
    g = nextTurn(placeCurrent(g, wrongSlot(g)));
    g = placeCurrent(g, wrongSlot(g));
    expect(g.lastGuess?.stealNext).toBeUndefined();
  });

  it('offers no steal in classic', () => {
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many });
    expect(placeCurrent(g, wrongSlot(g)).lastGuess?.stealNext).toBeUndefined();
  });

  describe('sudden death', () => {
    it('puts a team out on a miss and skips it', () => {
      let g = createGame({ playerNames: ['A', 'B', 'C'], targetCards: 9, songs: many, mode: 'sudden' });
      g = placeCurrent(g, wrongSlot(g));
      expect(g.players[0].out).toBe(true);
      expect(g.lastGuess?.eliminated).toBe(true);
      g = nextTurn(g); // B
      g = nextTurn(placeCurrent(g, rightSlot(g))); // C
      g = nextTurn(placeCurrent(g, rightSlot(g)));
      expect(currentPlayer(g).name).toBe('B'); // A is passed over
    });

    it('ends when one team is left', () => {
      let g = createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many, mode: 'sudden' });
      g = placeCurrent(g, wrongSlot(g));
      expect(g.winnerIds).toEqual(['p2']);
      expect(nextTurn(g).phase).toBe('finished');
    });
  });

  describe('power-ups', () => {
    const game = () => createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many, mode: 'powerups' });

    it('starts with a coin and earns one per right placement', () => {
      let g = game();
      expect(g.players.map((p) => p.coins)).toEqual([1, 1]);
      g = placeCurrent(g, rightSlot(g));
      expect(g.players[0].coins).toBe(2);
      expect(g.lastGuess?.coin).toBe(true);
    });

    it('pays for a hint, once a turn, and not without coins', () => {
      let g = applyPower(game(), 'hint');
      expect(g.powers?.hint).toBe(true);
      expect(g.players[0].coins).toBe(0);
      expect(applyPower(g, 'hint')).toBe(g);
      expect(applyPower(g, 'retry')).toBe(g);
    });

    it('gives a second try with retry', () => {
      let g = game();
      g = { ...g, players: g.players.map((p) => ({ ...p, coins: 5 })) };
      g = applyPower(g, 'retry');
      const wrong = wrongSlot(g);
      g = placeCurrent(g, wrong);
      expect(g.phase).toBe('guessing');
      expect(g.powers?.missedSlot).toBe(wrong);
      g = placeCurrent(g, wrong);
      expect(g.phase).toBe('revealed');
    });

    it('saves the second try for the new song when the missed one is skipped', () => {
      let g = game();
      g = applyPower({ ...g, players: g.players.map((p) => ({ ...p, coins: 5 })) }, 'retry');
      g = skipSong(placeCurrent(g, wrongSlot(g)));
      expect(g.powers).toEqual({ retry: true });
      g = placeCurrent(g, wrongSlot(g));
      expect(g.phase).toBe('guessing');
    });

    it('freezes another team, who misses one turn', () => {
      let g = createGame({ playerNames: ['A', 'B', 'C'], targetCards: 9, songs: many, mode: 'powerups' });
      g = { ...g, players: g.players.map((p) => ({ ...p, coins: 5 })) };
      expect(applyPower(g, 'freeze', 'p1')).toBe(g); // not yourself
      g = applyPower(g, 'freeze', 'p2');
      expect(g.players[1].frozen).toBe(true);
      expect(g.players[0].coins).toBe(3);
      g = nextTurn(placeCurrent(g, 0));
      expect(currentPlayer(g).name).toBe('C');
      expect(g.players[1].frozen).toBe(false);
      g = nextTurn(placeCurrent(g, 0));
      g = nextTurn(placeCurrent(g, 0));
      expect(currentPlayer(g).name).toBe('B');
    });

    it('grabs a card from another team, who keeps at least one', () => {
      let g = game();
      g = { ...g, players: g.players.map((p) => ({ ...p, coins: 5 })) };
      expect(applyPower(g, 'grab', 'p2')).toBe(g); // B has one card
      const extra = many.find((x) => !g.players.some((p) => p.timeline.includes(x)))!;
      g = { ...g, players: g.players.map((p) => (p.id === 'p2' ? { ...p, timeline: insertSorted(p.timeline, extra) } : p)) };
      g = applyPower(g, 'grab', 'p2');
      expect(g.players[0].timeline).toHaveLength(2);
      expect(g.players[1].timeline).toHaveLength(1);
      expect(g.players[0].coins).toBe(2);
      // One attack a turn.
      expect(canUsePower(g, 'freeze')).toBe(false);
    });
  });
});

describe('decades, betting, speed and intro', () => {
  const many = Array.from({ length: 20 }, (_, i): Song => ({ id: `u${i}`, title: `U${i}`, artist: `B${i}`, year: 1950 + i * 3 }));
  const rightSlot = (g: GameState) => {
    const tl = currentPlayer(g).timeline;
    for (let i = 0; i <= tl.length; i++) if (isCorrectPlacement(tl, i, g.current!.year)) return i;
    return 0;
  };
  const wrongSlot = (g: GameState) => {
    const tl = currentPlayer(g).timeline;
    for (let i = 0; i <= tl.length; i++) if (!isCorrectPlacement(tl, i, g.current!.year)) return i;
    return 99;
  };
  const make = (mode: GameState['mode']) => createGame({ playerNames: ['A', 'B'], targetCards: 20, songs: many, mode });

  it('asks for the decade among four in a row', () => {
    for (const year of [1903, 1955, 1987, 2024]) {
      for (let i = 0; i < 10; i++) {
        const q = decadeQuestion(year, Math.random, 2026);
        expect(q.choices[q.answer]).toBe(String(Math.floor(year / 10) * 10));
        expect(q.choices.map(Number)).toEqual([0, 1, 2, 3].map((k) => Number(q.choices[0]) + 10 * k));
        expect(Number(q.choices[3])).toBeLessThanOrEqual(2020);
        expect(Number(q.choices[0])).toBeGreaterThanOrEqual(1900);
      }
    }
  });

  it('gives a star for the right decade', () => {
    let g = make('decades');
    expect(g.question?.kind).toBe('decade');
    g = placeCurrent(g, 0, g.question!.answer);
    expect(g.players[0].stars).toBe(1);
  });

  it('wins or loses the bet', () => {
    let g = setBet(make('betting'), 2);
    expect(setBet(g, 9).bet).toBe(3);
    g = placeCurrent(g, rightSlot(g));
    expect(g.players[0].stars).toBe(2);
    g = nextTurn(g);
    expect(g.bet).toBeUndefined();
    g = placeCurrent(setBet(g, 3), wrongSlot(g));
    expect(g.players[1].stars).toBe(-3);
    expect(g.lastGuess?.stars).toBe(-3);
  });

  it('gives a star for a fast right answer, and loses the turn when time runs out', () => {
    let g = startClock(make('speed'), 1000);
    expect(g.deadline).toBe(1000 + SPEED_MS);
    expect(startClock(g, 5000)).toBe(g);
    const fast = placeCurrent(g, rightSlot(g), null, 2000);
    expect(fast.lastGuess).toMatchObject({ fast: true, stars: 1 });
    const slow = placeCurrent(g, rightSlot(g), null, 1000 + SPEED_MS - 1000);
    expect(slow.lastGuess?.fast).toBeUndefined();
    expect(timeUp(g, 2000)).toBe(g);
    const late = timeUp(g, 1000 + SPEED_MS);
    expect(late.lastGuess).toMatchObject({ correct: false, timeout: true });
    expect(nextTurn(late).deadline).toBeUndefined();
  });

  it('gives fewer stars for a longer intro', () => {
    let g = make('intro');
    expect(clipMs(g)).toBe(2000);
    const short = placeCurrent(g, rightSlot(g));
    expect(short.players[0].stars).toBe(2);
    g = longerClip(longerClip(longerClip(g)));
    expect(clipMs(g)).toBe(10_000);
    expect(placeCurrent(g, rightSlot(g)).players[0].stars ?? 0).toBe(0);
  });
});

describe('shared', () => {
  const many = Array.from({ length: 20 }, (_, i): Song => ({ id: `u${i}`, title: `U${i}`, artist: `B${i}`, year: 1950 + i * 3 }));
  const slotFor = (g: GameState, id: string, right: boolean) => {
    const tl = g.players.find((p) => p.id === id)!.timeline;
    for (let i = 0; i <= tl.length; i++) if (isCorrectPlacement(tl, i, g.current!.year) === right) return i;
    return right ? 0 : 99;
  };
  const place = (g: GameState, id: string, right = true) => placeFor(g, id, slotFor(g, id, right));
  const start = (n: number, targetCards = 9, sameCard = false) =>
    createGame({ playerNames: ['A', 'B', 'C'].slice(0, n), targetCards, songs: many, mode: 'shared', sameCard });

  it('lets the teams lock in in any order, and reveals only when all have', () => {
    let g = start(3);
    const song = g.current!;
    expect(g.players.map((p) => canPlace(g, p.id))).toEqual([true, true, true]);
    g = place(g, 'p3');
    expect(g.phase).toBe('guessing');
    expect(lockedTeams(g)).toEqual(['p3']);
    expect(g.players.map((p) => canPlace(g, p.id))).toEqual([true, true, false]);
    g = place(g, 'p1');
    expect(g.current).toBe(song);
    g = place(g, 'p2', false);
    expect(g.phase).toBe('revealed');
    expect(g.lastGuess?.shared?.map((r) => r.correct)).toEqual([true, false, true]);
    expect(g.players.map((p) => p.timeline.includes(song))).toEqual([true, false, true]);
    expect(g.missed ?? []).not.toContain(song);
    expect(g.misses).toEqual([{ song, playerIds: ['p2'] }]);
  });

  it('keeps the first spot a team locked in', () => {
    const g = placeFor(start(2), 'p1', 0);
    expect(placeFor(g, 'p1', 1)).toBe(g);
    expect(placeCurrent(g, 1)).toBe(g);
  });

  it('tells a team the host did not wait for from the ones that locked in', () => {
    const g = placeFor(place(start(3), 'p1'), 'p2', -1);
    expect(lockedTeams(g)).toEqual(['p1', 'p2']);
    expect(gameView(g)).toMatchObject({ picked: ['p1', 'p2'], passed: ['p2'] });
  });

  it('goes on without a team that does not answer', () => {
    const g = placeFor(place(start(2), 'p1'), 'p2', -1);
    expect(g.phase).toBe('revealed');
    expect(g.lastGuess?.shared?.map((r) => r.correct)).toEqual([true, false]);
  });

  it('counts one round per song', () => {
    let g = place(place(start(2), 'p2'), 'p1');
    g = nextTurn(g);
    expect(g).toMatchObject({ phase: 'guessing', round: 2 });
    expect(lockedTeams(g)).toEqual([]);
  });

  it('can take turns, with a new team starting each song', () => {
    let g = createGame({ playerNames: ['A', 'B', 'C'], targetCards: 9, songs: many, mode: 'shared', takeTurns: true });
    const canNow = () => g.players.filter((p) => canPlace(g, p.id)).map((p) => p.id);
    expect(sharedTurn(g)).toBe('p1');
    expect(place(g, 'p2')).toBe(g);
    g = place(g, 'p1');
    expect(canNow()).toEqual(['p2']);
    g = nextTurn(place(place(g, 'p2'), 'p3'));
    expect(canNow()).toEqual(['p2']);
    g = place(g, 'p2');
    // A skipped song starts over with the team that started.
    expect(sharedTurn(skipSong(g))).toBe('p2');
    g = place(g, 'p3');
    expect(canNow()).toEqual(['p1']);
    g = place(g, 'p1');
    expect(g.phase).toBe('revealed');
    expect(sharedTurn(g)).toBeNull();
    expect(sharedTurn(start(2))).toBeNull();
  });

  it('gives every team the same starting card, or one each', () => {
    const same = start(3, 9, true);
    expect(new Set(same.players.map((p) => p.timeline[0].id)).size).toBe(1);
    expect(same.deck).toHaveLength(many.length - 2);
    expect([same.current, ...same.deck]).not.toContain(same.players[0].timeline[0]);
    expect(new Set(start(3).players.map((p) => p.timeline[0].id)).size).toBe(3);
  });

  it('keeps a song nobody placed right for later', () => {
    const g = start(2);
    expect(place(place(g, 'p1', false), 'p2', false).missed).toContain(g.current);
  });

  it('goes on at a tie until one team leads alone', () => {
    let g = place(place(start(2, 2), 'p1'), 'p2');
    expect(g).toMatchObject({ phase: 'revealed', winnerIds: [] });
    g = place(place(nextTurn(g), 'p1'), 'p2');
    expect(g).toMatchObject({ phase: 'revealed', winnerIds: [] });
    g = place(place(nextTurn(g), 'p1', false), 'p2');
    expect(g).toMatchObject({ phase: 'finished', winnerIds: ['p2'] });
  });

  it('starts a skipped song over for every team', () => {
    expect(lockedTeams(skipSong(place(start(2), 'p1')))).toEqual([]);
  });

  it('never shows phones the locked spots before the reveal', () => {
    const view = gameView(place(start(2), 'p1'))!;
    expect(view.picked).toEqual(['p1']);
    expect(JSON.stringify(view)).not.toContain('picks');
  });
});

describe('correctYear', () => {
  const game = () => createGame({ playerNames: ['A', 'B'], targetCards: 5, songs, rng: noShuffle });
  it('fixes the song playing while nobody has placed it', () => {
    const g = game();
    const id = g.current!.id;
    expect(correctYear(g, id, 1901).current!.year).toBe(1901);
  });
  it('fixes a song waiting in the deck', () => {
    const g = game();
    const id = g.deck[0].id;
    expect(correctYear(g, id, 1901).deck[0].year).toBe(1901);
  });
  it('leaves the song alone once it has been placed', () => {
    const g = placeCurrent(game(), 0);
    expect(correctYear(g, g.lastGuess!.song.id, 1901)).toBe(g);
  });
  it('leaves the song playing alone when a question about it is showing', () => {
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 5, songs, rng: noShuffle, mode: 'decades' });
    expect(correctYear(g, g.current!.id, 1901).current).toBe(g.current);
  });
  it('returns the same state when nothing changes', () => {
    const g = game();
    expect(correctYear(g, 'nope', 1901)).toBe(g);
  });
});

describe('buzz (name that song)', () => {
  const many = Array.from({ length: 20 }, (_, i): Song => ({ id: `z${i}`, title: `Z${i}`, artist: `C${i}`, year: 1950 + i * 3 }));
  const start = (target = 9) => createGame({ playerNames: ['A', 'B'], targetCards: target, songs: many, mode: 'buzz' });

  it('starts with no cards: every card is a song the team knew', () => {
    const g = start();
    expect(g.players.map((p) => p.timeline.length)).toEqual([0, 0]);
    expect(g.used).toEqual([songKeyOf(g.current!)]);
  });

  it('gives the song to the team that buzzed in first when the others judge it right', () => {
    let g = start();
    const song = g.current!;
    g = buzzIn(g, 'p2', '🦊 Anna');
    expect(g.buzzer).toEqual({ playerId: 'p2', by: '🦊 Anna' });
    // Only the first buzz counts.
    expect(buzzIn(g, 'p1')).toBe(g);
    expect(placeCurrent(g, 0)).toBe(g);
    g = judgeBuzz(g, true);
    expect(g.phase).toBe('revealed');
    expect(g.players[1].timeline).toEqual([song]);
    expect(scoreOf(g.players[1])).toBe(1);
    expect(g.lastGuess?.buzz).toEqual({ playerId: 'p2', by: '🦊 Anna', right: true, verdict: 0 });
    expect(g.buzzer).toBeUndefined();
    // A second verdict does nothing.
    expect(judgeBuzz(g, false)).toBe(g);
  });

  it('starts the clock for the answer at the buzz, and only with a time limit', () => {
    expect(buzzIn(start(), 'p1').deadline).toBeUndefined();
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many, mode: 'buzz', answerSeconds: 15 });
    expect(g.deadline).toBeUndefined();
    const buzzed = buzzIn(g, 'p1', undefined, 1000);
    expect(buzzed.deadline).toBe(16_000);
    // The others still judge after the time is out, and the next song starts without a clock.
    expect(judgeBuzz(buzzed, true).players[0].timeline).toHaveLength(1);
    expect(judgeBuzz(buzzed, true).deadline).toBeUndefined();
    expect(skipSong(buzzed).deadline).toBeUndefined();
    expect(buzzIn({ ...g, answerSeconds: 0 }, 'p1').deadline).toBeUndefined();
  });

  it('gives no point for a wrong answer or when nobody knows, and plays every song for everyone', () => {
    let g = start();
    const song = g.current!;
    g = judgeBuzz(g, true); // nobody buzzed yet: nothing to judge
    expect(g.phase).toBe('guessing');
    g = judgeBuzz(buzzIn(g, 'p1'), false);
    expect(g.players.map((p) => p.timeline.length)).toEqual([0, 0]);
    expect(g.lastGuess?.buzz).toEqual({ playerId: 'p1', right: false, verdict: 0 });
    expect(g.misses).toEqual([{ song, playerIds: ['p1'] }]);
    expect(g.missed).toEqual([song]);
    const round = g.round;
    g = nextTurn(g);
    expect(g.round).toBe(round + 1);
    expect(g.currentPlayerIndex).toBe(0);
    g = nobodyKnows(g);
    expect(g.phase).toBe('revealed');
    expect(g.lastGuess?.buzz).toEqual({ playerId: null, right: false });
    expect(g.lastGuess?.correct).toBe(false);
  });

  it('is won by the first team to know the target number of songs', () => {
    let g = start(2);
    for (let i = 0; i < 2; i++) g = nextTurn(judgeBuzz(buzzIn(g, 'p1'), true));
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p1']);
  });

  it('clears the buzz when the song is skipped, and keeps the year of a song being judged', () => {
    const g = buzzIn(start(), 'p1');
    expect(skipSong(g).buzzer).toBeUndefined();
    expect(correctYear(g, g.current!.id, 1900)).toBe(g);
  });

  it('only buzzes in mode buzz', () => {
    const g = createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many });
    expect(buzzIn(g, 'p1')).toBe(g);
    expect(nobodyKnows(g)).toBe(g);
  });
});

describe('minus points and changed verdicts (mode buzz)', () => {
  const many = Array.from({ length: 20 }, (_, i): Song => ({ id: `z${i}`, title: `Z${i}`, artist: `C${i}`, year: 1950 + i * 3 }));
  const start = (wrongCosts = true, targetCards = 9, songs = many) => createGame({ playerNames: ['A', 'B'], targetCards, songs, mode: 'buzz', wrongCosts });
  const answer = (g: GameState, id: string, right: boolean) => judgeBuzz(buzzIn(g, id), right);
  const scores = (g: GameState) => g.players.map(scoreOf);

  it('takes a point for a wrong answer only when asked to, also below zero', () => {
    expect(scores(answer(start(false), 'p1', false))).toEqual([0, 0]);
    const g = answer(start(), 'p1', false);
    expect(scores(g)).toEqual([-1, 0]);
    expect(g.lastGuess?.buzz?.minus).toBe(true);
    expect(scores(nobodyKnows(start()))).toEqual([0, 0]);
    expect(createGame({ playerNames: ['A', 'B'], targetCards: 9, songs: many, wrongCosts: true }).wrongCosts).toBeUndefined();
  });

  it('changes a verdict both ways, and back to exactly what it was', () => {
    const wrong = answer(start(), 'p1', false);
    const right = changeVerdict(wrong, 0, true);
    expect(scores(right)).toEqual([1, 0]);
    expect(right.lastGuess).toMatchObject({ correct: true, buzz: { playerId: 'p1', right: true } });
    expect(right.lastGuess?.buzz?.minus).toBeUndefined();
    expect(right.misses).toEqual([]);
    expect(right.missed).toEqual([]);
    expect(right.phase).toBe('revealed');
    const back = changeVerdict(right, 0, false);
    expect(scores(back)).toEqual([-1, 0]);
    expect(back.lastGuess).toEqual(wrong.lastGuess);
    expect(back.misses).toEqual(wrong.misses);
    expect(back.missed).toEqual(wrong.missed);
    expect(changeVerdict(back, 0, false)).toBe(back);
    expect(changeVerdict(back, 5, true)).toBe(back);
  });

  it('counts a verdict by the rule it was judged under', () => {
    const g = { ...answer(start(false), 'p1', false), wrongCosts: true };
    expect(scores(changeVerdict(changeVerdict(g, 0, true), 0, false))).toEqual([0, 0]);
  });

  it('changes an earlier song without touching the one playing', () => {
    let g = nextTurn(answer(start(), 'p1', false));
    g = buzzIn(g, 'p2');
    const fixed = changeVerdict(g, 0, true);
    expect(scores(fixed)).toEqual([1, 0]);
    expect(fixed.current).toBe(g.current);
    expect(fixed.buzzer).toEqual(g.buzzer);
    expect(fixed.lastGuess).toBeNull();
  });

  it('takes the game back to the answer when the win was a mistake', () => {
    let g = nextTurn(answer(start(true, 2), 'p1', true));
    g = answer(g, 'p1', true);
    expect(g.phase).toBe('finished');
    const back = changeVerdict(g, 1, false);
    expect(back).toMatchObject({ phase: 'revealed', winnerIds: [] });
    expect(scores(back)).toEqual([0, 0]);
    const next = nextTurn(back);
    expect(next.phase).toBe('guessing');
    expect(next.current?.id).toBe(g.deck[0].id);
  });

  it('ends the game when a changed verdict reaches the target, and can go back from that', () => {
    let g = nextTurn(answer(start(true, 2), 'p1', false));
    g = nextTurn(answer(g, 'p1', true));
    g = nextTurn(answer(g, 'p1', true));
    const playing = g.current!;
    const won = changeVerdict(g, 0, true);
    expect(won).toMatchObject({ phase: 'finished', winnerIds: ['p1'], current: null });
    const back = changeVerdict(won, 0, false);
    expect(back.phase).toBe('revealed');
    const next = nextTurn(back);
    expect(next.current).toEqual(playing);
    expect(next.used).toEqual(g.used);
  });

  it('stays finished when the songs had run out, with the winner counted again', () => {
    let g = answer(start(true, 9, many.slice(0, 3)), 'p1', true);
    for (let i = 0; i < 2; i++) g = nextTurn(answer(nextTurn(g), 'p1', true));
    expect(g).toMatchObject({ phase: 'finished', winnerIds: ['p1'] });
    for (let i = 0; i < 3; i++) g = changeVerdict(g, i, false);
    expect(g).toMatchObject({ phase: 'finished', winnerIds: ['p2'] });
  });
});

describe('where songs start', () => {
  const songs = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, title: `T${i}`, artist: 'A', year: 1960 + i * 5 }));

  it('starts at the beginning unless asked otherwise', () => {
    expect(startOf(createGame({ playerNames: ['A', 'B'], targetCards: 5, songs }))).toBe('beginning');
    expect(startOf(createGame({ playerNames: ['A', 'B'], targetCards: 5, songs, mode: 'buzz', start: 'middle' }))).toBe('middle');
    expect(startOf({ start: 'nonsense' as never })).toBe('beginning');
  });

  it('always starts the intro challenge at the beginning', () => {
    expect(startOf(createGame({ playerNames: ['A', 'B'], targetCards: 5, songs, mode: 'intro', start: 'random' }))).toBe('beginning');
    expect(startOf({ mode: 'intro', start: 'middle' })).toBe('beginning');
  });

  it('picks a spot that leaves at least 20 seconds to hear', () => {
    expect(startPositionMs('beginning', 200_000)).toBe(0);
    expect(startPositionMs('middle', 200_000)).toBe(100_000);
    expect(startPositionMs('middle', 0)).toBe(0);
    // A 30-second preview: halfway would leave 15 seconds.
    expect(startPositionMs('middle', 30_000)).toBe(10_000);
    expect(startPositionMs('middle', 15_000)).toBe(0);
    expect(startPositionMs('random', 200_000, 0)).toBe(30_000);
    expect(startPositionMs('random', 200_000, 1)).toBe(150_000);
    expect(startPositionMs('random', 200_000, 0.5)).toBe(90_000);
  });
});

describe('the mode picker', () => {
  it('has every game mode in exactly one group', () => {
    expect(MODE_GROUPS.flatMap((g) => g.modes).sort()).toEqual([...GAME_MODES].sort());
    expect(EXTRA_GROUPS.flatMap((g) => g.extras).sort()).toEqual([...EXTRAS].sort());
  });
});

describe('stealing while more songs are fetched', () => {
  it('goes ahead, since the steal is about the same song', () => {
    const songs = [1960, 1970, 1980].map((year) => ({ id: `s${year}`, title: `S${year}`, artist: 'A', year }));
    let g: GameState = { ...createGame({ playerNames: ['A', 'B'], targetCards: 10, songs, mode: 'steal' }), refill: {} as GameState['refill'] };
    expect(g.deck).toHaveLength(0);
    g = placeCurrent(g, g.current!.year < g.players[0].timeline[0].year ? 1 : 0);
    expect(waitingForSongs(g)).toBe(true);
    g = nextTurn(g);
    expect(g.stealing).toBe(true);
    expect(g.phase).toBe('guessing');
  });
});

describe('spreadSongs with a decade of hardly any songs', () => {
  it('draws it with the next decade, and keeps every song', () => {
    const from = (year: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${year}-${i}`, title: `T${year}-${i}`, artist: 'A', year }));
    const songs = [...from(1935, 5), ...from(1955, 400), ...from(1985, 800), ...from(2025, 5)];
    let seed = 1;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const order = spreadSongs(songs, rng);
    expect(new Set(order.map((s) => s.id)).size).toBe(songs.length);
    const early = order.slice(0, 100);
    expect(early.filter((s) => s.year === 1935 || s.year === 2025).length).toBeLessThan(10);
    expect(early.filter((s) => s.year === 1955).length).toBeGreaterThan(30);
  });
});

describe('resultFor', () => {
  const guess = { playerId: 'p1', song: song(1980), slot: 1, correct: true };
  it('is only for the team whose turn it was', () => {
    expect(resultFor(guess, 'p1')).toEqual({ correct: true, slot: 1 });
    expect(resultFor(guess, 'p2')).toBeNull();
    expect(resultFor(guess, undefined)).toBeNull();
  });
  it('gives each team its own result when all place the same song', () => {
    const shared = [
      { playerId: 'p1', slot: 1, correct: true },
      { playerId: 'p2', slot: 0, correct: false },
    ];
    expect(resultFor({ ...guess, shared }, 'p2')).toMatchObject({ correct: false, slot: 0 });
    expect(resultFor({ ...guess, shared }, 'p3')).toBeNull();
  });
  it('is only for the team that buzzed in', () => {
    const buzz = (playerId: string | null, right: boolean) => ({ ...guess, slot: -1, correct: right, buzz: { playerId, right } });
    expect(resultFor(buzz('p1', false), 'p1')).toMatchObject({ correct: false });
    expect(resultFor(buzz('p1', true), 'p2')).toBeNull();
    // Nobody buzzed: the guess still names the team in turn, but it is nobody's result.
    expect(resultFor(buzz(null, false), 'p1')).toBeNull();
  });
});

describe('standings', () => {
  const card = (id: string) => ({ id, title: id, artist: 'A', year: 2000 });
  const team = (id: string, cards: number, stars?: number) => ({ id, timeline: Array.from({ length: cards }, (_, i) => card(`${id}${i}`)), stars });
  const places = (list: ReturnType<typeof standings>) => list.map((s) => `${s.place}${s.player.id}`);

  it('puts the winners first and the rest by score, sharing places', () => {
    expect(places(standings([team('a', 4), team('b', 10), team('c', 6), team('d', 3, 3), team('e', 10)], ['b', 'e']))).toEqual(['1b', '1e', '3c', '3d', '5a']);
  });

  it('puts the last team left first, also with fewer cards', () => {
    expect(places(standings([team('a', 6), team('b', 2)], ['b']))).toEqual(['1b', '2a']);
  });
});

describe('spreadSongs: decades and genres take turns', () => {
  const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const many = (decade: number, n: number, genres?: string[]): Song[] =>
    Array.from({ length: n }, (_, i) => ({ ...song(decade + (i % 10), `${decade}-${genres?.join('+')}-${i}`), genres }));
  const decade = (s: Song) => Math.floor(s.year / 10) * 10;
  const DECADES = [1970, 1980, 1990, 2000];
  const list = DECADES.flatMap((d) => [...many(d, 200, ['pop']), ...many(d, 20, ['rock']), ...many(d, 20, ['jazz'])]);

  it('plays every decade once before any comes again, when none is recent', () => {
    const old = [1950, 1960, 1970, 1980];
    const order = spreadSongs(old.flatMap((d) => many(d, 50, ['pop'])), seeded(1));
    // At most the last decade of a round waits for the next one, so as not to play the same decade twice in a row.
    for (let i = 0; i < 40; i += 8) expect(new Set(order.slice(i, i + 8).map(decade)).size).toBe(4);
    for (const d of old) expect(order.slice(0, 40).filter((s) => decade(s) === d).length, String(d)).toBeGreaterThanOrEqual(9);
  });

  it('plays decades from 1995 on three times as often, never the same decade twice in a row', () => {
    const order = spreadSongs([1960, 1970, 1980, 2000, 2010, 2020].flatMap((d) => many(d, 100, ['pop'])), seeded(5)).slice(0, 90);
    const recent = order.filter((s) => s.year >= 1995).length;
    expect(recent).toBeGreaterThan(60);
    expect(recent).toBeLessThan(72);
    for (let i = 1; i < order.length; i++) expect(decade(order[i])).not.toBe(decade(order[i - 1]));
  });

  it('counts 1995–1999 as recent, and the early nineties not', () => {
    const order = spreadSongs([1970, 1980, 1990].flatMap((d) => many(d, 200, ['pop'])), seeded(6)).slice(0, 60);
    const nineties = order.filter((s) => decade(s) === 1990);
    expect(nineties.filter((s) => s.year >= 1995).length).toBeGreaterThan(nineties.length / 2);
  });

  it('plays every genre equally often, however many songs it has', () => {
    const order = spreadSongs(list, seeded(2)).slice(0, 30);
    for (const g of ['pop', 'rock', 'jazz']) {
      const n = order.filter((s) => s.genres?.includes(g)).length;
      expect(Math.abs(n - 10), g).toBeLessThanOrEqual(1);
    }
  });

  it('plays new years before it repeats one', () => {
    const order = spreadSongs(many(1980, 100, ['pop']), seeded(3)).slice(0, 10);
    expect(new Set(order.map((s) => s.year)).size).toBe(10);
  });

  it('gives a genre with hardly any songs in the decade no turn of its own', () => {
    const songs = [...many(1980, 300, ['pop']), ...many(1980, 300, ['rock']), ...many(1980, 2, ['latin'])];
    let latin = 0;
    for (let i = 1; i <= 50; i++) latin += spreadSongs(songs, seeded(i)).slice(0, 10).filter((s) => s.genres?.includes('latin')).length;
    expect(latin).toBeLessThan(10);
  });

  it('plays songs with no known genre as often as their share', () => {
    const songs = [...many(1980, 100), ...many(1980, 50, ['pop']), ...many(1980, 50, ['rock'])];
    const unknown = spreadSongs(songs, seeded(4)).slice(0, 60).filter((s) => !s.genres).length;
    expect(unknown).toBeGreaterThan(20);
    expect(unknown).toBeLessThan(40);
  });

  it('goes on with the turns when songs are added during the game', () => {
    for (let i = 1; i <= 20; i++) {
      let g = createGame({ playerNames: ['A'], targetCards: 99, songs: list, order: 'decades', rng: seeded(i) });
      g = addSongs(g, many(1990, 30, ['pop']), undefined, seeded(i));
      const order = [...g.players[0].timeline, g.current!, ...g.deck.slice(0, 1)];
      // Three songs, three genres, and no decade twice in a row.
      expect(new Set(order.flatMap((s) => s.genres!)).size).toBe(3);
      expect(decade(order[2])).not.toBe(decade(order[1]));
    }
  });
});

describe('joining a running game of everyone for themselves', () => {
  const start = (more = {}) => createGame({ playerNames: ['Anna', 'Bo'], playerIds: ['a', 'b'], solo: true, targetCards: 5, songs, rng: noShuffle, ...more });

  it('gives the new player a card from the deck, last in the order', () => {
    const g = start();
    const next = addPlayer(g, 'c', 'Cia');
    expect(next.players.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(next.players[2].timeline).toHaveLength(1);
    expect(next.deck).toHaveLength(g.deck.length - 1);
    expect(next.used).toContain(songKeyOf(next.players[2].timeline[0]));
    expect(next.current).toBe(g.current);
  });
  it('starts with coins, or without a card, where the others did', () => {
    expect(addPlayer(start({ mode: 'powerups' }), 'c', 'Cia').players[2].coins).toBe(1);
    expect(addPlayer(start({ mode: 'buzz' }), 'c', 'Cia').players[2].timeline).toEqual([]);
  });
  it('waits for the new player on the song everyone places', () => {
    let g = addPlayer(placeFor(start({ mode: 'shared' }), 'a', 0), 'c', 'Cia');
    g = placeFor(g, 'b', 0);
    expect(g.phase).toBe('guessing');
    expect(placeFor(g, 'c', 0).phase).toBe('revealed');
  });
  it('does nothing for someone already in, a game with teams, or an empty deck', () => {
    const g = start();
    expect(addPlayer(g, 'a', 'Anna')).toBe(g);
    expect(canAddPlayer({ ...g, solo: undefined })).toBe(false);
    expect(canAddPlayer({ ...g, deck: [] })).toBe(false);
  });
});

describe('extras', () => {
  const many = Array.from({ length: 40 }, (_, i): Song => ({ id: `x${i}`, title: `X${i}`, artist: `D${i}`, year: 1950 + i }));
  const slotOf = (g: GameState, id: string, right: boolean) => {
    const tl = g.players.find((p) => p.id === id)!.timeline;
    for (let i = 0; i <= tl.length; i++) if (isCorrectPlacement(tl, i, g.current!.year) === right) return i;
    return 99;
  };
  const game = (mode: 'classic' | 'shared', extras: Extra[], n = 3, targetCards = 9) =>
    createGame({ playerNames: ['A', 'B', 'C'].slice(0, n), targetCards, songs: many, mode, extras });
  const turn = (g: GameState, right: boolean, pick: number | null = null) => placeCurrent(g, slotOf(g, currentPlayer(g).id, right), pick);
  const place = (g: GameState, id: string, right: boolean, pick: number | null = null) => placeFor(g, id, slotOf(g, id, right), pick);
  const starsOf = (g: GameState) => g.players.map((p) => p.stars ?? 0);

  /** A game on team `at`'s turn, where the teams have these scores. */
  const withScores = (g: GameState, scores: number[], at: number): GameState => ({
    ...g,
    currentPlayerIndex: at,
    players: g.players.map((p, i) => ({ ...p, stars: scores[i] - p.timeline.length })),
  });

  describe('the last round', () => {
    const four = (scores: number[], at: number, mode: GameState['mode'] = 'classic', extras: Extra[] = []) =>
      withScores(createGame({ playerNames: ['A', 'B', 'C', 'D'], targetCards: 10, songs: many, mode, extras }), scores, at);

    it('gives those after the first to reach the target their turn', () => {
      const g = turn(four([5, 9, 9, 5], 1), true);
      expect(g).toMatchObject({ phase: 'revealed', winnerIds: [] });
      // C misses, and D can't catch up.
      expect(turn(nextTurn(g), false)).toMatchObject({ phase: 'finished', winnerIds: ['p2'] });
    });

    it('goes on at a tie until someone leads alone when the round is over', () => {
      let g = nextTurn(turn(nextTurn(turn(four([9, 9, 9, 5], 1), true)), true));
      expect(currentPlayer(g).id).toBe('p4');
      g = turn(g, true);
      expect(g).toMatchObject({ phase: 'revealed', winnerIds: [] });
      g = turn(nextTurn(g), false);
      g = turn(nextTurn(g), true);
      expect(g.phase).toBe('revealed');
      expect(turn(nextTurn(g), false)).toMatchObject({ phase: 'finished', winnerIds: ['p2'] });
    });

    it('does not wait for those who had their turn, or who can’t catch up', () => {
      expect(turn(four([9, 9, 8, 8], 1), true)).toMatchObject({ phase: 'finished', winnerIds: ['p2'] });
      expect(turn(four([9, 9, 9, 9], 3), true)).toMatchObject({ phase: 'finished', winnerIds: ['p4'] });
    });

    it('counts what a turn can give in each mode', () => {
      const open = (score: number, mode: GameState['mode'], extras: Extra[] = []) => turn(four([5, 9, score, 1], 1, mode, extras), true).phase === 'revealed';
      expect([open(8, 'classic', ['bonus']), open(7, 'classic', ['bonus'])]).toEqual([true, false]);
      expect([open(6, 'classic', ['betting']), open(5, 'classic', ['betting'])]).toEqual([true, false]);
      // A guess within the clip's first seconds gives the leader two stars too: 12.
      expect([open(9, 'intro'), open(8, 'intro')]).toEqual([true, false]);
      expect([open(8, 'classic', ['steal']), open(7, 'classic', ['steal'])]).toEqual([true, false]);
    });

    it('marks the teams one point from winning', () => {
      expect(onePointAway(four([9, 8, 9, 5], 0))).toEqual(['p1', 'p3']);
      // At 10 against 9, one more point only makes it a tie.
      expect(onePointAway(four([10, 9, 8, 5], 1))).toEqual([]);
      expect(onePointAway(four([10, 10, 9, 5], 0))).toEqual(['p1', 'p2']);
    });

    it('waits for a team that can grab a card from the leader', () => {
      const rich = (coins: number) => {
        const g = four([5, 9, 8, 1], 1, 'classic', ['powerups']);
        return turn({ ...g, players: g.players.map((p, i) => (i === 2 ? { ...p, coins } : p)) }, true).phase;
      };
      expect(rich(3)).toBe('revealed');
      expect(rich(2)).toBe('finished');
    });

    it('lets the stealing team play its own turn before the game is decided', () => {
      // B reached the target, C missed, and D takes the song and plays its own turn.
      let g = turn(four([5, 9, 9, 8], 1, 'classic', ['steal']), true);
      g = turn(nextTurn(g), false);
      expect(g.lastGuess!.stealNext).toBe('p4');
      g = turn(nextTurn(g), true);
      expect(g).toMatchObject({ phase: 'revealed', winnerIds: [] });
      expect(turn(nextTurn(g), false)).toMatchObject({ phase: 'finished', winnerIds: ['p2'] });
    });
  });

  it('leaves out those the mode can’t have', () => {
    expect(game('shared', EXTRAS).extras).toEqual(['bonus', 'decades', 'betting', 'sudden']);
    expect(createGame({ playerNames: ['A'], targetCards: 5, songs: many, mode: 'buzz', extras: EXTRAS }).extras).toBeUndefined();
    expect(usesStars({ mode: 'buzz', extras: ['bonus'] })).toBe(false);
  });

  it('reads an extra saved as a mode, from before they could be combined', () => {
    expect(modeOf({ mode: 'steal' })).toBe('classic');
    expect(extrasOf({ mode: 'steal' })).toEqual(['steal']);
  });

  it('plays to the end with every combination', () => {
    for (const mode of ['classic', 'shared'] as const) {
      const all = EXTRAS_FOR[mode];
      for (let bits = 0; bits < 1 << all.length; bits++) {
        const extras = all.filter((_, i) => bits & (1 << i));
        let g = game(mode, extras, 3, 6);
        for (let i = 0; i < 2000 && g.phase !== 'finished'; i++) {
          if (g.phase === 'revealed') g = nextTurn(g);
          else if (mode === 'classic') {
            g = applyPower(setBet(g, i % 4), (['hint', 'retry', 'freeze', 'grab'] as const)[i % 4], g.players[i % 3].id);
            g = turn(g, i % 3 !== 0, i % 4);
          } else for (const p of teamsIn(g.players)) g = place(setBet(g, i % 4, p.id), p.id, (i + Number(p.id[1])) % 3 !== 0, i % 4);
        }
        expect(g.phase, `${mode} + ${extras.join(', ')}`).toBe('finished');
        expect(g.winnerIds.length).toBeGreaterThan(0);
      }
    }
  });

  it('asks one question a song, about the song or its decade, with both kinds on', () => {
    const kinds = new Set(Array.from({ length: 60 }, () => game('classic', ['bonus', 'decades']).question!.kind === 'decade'));
    expect(kinds).toEqual(new Set([true, false]));
  });

  it('keeps the answer and its star secret until a steal is over', () => {
    let g = game('classic', ['steal', 'decades']);
    g = turn(g, false, g.question!.answer);
    expect(g.lastGuess!.stealNext).toBe('p2');
    expect(g.lastGuess!.bonus).toBeUndefined();
    expect(starsOf(g)).toEqual([0, 0, 0]);
    g = nextTurn(g);
    // The stealing team isn't asked.
    expect(g.question ?? null).toBeNull();
    const stolen = turn(g, true);
    expect(stolen.lastGuess).toMatchObject({ steal: true, bonusBy: 'p1', bonus: { correct: true } });
    expect(starsOf(stolen)).toEqual([1, 0, 0]);
    expect(nextTurn(stolen).question).toBeTruthy();
    // Also when the song is skipped.
    expect(starsOf(skipSong(g))).toEqual([1, 0, 0]);
  });

  it('puts nobody out for a missed steal, and reveals the song that ends the game', () => {
    let g = nextTurn(turn(game('classic', ['steal', 'sudden']), false));
    expect(g.players[0].out).toBe(true);
    g = turn(g, false);
    expect(g.players[1].out).toBeUndefined();
    const last = turn(game('classic', ['steal', 'sudden'], 2), false);
    expect(last.winnerIds).toEqual(['p2']);
    expect(last.lastGuess!.stealNext).toBeUndefined();
  });

  it('lets a frozen team miss only one turn when a steal passes it', () => {
    let g = game('classic', ['steal', 'powerups']);
    g = { ...g, players: g.players.map((p, i) => (i === 1 ? { ...p, frozen: true } : p)) };
    g = nextTurn(turn(g, false));
    expect(g.currentPlayerIndex).toBe(2);
    expect(g.players[1].frozen).toBe(false);
  });

  it('sells no decade hint while the question is about the decade', () => {
    expect(canUsePower(game('classic', ['decades', 'powerups']), 'hint')).toBe(false);
    expect(canUsePower(game('classic', ['bonus', 'powerups']), 'hint')).toBe(true);
  });

  it('gives every team its own answer and bet on the same song', () => {
    let g = game('shared', ['decades', 'betting']);
    const { answer } = g.question!;
    g = setBet(setBet(g, 3, 'p1'), 2, 'p2');
    g = place(g, 'p1', true, answer);
    expect(setBet(g, 0, 'p1')).toBe(g);
    g = place(place(g, 'p2', false, answer), 'p3', true, (answer + 1) % 4);
    expect(starsOf(g)).toEqual([4, -1, 0]);
    expect(nextTurn(g).bets).toBeUndefined();
  });

  it('puts out the teams that were wrong on the same song, unless all were', () => {
    let g = game('shared', ['sudden']);
    g = place(place(place(g, 'p1', false), 'p2', false), 'p3', false);
    expect(g.lastGuess!.spared).toBe(true);
    expect(teamsIn(g.players)).toHaveLength(3);
    g = nextTurn(g);
    // The host doesn't wait for C, which only misses the song.
    g = placeFor(place(place(g, 'p1', false), 'p2', true), 'p3', -1);
    expect(teamsIn(g.players).map((p) => p.id)).toEqual(['p2', 'p3']);
    g = nextTurn(g);
    expect(canPlace(g, 'p1')).toBe(false);
    g = place(place(g, 'p2', true), 'p3', false);
    expect(g.phase).toBe('finished');
    expect(g.winnerIds).toEqual(['p2']);
  });
});

describe('spreadSongs: ready-made lists take turns', () => {
  const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const of = (name: string, n: number, lists?: string[], from = 1960): Song[] =>
    Array.from({ length: n }, (_, i) => ({ ...song(from + (i % 60), `${name}-${i}`), lists }));
  const songs = [...of('big', 300, ['big']), ...of('mid', 60, ['mid']), ...of('small', 30, ['small'])];
  const names = (order: Song[]) => order.map((s) => s.lists?.join('+'));

  it('plays every list once before any comes again, however many songs it has', () => {
    const order = names(spreadSongs(songs, seeded(1)));
    for (let i = 0; i < 30; i += 3) expect(order.slice(i, i + 3).sort()).toEqual(['big', 'mid', 'small']);
  });

  it('keeps every song once, also one that is in two lists', () => {
    const both = [...songs, ...of('both', 20, ['big', 'small'])];
    const order = spreadSongs(both, seeded(2));
    expect(order.map((s) => s.id).sort()).toEqual(both.map((s) => s.id).sort());
  });

  it('changes decade between songs, and plays new years first', () => {
    const order = spreadSongs(songs, seeded(3)).slice(0, 30);
    for (let i = 1; i < order.length; i++) expect(Math.floor(order[i].year / 10)).not.toBe(Math.floor(order[i - 1].year / 10));
    expect(new Set(order.map((s) => s.year)).size).toBeGreaterThan(25);
  });

  it('plays 7 of 10 songs from 1995 on', () => {
    let recent = 0;
    for (let i = 1; i <= 50; i++) recent += spreadSongs([...of('a', 240, ['a']), ...of('b', 120, ['b'])], seeded(i)).slice(0, 30).filter((s) => s.year >= 1995).length / 50;
    expect(recent).toBeGreaterThan(19);
    expect(recent).toBeLessThan(23);
  });

  it('plays songs in no list as often as their share', () => {
    const order = spreadSongs([...of('big', 100, ['big']), ...of('phone', 100)], seeded(4)).slice(0, 60);
    const phone = order.filter((s) => !s.lists).length;
    expect(phone).toBeGreaterThan(20);
    expect(phone).toBeLessThan(40);
  });

  it('goes on with the turns when songs are added during the game', () => {
    for (let i = 1; i <= 20; i++) {
      let g = createGame({ playerNames: ['A'], targetCards: 99, songs, order: 'decades', rng: seeded(i) });
      g = addSongs(g, of('big-late', 5, ['big']), undefined, seeded(i));
      expect(names([...g.players[0].timeline, g.current!, g.deck[0]]).sort()).toEqual(['big', 'mid', 'small']);
    }
  });
});
