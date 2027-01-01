/**
 * The streaming duel (game mode 'duel'): two songs against each other, and every team says which has
 * the most streams on Spotify, or views on YouTube. All answer at the same time, a right answer gives
 * a point, and the first to the target wins.
 *
 * Pure logic, like engine.ts. The numbers are in src/data/catalog/plays.json (see src/data/plays.ts).
 */
import { scoreOf, songKeyOf, spreadSongs, type GameState, type Player, type Rng, type Song } from './engine';

/** What is counted: streams on Spotify, or views of the music video on YouTube. */
export type Measure = 'spotify' | 'youtube';
export const MEASURES: readonly Measure[] = ['spotify', 'youtube'];

/** A song and how often it has been played. */
export type CountedSong = Song & { plays: number };

/** One of the two songs: the left (0) or the right (1). */
export type Side = 0 | 1;
export const isSide = (v: unknown): v is Side => v === 0 || v === 1;

export interface DuelResult {
  playerId: string;
  /** Null: no answer. */
  pick: Side | null;
  right: boolean;
}

/** A pair whose numbers have been shown. */
export interface PlayedPair {
  pair: [Song, Song];
  counts: [number, number];
}

export interface DuelState {
  measure: Measure;
  /** The day the numbers are from (2026-12-31). */
  asOf: string;
  pair: [Song, Song];
  /** How often each has been played. Never sent to phones before the reveal. */
  counts: [number, number];
  /** Answers given on the host's screen, by player id. As secret as votes. */
  here: Record<string, Side>;
  results: DuelResult[] | null;
  /** The pairs so far, oldest first, to hear again when the game is over. */
  played?: PlayedPair[];
}

/** What phones see. */
export interface DuelView {
  measure: Measure;
  asOf: string;
  pair: [Song, Song];
  counts: [number, number] | null;
  /** The teams that have answered on the host's screen. */
  here: string[];
  results: DuelResult[] | null;
  /** Every pair of the game, once it is over. */
  played?: PlayedPair[];
}

/** The winner has at least this many times the plays of the other: the numbers are some weeks old, and near ties are only luck. */
const LEAST_GAP = 1.15;
/** And preferably at most this many, or it is too easy. */
const MOST_GAP = 6;
/** So many songs ahead are looked through for a good opponent: the rest of the order stays as it was dealt. */
const LOOK_AHEAD = 60;
const MOST_PAIRS = 100;
/** With few songs they meet again, in new pairs, until there are this many. */
const ENOUGH_PAIRS = 40;
/** The fewest pairs worth starting a game with. */
export const LEAST_PAIRS = 5;

const gapOf = (a: CountedSong, b: CountedSong) => Math.max(a.plays, b.plays) / Math.min(a.plays, b.plays);

/** The songs in twos: no song twice before all have been in, never the same two again, and a gap that is fair to guess. */
export function makePairs(songs: readonly CountedSong[], rng: Rng = Math.random): [CountedSong, CountedSong][] {
  const pairs: [CountedSong, CountedSong][] = [];
  const met = new Set<string>();
  const names = (a: Song, b: Song) => [a.id, b.id].sort().join('|');
  const counted = songs.filter((s) => s.plays > 0);
  while (pairs.length < ENOUGH_PAIRS) {
    const before = pairs.length;
    const left = spreadSongs(counted, rng) as CountedSong[];
    while (left.length > 1 && pairs.length < MOST_PAIRS) {
      const a = left.shift()!;
      const fits = (b: CountedSong) => gapOf(a, b) >= LEAST_GAP && songKeyOf(a) !== songKeyOf(b) && !met.has(names(a, b));
      const near = left.slice(0, LOOK_AHEAD);
      let at = near.findIndex((b) => fits(b) && gapOf(a, b) <= MOST_GAP);
      // Nobody that close: the closest there is.
      if (at === -1) at = near.reduce((best, b, i) => (fits(b) && (best === -1 || gapOf(a, b) < gapOf(a, near[best])) ? i : best), -1);
      if (at === -1) continue;
      const [b] = left.splice(at, 1);
      met.add(names(a, b));
      pairs.push(rng() < 0.5 ? [a, b] : [b, a]);
    }
    if (pairs.length === before) break;
  }
  return pairs;
}

const plain = ({ plays: _, ...song }: CountedSong): Song => song;

/** The next two songs off the deck. */
function deal(deck: readonly Song[], rest: Pick<DuelState, 'measure' | 'asOf' | 'played'>): Pick<GameState, 'deck' | 'current' | 'duel'> {
  const [a, b] = deck as CountedSong[];
  return {
    deck: deck.slice(2),
    current: plain(a),
    duel: { ...rest, pair: [plain(a), plain(b)], counts: [a.plays, b.plays], here: {}, results: null },
  };
}

interface NewGame {
  players: readonly { id: string; name: string }[];
  songs: readonly CountedSong[];
  measure: Measure;
  asOf: string;
  targetCards: number;
  solo?: boolean;
  rng?: Rng;
}

/** Null when the songs are too few to pair up. */
export function createDuelGame({ players, songs, measure, asOf, targetCards, solo = false, rng = Math.random }: NewGame): GameState | null {
  const pairs = makePairs(songs, rng);
  if (pairs.length < LEAST_PAIRS) return null;
  return {
    mode: 'duel',
    ...(solo ? { solo } : {}),
    players: players.map(({ id, name }): Player => ({ id, name, timeline: [] })),
    currentPlayerIndex: 0,
    phase: 'guessing',
    targetCards,
    lastGuess: null,
    winnerIds: [],
    round: 1,
    // The deck is the pairs, one after another.
    ...deal(pairs.flat(), { measure, asOf }),
  };
}

export const isDueling = (state: Pick<GameState, 'phase' | 'duel'>): boolean => state.phase === 'guessing' && !!state.duel;

/** An answer for a team without a phone, on the host's screen. */
export function duelHere(state: GameState, playerId: string, side: Side): GameState {
  if (!isDueling(state) || !state.players.some((p) => p.id === playerId)) return state;
  return { ...state, duel: { ...state.duel!, here: { ...state.duel!.here, [playerId]: side } } };
}

/** The side with the most plays. */
export const biggerSide = (counts: readonly [number, number]): Side => (counts[1] > counts[0] ? 1 : 0);

const inTheLead = <P extends Player>(players: readonly P[]): P[] => {
  const most = Math.max(...players.map(scoreOf));
  return players.filter((p) => scoreOf(p) === most);
};

/** Who leads once the target is reached. One alone has won; at a tie the game goes on until someone leads alone. */
export const duelLeaders = ({ players, targetCards }: Pick<GameState, 'players' | 'targetCards'>): Player[] =>
  inTheLead(players).filter((p) => scoreOf(p) >= targetCards);

/** All have answered: the numbers, and a point to every team that was right. Does nothing when the game has moved on from `round`. */
export function revealDuel(state: GameState, round: number, picks: Record<string, Side | null>): GameState {
  if (!isDueling(state) || state.round !== round) return state;
  const bigger = biggerSide(state.duel!.counts);
  const { pair, counts, played = [] } = state.duel!;
  const results = state.players.map(({ id }): DuelResult => ({ playerId: id, pick: picks[id] ?? null, right: picks[id] === bigger }));
  const players = state.players.map((p, i) => (results[i].right ? { ...p, stars: (p.stars ?? 0) + 1 } : p));
  const leaders = duelLeaders({ players, targetCards: state.targetCards });
  return {
    ...state,
    phase: 'revealed',
    players,
    // Shown after the numbers: see nextDuel.
    winnerIds: leaders.length === 1 ? [leaders[0].id] : [],
    duel: { ...state.duel!, results, played: [...played, { pair, counts }] },
  };
}

/** On from the numbers: to the next two songs, or the final standings when someone has won or the songs are used up. */
export function nextDuel(state: GameState): GameState {
  if (!state.duel || state.phase !== 'revealed') return state;
  if (state.winnerIds.length || state.deck.length < 2) {
    // Only when there are no more pairs is a tie shared.
    return { ...state, phase: 'finished', current: null, winnerIds: inTheLead(state.players).map((p) => p.id) };
  }
  const { measure, asOf, played } = state.duel;
  return { ...state, phase: 'guessing', round: state.round + 1, ...deal(state.deck, { measure, asOf, played }) };
}

export function duelView({ phase, duel }: Pick<GameState, 'phase' | 'duel'>): DuelView | null {
  if (!duel) return null;
  return { measure: duel.measure, asOf: duel.asOf, pair: duel.pair, counts: phase === 'guessing' ? null : duel.counts, here: Object.keys(duel.here), results: duel.results, ...(phase === 'finished' ? { played: duel.played } : {}) };
}

/** How long the numbers count up on the big screen. The phones wait for it, or they would give the answer away. */
export const COUNT_MS = 3200;
