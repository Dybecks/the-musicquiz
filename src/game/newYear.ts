/**
 * The New Year quiz: the biggest songs in Sweden in 2026, month by month.
 * Each month plays three songs in mixed order, and every team says which was number 1, 2
 * and 3 that month. When all have locked in, the next song starts, and after the third the
 * month's list is revealed. After December the team with the most points wins.
 *
 * Pure logic, like engine.ts. The songs are in src/data/newYear2026.ts.
 */
import { shuffle, type GameState, type Player, type Rng, type Song } from './engine';

export const SONGS_A_MONTH = 3;

/** Points for having the month's number 1, 2 and 3 in the right place, and for all three. */
export const PLACE_POINTS = [2, 1, 1] as const;
export const ALL_RIGHT_BONUS = 1;
/** December counts double, so the game is open to the end. */
export const FINAL_FACTOR = 2;

/** One month's songs: number 1 first in the song list, in the order they play here. */
export interface MonthSongs {
  /** 1 to 12. */
  month: number;
  /** In the order they play. */
  songs: Song[];
  /** Each song's place that month, 1 to 3, in the same order. Never sent to phones before the reveal. */
  places: number[];
  /** How many times each was streamed that month, in the same order (null: not known). As secret as the places. */
  streams?: (number | null)[];
}

export interface MonthResult {
  playerId: string;
  /** The places the team gave the songs, in the order they played (0: none). */
  answer: number[];
  points: number;
}

/** What a team without a phone has answered on the host's screen. */
export interface HereAnswer {
  code: number;
  locked: boolean;
}

export interface NewYearState {
  months: MonthSongs[];
  /** Which of the months is on. */
  at: number;
  /** The song of the month that plays, 0 to 2. */
  step: number;
  /** The welcome, before the host starts the year. */
  welcome: boolean;
  /** Answers given on the host's screen, by player id. */
  here: Record<string, HereAnswer>;
  points: Record<string, number>;
  /** The month just revealed. */
  results: MonthResult[] | null;
}

/** What phones see: only the songs that have played, and their places once revealed. */
export interface NewYearView {
  welcome: boolean;
  /** 1 to 12. */
  month: number;
  months: number;
  step: number;
  songs: Song[];
  places: number[] | null;
  /** The month's order is by streams on Spotify, not by places on Sverigetopplistan. Shown with the question. */
  byStreams: boolean;
  /** Streams that month for each of the songs, with the places. */
  streams: (number | null)[] | null;
  points: Record<string, number>;
  results: MonthResult[] | null;
}

/* ---------------- Answers ----------------
 * An answer is one number, so it travels as a member's vote like in every other mode: a digit
 * in base 4 for each song, in the order they play, with its place (0 for none yet).
 */

const BASE = SONGS_A_MONTH + 1;

export const answerCode = (answer: readonly number[]): number => answer.reduce((code, place, i) => code + place * BASE ** i, 0);

/** The places in an answer, one for each song. */
export const answerPlaces = (code: number | null | undefined): number[] =>
  Array.from({ length: SONGS_A_MONTH }, (_, i) => Math.floor((code ?? 0) / BASE ** i) % BASE);

/** An answer phones may send while song `step` plays: each place once, and only for songs that have played. */
export function isAnswer(code: unknown, step: number): code is number {
  if (typeof code !== 'number' || !Number.isInteger(code) || code < 0 || code >= BASE ** SONGS_A_MONTH) return false;
  const places = answerPlaces(code);
  const used = places.filter(Boolean);
  return new Set(used).size === used.length && places.every((place, i) => !place || i <= step);
}

/** Every song that has played has a place. */
export const answersAll = (code: number | null | undefined, step: number): boolean =>
  code !== null && code !== undefined && answerPlaces(code).every((place, i) => i > step || place > 0);

/** The answer with song `i` moved to `place`. A song already there takes over the old place, or the free one. */
export function withPlace(code: number | null | undefined, i: number, place: number): number {
  const places = answerPlaces(code);
  const other = places.indexOf(place);
  if (other === i) return answerCode(places);
  const from = places[i];
  places[i] = place;
  if (other !== -1) places[other] = from || [1, 2, 3].find((p) => !places.includes(p)) || 0;
  return answerCode(places);
}

/** With two songs placed, the last has only one place left: it goes there by itself. */
export function withLastPlace(code: number | null | undefined): number | null {
  if (code === null || code === undefined) return null;
  const places = answerPlaces(code);
  const empty = places.indexOf(0);
  if (places.filter((p) => !p).length !== 1) return code;
  places[empty] = [1, 2, 3].find((p) => !places.includes(p))!;
  return answerCode(places);
}

/**
 * What a team says together: the songs in order of the places its members gave them. When two
 * songs come out equal, the member who joined first decides.
 */
export function teamAnswer(codes: readonly (number | null | undefined)[]): number[] {
  const whole = codes.filter((c) => answersAll(c, SONGS_A_MONTH - 1)).map(answerPlaces);
  if (!whole.length) return Array<number>(SONGS_A_MONTH).fill(0);
  const sum = (i: number) => whole.reduce((n, places) => n + places[i], 0);
  const order = [0, 1, 2].sort((a, b) => sum(a) - sum(b) || whole[0][a] - whole[0][b]);
  return [0, 1, 2].map((i) => order.indexOf(i) + 1);
}

/* ---------------- The game ---------------- */

export const isFinalMonth = (ny: Pick<NewYearState, 'months' | 'at'>) => ny.at === ny.months.length - 1;

export function pointsFor(answer: readonly number[], places: readonly number[], double = false): number {
  const right = places.filter((place, i) => answer[i] === place);
  const points = right.reduce((n, place) => n + PLACE_POINTS[place - 1], 0) + (right.length === SONGS_A_MONTH ? ALL_RIGHT_BONUS : 0);
  return points * (double ? FINAL_FACTOR : 1);
}

interface NewGame {
  players: { id: string; name: string }[];
  /** The songs of each month, number 1 first. */
  chart: readonly { month: number; songs: readonly Song[]; streams?: readonly (number | null)[] }[];
  solo?: boolean;
  rng?: Rng;
}

export function createNewYearGame({ players, chart, solo = false, rng = Math.random }: NewGame): GameState {
  let before: string | undefined;
  const months = chart.map(({ month, songs, streams }) => {
    const mixed = shuffle(songs.map((song, i) => ({ song, place: i + 1, streams: streams?.[i] ?? null })), rng);
    // A song can be in two months in a row: not twice in a row, though.
    if (mixed[0].song.id === before) mixed.push(mixed.shift()!);
    before = mixed[mixed.length - 1].song.id;
    return { month, songs: mixed.map((s) => s.song), places: mixed.map((s) => s.place), streams: mixed.map((s) => s.streams) };
  });
  return {
    ...(solo ? { solo } : {}),
    players: players.map(({ id, name }): Player => ({ id, name, timeline: [] })),
    currentPlayerIndex: 0,
    deck: [],
    current: null,
    phase: 'guessing',
    targetCards: 0,
    lastGuess: null,
    winnerIds: [],
    round: 1,
    newYear: { months, at: 0, step: 0, welcome: true, here: {}, points: {}, results: null },
  };
}

const songNow = (ny: NewYearState): Song => ny.months[ny.at].songs[ny.step];

/** From the welcome to January. */
export function startYear(state: GameState): GameState {
  const ny = state.newYear;
  if (!ny?.welcome) return state;
  return { ...state, current: songNow(ny), newYear: { ...ny, welcome: false } };
}

/** The teams can answer now. */
export const isRanking = (state: Pick<GameState, 'phase' | 'newYear'>): boolean => state.phase === 'guessing' && !!state.newYear && !state.newYear.welcome;

/** An answer for a team without a phone, on the host's screen. */
export function answerHere(state: GameState, playerId: string, answer: HereAnswer): GameState {
  const ny = state.newYear;
  if (!ny || !isRanking(state) || !isAnswer(answer.code, ny.step)) return state;
  const locked = answer.locked && answersAll(answer.code, ny.step);
  return { ...state, newYear: { ...ny, here: { ...ny.here, [playerId]: { code: answer.code, locked } } } };
}

/**
 * All have locked in song `step`: on to the next, or after the third the month's list and the
 * points. `answers` are the teams' places for the songs, by player id. Does nothing when the
 * game has already moved on from that song.
 */
export function songDone(state: GameState, at: number, step: number, answers: Record<string, number[]>): GameState {
  const ny = state.newYear;
  if (!ny || !isRanking(state) || ny.at !== at || ny.step !== step) return state;
  if (step < SONGS_A_MONTH - 1) {
    const here = Object.fromEntries(
      Object.entries(ny.here).map(([id, a]) => [id, { code: step + 1 === SONGS_A_MONTH - 1 ? withLastPlace(a.code)! : a.code, locked: false }]),
    );
    const next = { ...ny, step: step + 1, here };
    return { ...state, current: songNow(next), newYear: next };
  }
  const { places } = ny.months[at];
  const results = state.players.map(({ id }): MonthResult => {
    const answer = answers[id] ?? [0, 0, 0];
    return { playerId: id, answer, points: pointsFor(answer, places, isFinalMonth(ny)) };
  });
  const points = Object.fromEntries(results.map((r) => [r.playerId, (ny.points[r.playerId] ?? 0) + r.points]));
  return { ...state, phase: 'revealed', newYear: { ...ny, results, points } };
}

/** From a month's list to the next month, or after the last to the winner. */
export function nextMonth(state: GameState): GameState {
  const ny = state.newYear;
  if (!ny || state.phase !== 'revealed') return state;
  if (isFinalMonth(ny)) {
    const most = Math.max(...state.players.map((p) => ny.points[p.id] ?? 0));
    return { ...state, phase: 'finished', current: null, winnerIds: state.players.filter((p) => (ny.points[p.id] ?? 0) === most).map((p) => p.id) };
  }
  const next: NewYearState = { ...ny, at: ny.at + 1, step: 0, here: {}, results: null };
  return { ...state, phase: 'guessing', round: state.round + 1, current: songNow(next), newYear: next };
}

/** The teams with the most points first. Teams with the same points share a place. */
export function newYearStandings<P extends Pick<Player, 'id'>>(players: readonly P[], points: Record<string, number>): { player: P; points: number; place: number }[] {
  const rows = players.map((player) => ({ player, points: points[player.id] ?? 0 })).sort((a, b) => b.points - a.points);
  return rows.map((r) => ({ ...r, place: rows.findIndex((x) => x.points === r.points) + 1 }));
}

/** The order the teams are presented in after a month: fewest points that month first, so the best comes last. */
export function presentationOrder(results: readonly MonthResult[], points: Record<string, number>): MonthResult[] {
  return [...results].sort((a, b) => a.points - b.points || (points[a.playerId] ?? 0) - (points[b.playerId] ?? 0));
}

/** The order at the very end: last place first, one team at a time, and then the winner or winners. */
export function finalOrder<P extends Pick<Player, 'id'>>(players: readonly P[], points: Record<string, number>): { player: P; points: number; place: number }[] {
  return newYearStandings(players, points)
    .filter((r) => r.place > 1)
    .reverse();
}

export function newYearView(state: Pick<GameState, 'phase' | 'newYear'>): NewYearView | null {
  const ny = state.newYear;
  if (!ny) return null;
  const { month, songs, places, streams } = ny.months[ny.at];
  const shown = state.phase !== 'guessing';
  return {
    welcome: ny.welcome,
    month,
    months: ny.months.length,
    step: ny.step,
    songs: ny.welcome ? [] : songs.slice(0, shown ? SONGS_A_MONTH : ny.step + 1),
    places: shown ? places : null,
    byStreams: !!streams?.some(Boolean),
    streams: (shown && streams) || null,
    points: ny.points,
    results: ny.results,
  };
}
