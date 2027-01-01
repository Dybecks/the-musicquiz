import { msg } from '../i18n';
import type { DuelState } from './duel';
import type { NewYearState } from './newYear';

/**
 * Pure game logic for the music timeline game. No React, no Spotify:
 * every function takes a state and returns a new one, so it is easy to test
 * and to persist in localStorage.
 */

export interface Song {
  id: string;
  title: string;
  artist: string;
  year: number;
  /** Optional Spotify track id; when missing the track is found via search. */
  spotifyId?: string;
  /** YouTube video id, for songs from a YouTube playlist (played with YouTube's player). */
  youtubeId?: string;
  /** The video shows the title or the cover the whole time (a lyric video, or a still picture): covered until the answer. */
  youtubeShowsTitle?: boolean;
  /** The film, show, game or musical the song is from, shown on the card. */
  from?: string;
  /** The genres the song can take a turn for (see spreadSongs). Missing when the game doesn't know. */
  genres?: string[];
  /** The chosen ready-made lists the song is in, which take turns instead of the genres (see spreadSongs). */
  lists?: string[];
}

export interface Player {
  id: string;
  name: string;
  /** Always sorted by year, oldest first. */
  timeline: Song[];
  /** Bonus points, from bonus questions for example (see usesStars). Count toward the target like cards. */
  stars?: number;
  /** Points lost for wrong answers (game mode 'buzz' with `wrongCosts`). The score can go below zero. */
  minus?: number;
  /** Coins to spend on power-ups (extra 'powerups'). */
  coins?: number;
  /** Frozen by another team: misses their next turn (extra 'powerups'). */
  frozen?: boolean;
  /** Out of the game after a wrong placement (extra 'sudden'). */
  out?: boolean;
}

/**
 * How the game is played:
 *  - 'classic': place the song on your timeline, first to the target number of cards wins;
 *  - 'shared': every team places the same song on its own timeline, all at the same time or (with
 *    `takeTurns`) one after another, starting with a new team each song. Nobody
 *    sees the others' spots until all have locked in, and every team that is right gets the card.
 *  - 'speed': 30 seconds to lock in from when the song starts; right with half the time left gives a star.
 *  - 'intro': only the first 2 seconds play; a right placement gives 2 stars, or fewer after asking for a longer clip.
 *  - 'buzz': no timelines to place on. Everyone listens, and the first to buzz in says the
 *    artist and title (or the film, show or game) out loud. The others judge whether it was
 *    right; a right answer gives the team the song as a point. See buzzIn and judgeBuzz.
 *  - 'duel': no timelines either. Two songs meet, and all say which has been played the most. See duel.ts.
 * Stars count toward the target like cards.
 * The New Year quiz is no mode: it has songs, screens and rules of its own (newYear.ts).
 */
export type GameMode = 'classic' | 'shared' | 'buzz' | 'intro' | 'speed' | 'duel';
export const GAME_MODES: GameMode[] = ['classic', 'shared', 'buzz', 'intro', 'speed', 'duel'];

/**
 * What the host can add to 'classic' and 'shared', as many as wanted (see EXTRAS_FOR):
 *  - 'bonus': a multiple-choice question about each song while it plays. A right answer gives a star.
 *  - 'decades': also guess the song's decade among four; a right guess gives a star.
 *    Together with 'bonus', each song asks one of the two.
 *  - 'betting': before locking in, bet 0–3 points: won with a right placement, lost with a wrong one.
 *  - 'steal': a song placed wrong goes to the next team, who can take it by placing it
 *    right on their own timeline; then they play their own turn.
 *  - 'powerups': a right placement earns a coin, and coins buy power-ups (see POWERS).
 *  - 'sudden': one wrong placement and the team is out; the last team left wins. A missed steal
 *    puts nobody out, and in mode 'shared' nobody goes out on a song that no team had right.
 */
export type Extra = 'bonus' | 'decades' | 'betting' | 'steal' | 'powerups' | 'sudden';
export const EXTRAS: Extra[] = ['bonus', 'decades', 'betting', 'steal', 'powerups', 'sudden'];

/** The extras each mode can have. In 'shared' there is no next team to steal, and no turn of one's own to use power-ups on. */
export const EXTRAS_FOR: Record<GameMode, readonly Extra[]> = {
  classic: EXTRAS,
  shared: ['bonus', 'decades', 'betting', 'sudden'],
  buzz: [],
  intro: [],
  speed: [],
  duel: [],
};

/** The modes by kind, in the order the host sees them. Every mode is in one group. */
export const MODE_GROUPS: { id: 'basics' | 'quick' | 'hits'; modes: GameMode[] }[] = [
  { id: 'basics', modes: ['classic', 'shared'] },
  { id: 'quick', modes: ['buzz', 'intro', 'speed'] },
  { id: 'hits', modes: ['duel'] },
];

/** Best with a big screen that everyone sees, such as a TV: the phones show only a part of what happens. */
export const BIG_SCREEN_MODES: readonly GameMode[] = ['shared', 'duel'];

/** The extras by kind, in the order the host sees them. */
export const EXTRA_GROUPS: { id: 'points' | 'rivals'; extras: Extra[] }[] = [
  { id: 'points', extras: ['bonus', 'decades', 'betting'] },
  { id: 'rivals', extras: ['steal', 'powerups', 'sudden'] },
];

/** A mode and its extras. Each extra used to be a mode of its own: saved games and older hosts still say so. */
export interface Rules {
  mode?: GameMode | Extra;
  extras?: Extra[];
}

const isExtra = (mode: unknown): mode is Extra => EXTRAS.includes(mode as Extra);

export const modeOf = ({ mode }: Rules): GameMode => (GAME_MODES.includes(mode as GameMode) ? (mode as GameMode) : 'classic');

/** The extras in this game: only those its mode can have. */
export const extrasOf = (rules: Rules): Extra[] => {
  const chosen = isExtra(rules.mode) ? [rules.mode] : Array.isArray(rules.extras) ? rules.extras : [];
  return EXTRAS_FOR[modeOf(rules)].filter((extra) => chosen.includes(extra));
};

export const hasExtra = (rules: Rules, extra: Extra): boolean => extrasOf(rules).includes(extra);

/** A multiple-choice question comes with the songs. */
export const asksQuestion = (rules: Rules) => hasExtra(rules, 'bonus') || hasExtra(rules, 'decades');
/** Where in each song playback starts: at the beginning, around the middle, or at a random spot. */
export type SongStart = 'beginning' | 'middle' | 'random';
export const SONG_STARTS: SongStart[] = ['beginning', 'middle', 'random'];

/** Where songs start in this game. Mode 'intro' is about the intro, so it always starts at the beginning. */
export const startOf = (state: Pick<GameState, 'mode' | 'start'>): SongStart =>
  modeOf(state) === 'intro' || !state.start || !SONG_STARTS.includes(state.start) ? 'beginning' : state.start;

/** At least this much of the song is left to hear after a start past the beginning. */
const START_LEAVES_MS = 20_000;

/**
 * Where to start a song `durationMs` long. `roll` (0 to 1) picks the spot for
 * 'random', between 15% and 75% into the song. Never so late that less than
 * 20 seconds are left; 0 for songs too short for that.
 */
export function startPositionMs(start: SongStart, durationMs: number, roll = Math.random()): number {
  if (start === 'beginning' || !(durationMs > 0)) return 0;
  const fraction = start === 'middle' ? 0.5 : 0.15 + 0.6 * Math.min(1, Math.max(0, roll));
  return Math.round(Math.max(0, Math.min(durationMs * fraction, durationMs - START_LEAVES_MS)));
}

/** Stars count toward the target besides cards. */
export const usesStars = (rules: Rules) => asksQuestion(rules) || hasExtra(rules, 'betting') || modeOf(rules) === 'speed' || modeOf(rules) === 'intro';

/** The most a team can bet in extra 'betting'. */
export const MAX_BET = 3;
/** The choices of time to say the answer after a buzz, in seconds (mode 'buzz'); 0 is no limit. */
export const ANSWER_SECONDS: readonly number[] = [5, 10, 15, 20, 30, 0];

/** Time to lock in, in mode 'speed'. */
export const SPEED_MS = 30_000;
/** How long the clip plays in mode 'intro', shortest first, and the stars a right placement gives with each. */
export const CLIPS_MS = [2_000, 5_000, 10_000];
export const CLIP_STARS = [2, 1, 0];

/**
 * What coins buy in extra 'powerups', on your own turn before locking in:
 *  - 'hint': shows the song's decade;
 *  - 'retry': a second try if this placement is wrong;
 *  - 'freeze': another team misses its next turn;
 *  - 'grab': take a random card from another team's timeline (they keep at least one).
 */
export type Power = 'hint' | 'retry' | 'freeze' | 'grab';
export const POWERS: Power[] = ['hint', 'retry', 'freeze', 'grab'];
export const POWER_COST: Record<Power, number> = { hint: 1, retry: 2, freeze: 2, grab: 3 };
/** Powers aimed at another team. */
export const isAttack = (power: Power) => power === 'freeze' || power === 'grab';
/** Coins every team starts with in extra 'powerups'. */
export const START_COINS = 1;

/** Power-ups used in the current turn. */
export interface TurnPowers {
  /** The decade of the song is shown. */
  hint?: boolean;
  /** A wrong placement gets one more try. */
  retry?: boolean;
  /** The second try is under way: the first went into this slot. */
  missedSlot?: number;
  /** An attack was used (one per turn). */
  attacked?: boolean;
}

/** What a bonus question asks: who performs the song, its title, or the film/show/game/musical it is from. */
export type QuestionKind = 'artist' | 'title' | 'from' | 'decade';

export interface BonusQuestion {
  kind: QuestionKind;
  /** Four (or at least two) different answers to choose from. */
  choices: string[];
  /** Index of the right one in `choices`. Never sent to phones before the reveal. */
  answer: number;
}

/** How the team answered the bonus question, kept with the reveal. */
export interface BonusResult {
  question: BonusQuestion;
  /** The chosen answer, or null when the team didn't choose one. */
  pick: number | null;
  correct: boolean;
}

export type Phase = 'guessing' | 'revealed' | 'finished';

export interface LastGuess {
  playerId: string;
  song: Song;
  slot: number;
  correct: boolean;
  /** The bonus question for this song and how it was answered (extras 'bonus' and 'decades'). */
  bonus?: BonusResult;
  /** The team that answered it, when it isn't `playerId`: after a steal, the team that missed the song. */
  bonusBy?: string;
  /** This was a steal of a song another team missed (extra 'steal'). */
  steal?: boolean;
  /** Placed wrong: the next team gets to steal it (extra 'steal'). */
  stealNext?: string;
  /** The team is out of the game (extra 'sudden'). */
  eliminated?: boolean;
  /** A coin was earned (extra 'powerups'). */
  coin?: boolean;
  /** Stars won (or lost, below zero) with this guess, besides a bonus question (extra 'betting', modes 'speed' and 'intro'). */
  stars?: number;
  /** The bet that was placed (extra 'betting'). */
  bet?: number;
  /** Locked in with half the time or more left (mode 'speed'). */
  fast?: boolean;
  /** The time ran out (mode 'speed'). */
  timeout?: boolean;
  /** How every team placed the song, in team order (mode 'shared'). */
  shared?: SharedResult[];
  /** Nobody had the song right, so nobody is out (mode 'shared' with extra 'sudden'). */
  spared?: boolean;
  /** Who buzzed in first and whether they were right (mode 'buzz'). */
  buzz?: BuzzResult;
}

/**
 * How one team did on the revealed song. Null when it had no go at it: another
 * team's turn, or another team (or nobody) buzzed in. `slot` is -1 without a spot.
 */
export function resultFor(guess: LastGuess, teamId: string | null | undefined): { correct: boolean; slot: number } | null {
  if (!teamId) return null;
  if (guess.shared) return guess.shared.find((r) => r.playerId === teamId) ?? null;
  if (guess.buzz && guess.buzz.playerId === null) return null;
  return guess.playerId === teamId ? { correct: guess.correct, slot: guess.slot } : null;
}

/** The song was missed and is up for stealing (extra 'steal'): which song it was stays secret until the steal is over. */
export const isSecret = (guess: Pick<LastGuess, 'stealNext'> | null | undefined): boolean => !!guess?.stealNext;

/** The team that buzzed in first on the current song (mode 'buzz'). */
export interface Buzzer {
  playerId: string;
  /** Who on the team buzzed, as shown on their phone ("🦊 Anna"); missing when tapped on the host's screen. */
  by?: string;
}

/** How a song in mode 'buzz' ended: `playerId` null when nobody knew it. */
export interface BuzzResult {
  playerId: string | null;
  by?: string;
  right: boolean;
  /** The wrong answer cost a point. */
  minus?: boolean;
  /** Which of the game's `verdicts` this is. */
  verdict?: number;
}

/** The verdict on one answer (mode 'buzz'), kept so the host can change it afterwards: see changeVerdict. */
export interface Verdict {
  song: Song;
  playerId: string;
  by?: string;
  right: boolean;
  /** A wrong answer cost a point when this was judged, so it does if the verdict is changed to wrong too. */
  costs?: boolean;
}

/** A song placed wrong, and the teams that placed it wrong. */
export interface Miss {
  song: Song;
  playerIds: string[];
}

/** One team's placement of the song everyone played (mode 'shared'). */
export interface SharedResult {
  playerId: string;
  slot: number;
  correct: boolean;
  /** The bonus question and the team's answer. */
  bonus?: BonusResult;
  /** The bet that was placed (extra 'betting'). */
  bet?: number;
  /** The team is out of the game (extra 'sudden'). */
  eliminated?: boolean;
}

export interface GameState {
  players: Player[];
  currentPlayerIndex: number;
  deck: Song[];
  current: Song | null;
  phase: Phase;
  targetCards: number;
  lastGuess: LastGuess | null;
  winnerIds: string[];
  round: number;
  /**
   * Where more songs come from when the deck runs low (a list fetched a few
   * songs at a time). Opaque to the engine; missing means the deck is all there is.
   */
  refill?: unknown;
  /** Songs already dealt (as `songKey`s), so songs fetched later don't repeat them. */
  used?: string[];
  /**
   * Songs placed wrong and on nobody's timeline. When the deck runs out and
   * the list has no more songs to fetch, they are shuffled back in, so the
   * game goes on until a team reaches the target.
   */
  missed?: Song[];
  /** Every song placed wrong so far and by which teams, oldest first. Never cleared during a game. */
  misses?: Miss[];
  /** Everyone for themselves: each player is one person, not a team. */
  solo?: boolean;
  /** Missing in games saved before there were modes: 'classic'. See modeOf. */
  mode?: GameMode | Extra;
  /** What is added to the mode. See extrasOf. */
  extras?: Extra[];
  /** Where songs start playing; missing: 'beginning'. See startOf. */
  start?: SongStart;
  /** The bonus question about `current`, in extra 'bonus' (null when no good one could be made). */
  question?: BonusQuestion | null;
  /** The current player is trying to steal the song the previous team missed (extra 'steal'). */
  stealing?: boolean;
  /** The team that missed the song now up for stealing, listed in `misses` once the steal is over (extra 'steal'). */
  missedBy?: string;
  /** That team's answer to the bonus question, kept secret (with its star) until the steal is over. */
  heldBonus?: { playerId: string; result: BonusResult };
  /** Power-ups used this turn (extra 'powerups'). */
  powers?: TurnPowers;
  /** The bet for this turn (extra 'betting'). */
  bet?: number;
  /** The teams' bets on the current song, by player id (mode 'shared' with extra 'betting'). */
  bets?: Record<string, number>;
  /** The locked-in teams' answers to the bonus question, by player id (mode 'shared'). Never sent to phones. */
  answers?: Record<string, number | null>;
  /** Seconds the team that buzzed in has to say its answer (mode 'buzz'); missing or 0: no limit. */
  answerSeconds?: number;
  /** A wrong answer costs the team a point (mode 'buzz'). */
  wrongCosts?: boolean;
  /** Every verdict so far, oldest first (mode 'buzz'). */
  verdicts?: Verdict[];
  /**
   * When the time runs out, as Date.now() on the host: to lock in (mode 'speed', missing until the
   * song starts), or to say the answer after a buzz (mode 'buzz', missing without a limit).
   */
  deadline?: number;
  /** Which clip length (index into CLIPS_MS) is playing (mode 'intro'). */
  clip?: number;
  /** Mode 'shared': the teams place the song one after another, instead of all at once. */
  takeTurns?: boolean;
  /** The spots the teams locked in for the current song, by player id (mode 'shared'). Never sent to phones. */
  picks?: Record<string, number>;
  /** The team that buzzed in first and now gives its answer, waiting for the others' verdict (mode 'buzz'). */
  buzzer?: Buzzer;
  /** The background the chosen music brings (components/backdrop/music.ts). Only for the eye. */
  backdrop?: string;
  /** Set when this is the New Year quiz, which is played with newYear.ts instead of the rules here. */
  newYear?: NewYearState;
  /** The two songs that meet (mode 'duel'), played with duel.ts instead of the rules here. */
  duel?: DuelState;
}

/** What a new turn starts without. */
const FRESH_TURN = { powers: undefined, bet: undefined, deadline: undefined, clip: undefined, picks: undefined, bets: undefined, answers: undefined, buzzer: undefined } as const;

/** A player's score: cards on the timeline plus bonus stars, less the points lost for wrong answers. */
export const scoreOf = (p: Pick<Player, 'timeline' | 'stars' | 'minus'>) => p.timeline.length + (p.stars ?? 0) - (p.minus ?? 0);

/** Identifies a song across releases: same title and artist. */
export const songKeyOf = (s: Pick<Song, 'title' | 'artist'>) => `${s.title}|${s.artist}`.toLowerCase();

/** The songs that aren't in `seen` (see songKeyOf), each once. Adds them to it. */
export function unseenSongs(songs: readonly Song[], seen: Set<string>): Song[] {
  return songs.filter((s) => {
    const key = songKeyOf(s);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type Rng = () => number;

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Songs from this year on come up more often: about 7 of 10 songs. In ready-made
 * lists that share is drawn directly. Otherwise their decades get three turns for
 * every turn of an older one, which gives the same share from the 1950s until now,
 * and less when only a few of the years to choose from are recent.
 */
const RECENT_FROM = 1995;
const RECENT_SHARE = 0.7;
const RECENT_TURNS = 3;
const isRecent = (song: { year: number }) => song.year >= RECENT_FROM;

/** The decade of a year, as its first year, with 1995–1999 apart from the early nineties (see RECENT_FROM). */
const periodOf = (year: number) => (decadeOf(year) === decadeOf(RECENT_FROM) && year >= RECENT_FROM ? RECENT_FROM : decadeOf(year));

/** The songs of each decade (see periodOf), in the order they come. */
export function byPeriod<T extends { year: number }>(songs: readonly T[]): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const song of songs) {
    const period = periodOf(song.year);
    const group = groups.get(period);
    if (group) group.push(song);
    else groups.set(period, [song]);
  }
  return groups;
}

/** How many turns a group of songs gets: more when most of them are recent. */
const turnsOf = (group: readonly { year: number }[]): number =>
  group.filter(isRecent).length * 2 >= group.length ? RECENT_TURNS : 1;

/** Takes up to `want` songs out of `lists`, each from the end of a random list that has any left. Recent lists are more likely (see turnsOf). */
export function drawByTurns<T extends { year: number }>(lists: T[][], want: number, rng: Rng): T[] {
  const slots = lists.flatMap((list) => Array.from({ length: turnsOf(list) }, () => list));
  const out: T[] = [];
  while (out.length < want) {
    const left = slots.filter((list) => list.length > 0);
    if (left.length === 0) break;
    out.push(left[Math.min(left.length - 1, Math.floor(rng() * left.length))].pop()!);
  }
  return out;
}

/** A decade with less than this share of the songs isn't drawn on its own. */
const TINY_DECADE = 0.01;

/** Within a decade, a genre with fewer songs than this, or a smaller share of them, gets no turn of its own. */
const TINY_GENRE_SONGS = 8;
const TINY_GENRE = 0.01;

/** Within a list, a decade with fewer songs than this is put together with the one after. */
const TINY_LIST_DECADE = 8;

/** The songs by decade, oldest first. A decade with fewer than `enough` songs is put together with the one after. */
function decadeGroups(songs: readonly Song[], enough = songs.length * TINY_DECADE): Song[][] {
  const groups: Song[][] = [];
  let few: Song[] = [];
  for (const [, group] of [...byPeriod(songs)].sort(([a], [b]) => a - b)) {
    few = [...few, ...group];
    if (few.length < enough) continue;
    groups.push(few);
    few = [];
  }
  if (few.length) groups.push([...(groups.pop() ?? []), ...few]);
  return groups;
}

/** The songs of one decade, by the genres that take turns there. */
interface DecadeSongs {
  left: number;
  /** A song is in the list of each of its genres. */
  byGenre: Map<string, Song[]>;
  /** The songs with no genre that takes turns. */
  rest: Song[];
}

function decadeSongs(group: readonly Song[]): DecadeSongs {
  const byGenre = new Map<string, Song[]>();
  for (const s of group) for (const g of s.genres ?? []) byGenre.set(g, [...(byGenre.get(g) ?? []), s]);
  const enough = Math.max(TINY_GENRE_SONGS, group.length * TINY_GENRE);
  for (const [g, list] of byGenre) if (list.length < enough) byGenre.delete(g);
  return { left: group.length, byGenre, rest: group.filter((s) => !s.genres?.some((g) => byGenre.has(g))) };
}

function takeOut(song: Song, from: DecadeSongs): void {
  from.left--;
  for (const list of [from.rest, ...from.byGenre.values()]) {
    const at = list.indexOf(song);
    if (at >= 0) list.splice(at, 1);
  }
  for (const [g, list] of from.byGenre) if (list.length === 0) from.byGenre.delete(g);
}

/**
 * Orders songs so that decades and genres take turns (round robin), however
 * many songs each of them has:
 *  - in a round, every decade comes up once and those from 1995 on three times (see RECENT_FROM),
 *    in random order but never the same decade twice in a row;
 *  - within the decade, it is the genre heard longest ago that gets the turn;
 *  - of those songs, it is a random one from a year not heard yet, if there is one.
 * Big decades are used up last. Decades with hardly any of the songs are drawn
 * together with the one after: among thousands of songs, a handful from the
 * 1930s would come up all the time. For the same reason a genre with hardly any
 * songs in a decade gets no turn there. Its songs, and those with no known
 * genre, come up as often as their share of the decade.
 * `heard` is the songs already played, oldest first: the turns go on from there.
 * Songs from ready-made lists let the lists take turns instead (see spreadLists).
 */
export function spreadSongs(songs: readonly Song[], rng: Rng = Math.random, heard: readonly Song[] = []): Song[] {
  if (songs.some((s) => s.lists?.length)) return spreadLists(songs, rng, heard);
  const groups = decadeGroups(songs);
  const groupOf = new Map(groups.flatMap((group, i) => group.map((s) => [periodOf(s.year), i] as const)));
  const turns = groups.map(turnsOf);
  const decadesIn = groups.map((group) => new Set(group.map((s) => decadeOf(s.year))));
  const decades = groups.map((group) => decadeSongs(shuffle(group, rng)));

  /** When each genre was last heard, as the number of the song. */
  const genreHeard = new Map<string, number>();
  const lastHeard = (genre: string) => genreHeard.get(genre) ?? 0;
  const yearsHeard = new Set<number>();
  /** How many turns each group has left this round. */
  let turnsLeft = [...turns];
  let last: number | undefined;
  let count = 0;
  const hear = (song: Song) => {
    count++;
    yearsHeard.add(song.year);
    for (const g of song.genres ?? []) genreHeard.set(g, count);
    last = decadeOf(song.year);
    const group = groupOf.get(periodOf(song.year));
    if (group === undefined) return;
    if (turnsLeft[group] === 0) turnsLeft = [...turns];
    turnsLeft[group]--;
  };
  heard.forEach(hear);

  const out: Song[] = [];
  while (out.length < songs.length) {
    const left = decades.map((_, i) => i).filter((i) => decades[i].left > 0);
    const others = left.filter((i) => last === undefined || !decadesIn[i].has(last));
    const canPlay = others.length ? others : left;
    if (canPlay.every((i) => turnsLeft[i] === 0)) turnsLeft = [...turns];
    const [next] = shuffle(canPlay.flatMap((i) => Array.from({ length: turnsLeft[i] }, () => i)), rng);
    const decade = decades[next];
    let from = decade.rest;
    if (rng() * decade.left >= decade.rest.length) {
      const [genre] = shuffle([...decade.byGenre.keys()], rng).sort((a, b) => lastHeard(a) - lastHeard(b));
      from = decade.byGenre.get(genre)!;
    }
    // The lists are shuffled, so the first song is a random one.
    const song = from.find((s) => !yearsHeard.has(s.year)) ?? from[0];
    takeOut(song, decade);
    out.push(song);
    hear(song);
  }
  return out;
}

/**
 * Orders songs from ready-made lists so that the lists take turns, however many
 * songs each of them has: the list heard longest ago gets the turn. In it, 7
 * of 10 songs are from 1995 on (see RECENT_FROM), and a decade is more likely
 * the longer ago it was heard. It is never the decade just heard, if there is
 * another. The song is a random one from a year not heard yet, if there is one. Songs in no
 * list, such as those sent from phones, come up as often as their share.
 */
function spreadLists(songs: readonly Song[], rng: Rng, heard: readonly Song[]): Song[] {
  const names = [...new Set(songs.flatMap((s) => s.lists ?? []))];
  // Recent and older songs are never in the same group.
  const decadesOf = (list: readonly Song[]) =>
    [list.filter(isRecent), list.filter((s) => !isRecent(s))].flatMap((part) => decadeGroups(part, TINY_LIST_DECADE)).map((group) => shuffle(group, rng));
  const lists = new Map(names.map((name) => [name, decadesOf(songs.filter((s) => s.lists?.includes(name)))] as const));
  const unlisted = songs.filter((s) => !s.lists?.length);
  let rest = decadesOf(unlisted);
  let restLeft = unlisted.length;

  /** When each list and each decade was last heard, as the number of the song. */
  const listHeard = new Map<string, number>();
  const decadeHeard = new Map<number, number>();
  const yearsHeard = new Set<number>();
  let count = 0;
  const hear = (song: Song) => {
    count++;
    for (const name of song.lists ?? []) listHeard.set(name, count);
    decadeHeard.set(decadeOf(song.year), count);
    yearsHeard.add(song.year);
  };
  heard.forEach(hear);
  const lastList = (name: string) => listHeard.get(name) ?? 0;
  /** How many songs ago the group's decade was heard; 0 for the one just heard. */
  const waitOf = (group: readonly Song[]) => count - Math.max(...group.map((s) => decadeHeard.get(decadeOf(s.year)) ?? -1));

  const out: Song[] = [];
  while (out.length < songs.length) {
    let from = rest;
    if (rng() * (songs.length - out.length) >= restLeft) {
      const [name] = shuffle([...lists.keys()], rng).sort((a, b) => lastList(a) - lastList(b));
      from = lists.get(name)!;
    } else restLeft--;
    // The decade just heard has no chance, unless it is the only one.
    const others = from.filter((group) => waitOf(group) > 0);
    const canPlay = others.length ? others : from;
    const recent = rng() < RECENT_SHARE;
    const inShare = canPlay.filter((group) => isRecent(group[0]) === recent);
    const choices = inShare.length ? inShare : canPlay;
    let at = rng() * choices.reduce((sum, group) => sum + waitOf(group), 0);
    const group = choices.find((g) => (at -= waitOf(g)) < 0) ?? choices[0];
    // The groups are shuffled, so the first song is a random one.
    const song = group.find((s) => !yearsHeard.has(s.year)) ?? group[0];
    out.push(song);
    hear(song);
    // A song can be in several of the lists.
    const without = (groups: Song[][]) => groups.map((g) => g.filter((s) => s !== song)).filter((g) => g.length > 0);
    rest = without(rest);
    for (const [name, groups] of lists) {
      const left = without(groups);
      if (left.length) lists.set(name, left);
      else lists.delete(name);
    }
  }
  return out;
}

/** How many wrong answers a bonus question has, at most and at least. */
const DECOYS = 3;
const MIN_DECOYS = 2;

const valueOf = (song: Song, kind: QuestionKind): string | undefined =>
  kind === 'artist' ? song.artist : kind === 'title' ? song.title : song.from;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Wrong answers for `song`: values from other songs, preferring songs from
 * years close to it, so the choices sound plausible together.
 */
function decoysFor(song: Song, kind: QuestionKind, pool: readonly Song[], rng: Rng): string[] {
  const right = valueOf(song, kind);
  if (!right) return [];
  const candidates = shuffle(pool, rng)
    .filter((s) => s.id !== song.id && (kind !== 'artist' || !same(s.artist, song.artist)))
    .map((s) => ({ value: valueOf(s, kind), gap: Math.abs(s.year - song.year) + rng() * 8 }))
    .filter((c): c is { value: string; gap: number } => !!c.value && !same(c.value, right))
    .sort((a, b) => a.gap - b.gap);
  const out: string[] = [];
  for (const c of candidates) {
    if (out.some((v) => same(v, c.value))) continue;
    out.push(c.value);
    if (out.length === DECOYS) break;
  }
  return out;
}

/**
 * A multiple-choice question about `song`, with wrong answers taken from the
 * other songs in `pool`: where a soundtrack song is from when it has that,
 * otherwise who performs it or what it is called. Null when the pool hasn't
 * enough different answers.
 */
export function makeQuestion(song: Song, pool: readonly Song[], rng: Rng = Math.random): BonusQuestion | null {
  const kinds: QuestionKind[] = rng() < 0.5 ? ['artist', 'title'] : ['title', 'artist'];
  if (song.from) kinds.unshift('from');
  for (const kind of kinds) {
    const right = valueOf(song, kind);
    const decoys = decoysFor(song, kind, pool, rng);
    if (!right || decoys.length < MIN_DECOYS) continue;
    const choices = shuffle([right, ...decoys], rng);
    return { kind, choices, answer: choices.indexOf(right) };
  }
  return null;
}

/** Every song the game knows of right now, for the wrong answers of a bonus question. */
const knownSongs = (state: Pick<GameState, 'deck' | 'players' | 'current'>): Song[] => [
  ...state.deck,
  ...state.players.flatMap((p) => p.timeline),
  ...(state.current ? [state.current] : []),
];

/** The state with a fresh bonus question for its current song, when the game asks one. */
function withQuestion<S extends GameState>(state: S, rng: Rng = Math.random): S {
  // A song up for stealing asks nothing: the team that missed it has answered already.
  if (!asksQuestion(state) || state.stealing) return state;
  const song = state.current;
  const both = hasExtra(state, 'bonus') && hasExtra(state, 'decades');
  const decade = both ? rng() < 0.5 : hasExtra(state, 'decades');
  const question = !song ? null : decade ? decadeQuestion(song.year, rng) : makeQuestion(song, knownSongs(state), rng);
  return { ...state, question };
}

/** The decades a song can be from, oldest first. */
const FIRST_DECADE = 1900;

/**
 * Which decade is the song from: its own and three neighbouring decades
 * (choices are the decades' first years as text, "1980").
 */
export function decadeQuestion(year: number, rng: Rng = Math.random, thisYear = new Date().getFullYear()): BonusQuestion {
  const d = decadeOf(year);
  const last = Math.max(d, decadeOf(thisYear));
  const starts = [0, 1, 2, 3].map((k) => d - 10 * k).filter((start) => start >= FIRST_DECADE && start + 30 <= last);
  const start = starts.length ? starts[Math.min(starts.length - 1, Math.floor(rng() * starts.length))] : d;
  const choices = [0, 1, 2, 3].map((k) => String(start + 10 * k));
  return { kind: 'decade', choices, answer: choices.indexOf(String(d)) };
}

export interface NewGameOptions {
  playerNames: string[];
  /** Ids for the players, in the same order. Missing: p1, p2… */
  playerIds?: readonly string[];
  /** Everyone for themselves, without teams. */
  solo?: boolean;
  /** Missing: 'classic'. An extra here means 'classic' with that extra. */
  mode?: GameMode | Extra;
  /** Those the mode can't have are left out. */
  extras?: readonly Extra[];
  /** Where songs start playing. Missing: 'beginning'. */
  start?: SongStart;
  /** Mode 'shared': every team begins with the same card, instead of one each. */
  sameCard?: boolean;
  /** Mode 'shared': the teams place the song one after another, instead of all at once. */
  takeTurns?: boolean;
  /** Mode 'buzz': seconds to say the answer after a buzz. Missing or 0: no limit. */
  answerSeconds?: number;
  /** Mode 'buzz': a wrong answer costs a point. */
  wrongCosts?: boolean;
  targetCards: number;
  songs: readonly Song[];
  /** 'decades' lets decades and genres, or the chosen lists, take turns (see spreadSongs); 'random' (default) is a plain shuffle. */
  order?: 'random' | 'decades';
  rng?: Rng;
}

export function createGame({ playerNames, playerIds, solo = false, targetCards, songs, mode: rules = 'classic', extras: chosen = [], start = 'beginning', sameCard = false, takeTurns = false, answerSeconds = 0, wrongCosts = false, order = 'random', rng = Math.random }: NewGameOptions): GameState {
  const mode = modeOf({ mode: rules });
  const extras = extrasOf({ mode: rules, extras: [...chosen] });
  const names = playerNames.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) throw new Error(msg().setup.addPlayer);
  if (targetCards < 2) throw new Error(msg().errors.targetTooLow);
  if (songs.length < names.length + 1) throw new Error(msg().errors.notEnoughSongs);

  const deck = order === 'decades' ? spreadSongs(songs, rng) : shuffle(songs, rng);
  // Each player gets one face-up starting card. Try to give everyone a
  // different decade-ish start so the timelines don't all look the same.
  const players: Player[] = names.map((name, i) => ({
    id: playerIds?.[i] ?? `p${i + 1}`,
    name,
    timeline: [],
    ...(extras.includes('powerups') ? { coins: START_COINS } : {}),
  }));
  const together = mode === 'shared' && sameCard;
  if (together) {
    const first = deck.shift()!;
    for (const player of players) player.timeline = [first];
  }
  // Mode 'buzz' has no timelines to place on: every card is a song the team knew.
  for (const player of mode === 'buzz' || together ? [] : players) player.timeline = [takeStartCard(deck, players)];

  const current = deck.shift() ?? null;
  return withQuestion({
    mode,
    ...(extras.length ? { extras } : {}),
    ...(solo ? { solo } : {}),
    ...(takeTurns && mode === 'shared' ? { takeTurns } : {}),
    ...(answerSeconds && mode === 'buzz' ? { answerSeconds } : {}),
    ...(wrongCosts && mode === 'buzz' ? { wrongCosts } : {}),
    ...(start !== 'beginning' && mode !== 'intro' ? { start } : {}),
    players,
    currentPlayerIndex: 0,
    deck,
    current,
    phase: 'guessing',
    targetCards,
    lastGuess: null,
    winnerIds: [],
    round: 1,
    used: [...players.flatMap((p) => p.timeline.map(songKeyOf)), ...(current ? [songKeyOf(current)] : [])],
  }, rng);
}

/** Takes a starting card out of the deck: from a year nobody has yet, if there is one. */
function takeStartCard(deck: Song[], players: readonly Player[]): Song {
  const usedYears = new Set(players.flatMap((p) => p.timeline.map((s) => s.year)));
  const idx = deck.findIndex((s) => !usedYears.has(s.year));
  return deck.splice(Math.max(0, idx), 1)[0];
}

/** Whether someone can still join as a player of their own (everyone for themselves), with a card to start from. */
export const canAddPlayer = (state: GameState): boolean =>
  !!state.solo && state.phase !== 'finished' && !state.winnerIds.length && (modeOf(state) === 'buzz' || !!state.newYear || !!state.duel || state.deck.length > 0);

/** Someone joins a game of everyone for themselves after the start, last in the order. */
export function addPlayer(state: GameState, id: string, name: string): GameState {
  if (!canAddPlayer(state) || state.players.some((p) => p.id === id)) return state;
  const deck = state.deck.slice();
  const timeline = modeOf(state) === 'buzz' || state.newYear || state.duel ? [] : [takeStartCard(deck, state.players)];
  return {
    ...state,
    deck,
    used: [...(state.used ?? []), ...timeline.map(songKeyOf)],
    players: [...state.players, { id, name, timeline, ...(hasExtra(state, 'powerups') ? { coins: START_COINS } : {}) }],
  };
}

/**
 * A slot is an index into the gaps of the timeline: slot 0 is before the first
 * card, slot `timeline.length` is after the last. A placement is correct when
 * the song's year fits between its neighbours; equal years count as correct
 * on either side.
 */
export function isCorrectPlacement(timeline: readonly Song[], slot: number, year: number): boolean {
  if (slot < 0 || slot > timeline.length) return false;
  const before = timeline[slot - 1];
  const after = timeline[slot];
  if (before && year < before.year) return false;
  if (after && year > after.year) return false;
  return true;
}

/**
 * Whether a slot can be picked. The gap between two cards of the same year is
 * left out: a song of that year is right on either side of the pair anyway,
 * and any other year can never fit there.
 */
export function isOpenSlot(timeline: readonly Song[], slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot <= timeline.length && !isSameYearGap(timeline, slot);
}

function isSameYearGap(timeline: readonly Song[], slot: number): boolean {
  const before = timeline[slot - 1];
  const after = timeline[slot];
  return !!before && !!after && before.year === after.year;
}

export function insertSorted(timeline: readonly Song[], song: Song): Song[] {
  const out = timeline.slice();
  let i = out.findIndex((s) => s.year > song.year);
  if (i === -1) i = out.length;
  out.splice(i, 0, song);
  return out;
}

export function currentPlayer(state: GameState): Player {
  return state.players[state.currentPlayerIndex];
}

/**
 * Locks in the guess: `slot` on the timeline, and in extra 'bonus' `pick`,
 * the index of the chosen answer to the bonus question (null for none).
 */
export function placeCurrent(state: GameState, slot: number, pick: number | null = null, now: number = Date.now()): GameState {
  if (state.phase !== 'guessing' || !state.current) return state;
  // No turns in these: see placeFor and buzzIn.
  if (modeOf(state) === 'shared' || modeOf(state) === 'buzz') return state;
  const player = currentPlayer(state);
  // An out-of-range slot is a miss (time ran out); the same-year gap can't be picked.
  if (isSameYearGap(player.timeline, slot)) return state;
  const song = state.current;
  const correct = isCorrectPlacement(player.timeline, slot, song.year);
  const answered = answerTo(state, pick);
  const mode = modeOf(state);
  // A wrong placement with a second try bought: try again, nothing revealed yet.
  if (!correct && hasExtra(state, 'powerups') && state.powers?.retry && state.powers.missedSlot === undefined) {
    return { ...state, powers: { ...state.powers, missedSlot: slot } };
  }
  const coin = hasExtra(state, 'powerups') && correct;
  const eliminated = hasExtra(state, 'sudden') && !correct && !state.stealing;
  const fast = mode === 'speed' && correct && state.deadline !== undefined && state.deadline - now >= SPEED_MS / 2;
  const betting = hasExtra(state, 'betting');
  const bet = betting ? (state.bet ?? 0) : 0;
  const extra =
    betting
      ? correct
        ? bet
        : -bet
      : mode === 'speed'
        ? fast
          ? 1
          : 0
        : mode === 'intro' && correct
          ? (CLIP_STARS[clipOf(state)] ?? 0)
          : 0;
  const settle = (bonus?: LastGuess['bonus'], bonusBy = player.id) => state.players.map((p) => {
    if (bonus?.correct && p.id === bonusBy && p.id !== player.id) return withStars(p, 1);
    if (p.id !== player.id) return p;
    let next = correct ? { ...p, timeline: insertSorted(p.timeline, song) } : p;
    next = withStars(next, (bonus?.correct && bonusBy === p.id ? 1 : 0) + extra);
    if (coin) next = { ...next, coins: (p.coins ?? 0) + 1 };
    if (eliminated) next = { ...next, out: true };
    return next;
  });
  const held = state.stealing ? state.heldBonus : undefined;
  const unsettled = settle();
  const stealer = hasExtra(state, 'steal') && !correct && !state.stealing && !winnersOf(state, settle(answered)).length ? unsettled[nextIndex(state, unsettled).index] : null;
  const stealNext = stealer && stealer.id !== player.id ? stealer.id : undefined;
  // How the question went, and the star for it, would give the song away before the steal.
  const bonus = stealNext ? undefined : (held?.result ?? answered);
  const players = stealNext ? unsettled : settle(bonus, held?.playerId);
  // A song up for stealing is listed when the steal is over: the list shows its title and year.
  const missedBy = [...(state.stealing && state.missedBy ? [state.missedBy] : []), ...(correct ? [] : [player.id])];
  return {
    ...state,
    players,
    ...missesAfter(state, song, !correct, stealNext ? [] : missedBy),
    // With a steal to come nothing is decided, and the star held back may matter.
    ...(stealNext ? { winnerIds: [], phase: 'revealed' as const } : outcomeOf(state, players)),
    heldBonus: stealNext && answered ? { playerId: player.id, result: answered } : undefined,
    lastGuess: {
      playerId: player.id,
      song,
      slot,
      correct,
      ...(bonus ? { bonus } : {}),
      ...(bonus && held ? { bonusBy: held.playerId } : {}),
      ...(state.stealing ? { steal: true } : {}),
      ...(stealNext ? { stealNext } : {}),
      ...(eliminated ? { eliminated: true } : {}),
      ...(coin ? { coin: true } : {}),
      ...(extra ? { stars: extra } : {}),
      ...(fast ? { fast: true } : {}),
      ...(betting ? { bet } : {}),
    },
  };
}

/** How `pick` answers the bonus question about the current song; undefined when none is asked. */
function answerTo(state: GameState, pick: number | null): BonusResult | undefined {
  const question = asksQuestion(state) && !state.stealing ? state.question : null;
  if (!question) return undefined;
  const valid = pick !== null && pick >= 0 && pick < question.choices.length ? pick : null;
  return { question, pick: valid, correct: valid === question.answer };
}

const withStars = (p: Player, stars: number): Player => (stars ? { ...p, stars: (p.stars ?? 0) + stars } : p);

/** The teams still in the game. */
export const teamsIn = <P extends Pick<Player, 'out'>>(players: readonly P[]): P[] => players.filter((p) => !p.out);

/**
 * Mode 'shared' with turns: the team whose turn it is to place the song. The first that hasn't
 * locked in, counted from the team that starts this song (a new one each round). Null without turns.
 */
export function sharedTurn(state: Pick<GameState, 'mode' | 'phase' | 'takeTurns' | 'round' | 'players' | 'picks'>): string | null {
  if (modeOf(state) !== 'shared' || !state.takeTurns || state.phase !== 'guessing') return null;
  const n = state.players.length;
  for (let k = 0; k < n; k++) {
    const { id, out } = state.players[(state.round - 1 + k) % n];
    if (!out && state.picks?.[id] === undefined) return id;
  }
  return null;
}

/** The team may place the current song now: its turn, or in mode 'shared' without turns until it has locked in. */
export function canPlace(state: GameState, playerId: string | null | undefined): boolean {
  if (state.phase !== 'guessing' || !state.current || !playerId) return false;
  if (state.newYear || state.duel) return false;
  if (modeOf(state) === 'shared') {
    if (state.takeTurns) return sharedTurn(state) === playerId;
    return state.players.some((p) => p.id === playerId && !p.out) && state.picks?.[playerId] === undefined;
  }
  return modeOf(state) !== 'buzz' && currentPlayer(state).id === playerId;
}

/**
 * Mode 'shared': records one team's spot. The teams lock in whenever they are
 * ready, in any order, unless they take turns (`takeTurns`). When the last one does, every placement is revealed and
 * every team that was right gets the card.
 */
export function placeFor(state: GameState, playerId: string, slot: number, pick: number | null = null): GameState {
  if (modeOf(state) !== 'shared' || !canPlace(state, playerId)) return state;
  const song = state.current!;
  const me = state.players.find((p) => p.id === playerId)!;
  if (isSameYearGap(me.timeline, slot)) return state;
  const picks = { ...state.picks, [me.id]: slot };
  const answers = asksQuestion(state) ? { ...state.answers, [me.id]: pick } : undefined;
  const playing = teamsIn(state.players);
  if (playing.some((p) => picks[p.id] === undefined)) return { ...state, picks, answers };
  const betting = hasExtra(state, 'betting');
  const placed = playing.map((p) => {
    const at = picks[p.id] ?? -1;
    return { playerId: p.id, slot: at, correct: isCorrectPlacement(p.timeline, at, song.year) };
  });
  const anyRight = placed.some((r) => r.correct);
  const sudden = hasExtra(state, 'sudden');
  // Someone had it right, so that a team is always left. A team the host didn't wait for only misses the song.
  const goesOut = (r: SharedResult) => sudden && !r.correct && (state.players.length === 1 || (anyRight && r.slot >= 0));
  const results: SharedResult[] = placed.map((r) => {
    const bonus = answerTo(state, answers?.[r.playerId] ?? null);
    return {
      ...r,
      ...(bonus ? { bonus } : {}),
      // A team the host didn't wait for loses no bet either.
      ...(betting ? { bet: r.slot >= 0 ? (state.bets?.[r.playerId] ?? 0) : 0 } : {}),
      ...(goesOut(r) ? { eliminated: true } : {}),
    };
  });
  const players = state.players.map((p) => {
    const r = results.find((x) => x.playerId === p.id);
    if (!r) return p;
    const next = withStars(r.correct ? { ...p, timeline: insertSorted(p.timeline, song) } : p, (r.bonus?.correct ? 1 : 0) + (r.correct ? 1 : -1) * (r.bet ?? 0));
    return r.eliminated ? { ...next, out: true } : next;
  });
  const wrong = results.filter((r) => !r.correct).map((r) => r.playerId);
  return {
    ...state,
    players,
    ...missesAfter(state, song, !anyRight, wrong),
    picks,
    answers,
    ...outcomeOf(state, players),
    lastGuess: {
      playerId: me.id,
      song,
      slot,
      correct: results.find((r) => r.playerId === me.id)!.correct,
      shared: results,
      ...(sudden && !anyRight && state.players.length > 1 ? { spared: true } : {}),
    },
  };
}

/**
 * Mode 'buzz': `playerId`'s team buzzed in first. The song waits for the
 * others' verdict (judgeBuzz). Does nothing once someone has buzzed. With a time limit
 * the clock starts now; when it runs out every screen says so, and the others still
 * give the verdict, since the answer may have come just in time.
 */
export function buzzIn(state: GameState, playerId: string, by?: string, now: number = Date.now()): GameState {
  if (modeOf(state) !== 'buzz' || state.phase !== 'guessing' || !state.current || state.buzzer) return state;
  if (!state.players.some((p) => p.id === playerId)) return state;
  return { ...state, buzzer: { playerId, ...(by ? { by } : {}) }, deadline: state.answerSeconds ? now + state.answerSeconds * 1000 : undefined };
}

/**
 * Mode 'buzz': the others' verdict on the answer of the team that buzzed in. Right gives it the
 * song as a point; wrong costs it one when the game is played that way (`wrongCosts`).
 */
export function judgeBuzz(state: GameState, right: boolean): GameState {
  if (modeOf(state) !== 'buzz' || state.phase !== 'guessing' || !state.buzzer) return state;
  return revealBuzz(state, state.buzzer, right);
}

/** Mode 'buzz': nobody knows the song. It is revealed and nobody gets a point. */
export function nobodyKnows(state: GameState): GameState {
  if (modeOf(state) !== 'buzz' || state.phase !== 'guessing' || !state.current) return state;
  return revealBuzz(state, null, false);
}

function revealBuzz(state: GameState, buzzer: Buzzer | null, right: boolean): GameState {
  const song = state.current!;
  const scorer = right && buzzer ? buzzer.playerId : null;
  const verdict: Verdict | null = buzzer && { song, ...buzzer, right, ...(state.wrongCosts ? { costs: true } : {}) };
  const players = verdict ? state.players.map((p) => (p.id === verdict.playerId ? withVerdict(p, verdict) : p)) : state.players;
  return {
    ...state,
    players,
    ...(verdict ? { verdicts: [...(state.verdicts ?? []), verdict] } : {}),
    ...missesAfter(state, song, !scorer, buzzer && !right ? [buzzer.playerId] : []),
    buzzer: undefined,
    deadline: undefined,
    ...outcomeOf(state, players),
    lastGuess: verdict
      ? guessOf(verdict, state.verdicts?.length ?? 0)
      : { playerId: currentPlayer(state).id, song, slot: -1, correct: false, buzz: { playerId: null, right: false } },
  };
}

/** What the answer shows for a verdict, number `index` of the game's. */
const guessOf = ({ song, playerId, by, right, costs }: Verdict, index: number): LastGuess => ({
  playerId,
  song,
  slot: -1,
  correct: right,
  buzz: { playerId, ...(by ? { by } : {}), right, ...(costs && !right ? { minus: true } : {}), verdict: index },
});

/** The team with what a verdict on its answer gives: the song, or a point less. */
function withVerdict(p: Player, { song, right, costs }: Verdict): Player {
  if (right) return { ...p, timeline: insertSorted(p.timeline, song) };
  return costs ? { ...p, minus: (p.minus ?? 0) + 1 } : p;
}

/** The team as it was before a verdict on its answer. */
function withoutVerdict(p: Player, { song, right, costs }: Verdict): Player {
  if (right) {
    const at = p.timeline.findIndex((s) => s.id === song.id);
    return at < 0 ? p : { ...p, timeline: p.timeline.filter((_, i) => i !== at) };
  }
  return costs ? { ...p, minus: Math.max(0, (p.minus ?? 0) - 1) } : p;
}

/**
 * Mode 'buzz': the host changes a verdict that came out wrong, number `index` of the game's
 * `verdicts`, now or later in the game. The score is as if it had been judged so at once: a team
 * that reaches the target wins, and a win that no longer holds (or is now a tie) takes the game back to the answer.
 */
export function changeVerdict(state: GameState, index: number, right: boolean): GameState {
  const old = state.verdicts?.[index];
  if (modeOf(state) !== 'buzz' || !old || old.right === right) return state;
  const verdict: Verdict = { ...old, right };
  const { song, playerId } = verdict;
  const key = songKeyOf(song);
  const players = state.players.map((p) => (p.id === playerId ? withVerdict(withoutVerdict(p, old), verdict) : p));
  const next: GameState = {
    ...state,
    players,
    verdicts: state.verdicts!.map((v, i) => (i === index ? verdict : v)),
    lastGuess: state.lastGuess?.buzz?.verdict === index ? guessOf(verdict, index) : state.lastGuess,
    // The song is on a timeline now, so it isn't played again, or it has been missed after all.
    ...(right
      ? {
          misses: withoutLast(state.misses ?? [], (m) => m.song.id === song.id && m.playerIds.includes(playerId)),
          missed: (state.missed ?? []).filter((s) => songKeyOf(s) !== key),
          deck: state.deck.some((s) => songKeyOf(s) === key) ? state.deck.filter((s) => songKeyOf(s) !== key) : state.deck,
        }
      : missesAfter(state, song, true, [playerId])),
  };
  const winnerIds = winnersOf(next, players);
  if (state.phase === 'finished') {
    if (winnerIds.length) return { ...next, winnerIds };
    // The songs had run out: still the end, but maybe with another winner.
    if (!winnersOf(state, state.players).length) return finishByMostCards(next);
    return { ...next, winnerIds, phase: 'revealed', current: next.lastGuess?.song ?? null };
  }
  if (!winnerIds.length) return next;
  const won: GameState = { ...next, winnerIds, phase: 'finished', current: null, question: null, buzzer: undefined, deadline: undefined };
  if (state.phase !== 'guessing' || !state.current) return won;
  // Decided in the middle of another song. That one waits in the deck, and the result tells of the
  // song that decided it: that is what the game goes back to if this is changed once more.
  const playing = songKeyOf(state.current);
  return { ...won, deck: [state.current, ...next.deck], used: state.used?.filter((k) => k !== playing), lastGuess: guessOf(verdict, index) };
}

/** The list without the last item that fits. */
function withoutLast<T>(items: readonly T[], fits: (item: T) => boolean): T[] {
  const at = items.map(fits).lastIndexOf(true);
  return items.filter((_, i) => i !== at);
}

/** What a reveal adds to the lists of missed songs: `nobody` got it, and these teams had it wrong. */
const missesAfter = (state: GameState, song: Song, nobody: boolean, playerIds: string[]): Pick<GameState, 'missed' | 'misses'> => ({
  ...(nobody ? { missed: [...(state.missed ?? []), song] } : {}),
  ...(playerIds.length ? { misses: [...(state.misses ?? []), { song, playerIds }] } : {}),
});

/**
 * What a placement leads to: the answer, or straight to the final standings when it decides the game.
 * `lastGuess` stays, so the result can still show the last song.
 */
function outcomeOf(state: GameState, players: Player[]): Pick<GameState, 'winnerIds' | 'phase'> & Partial<Pick<GameState, 'current' | 'question'>> {
  const winnerIds = winnersOf(state, players);
  return winnerIds.length ? { winnerIds, phase: 'finished', current: null, question: null } : { winnerIds, phase: 'revealed' };
}

/**
 * Who has won after a placement: the team alone in the lead with the target reached, once nobody
 * who still has a turn this round can catch up. At a tie the game goes on. Or (extra 'sudden') the last team left.
 */
function winnersOf(state: GameState, players: Player[]): string[] {
  const left = teamsIn(players);
  const leader = leadersAtTarget({ players, targetCards: state.targetCards });
  if (leader.length === 1 && !canBeCaught(state, players, leader[0])) return [leader[0].id];
  if (!hasExtra(state, 'sudden')) return [];
  if (players.length > 1 && left.length === 1) return [left[0].id];
  // Playing alone: the game ends with the first miss.
  if (left.length === 0) return players.map((p) => p.id);
  return [];
}

/** The teams with the highest score, once that has reached the target: several at a tie, none before that. */
export function leadersAtTarget<P extends Player>({ players, targetCards }: { players: readonly P[]; targetCards: number }): P[] {
  const left = teamsIn(players);
  const most = Math.max(...left.map(scoreOf));
  return most >= targetCards ? left.filter((p) => scoreOf(p) === most) : [];
}

/** The teams that one more point would put alone in the lead with the target reached, by player id. */
export function onePointAway({ players, targetCards }: { players: readonly Player[]; targetCards: number }): string[] {
  const left = teamsIn(players);
  return left
    .filter((p) => scoreOf(p) + 1 === Math.max(targetCards, ...left.filter((other) => other.id !== p.id).map((other) => scoreOf(other) + 1)))
    .map((p) => p.id);
}

/** The teams that still have a turn of their own this round. None in the modes where everyone plays every song. */
function stillToPlay(state: GameState, players: Player[]): Player[] {
  if (modeOf(state) === 'shared' || modeOf(state) === 'buzz') return [];
  // After a steal the stealing team plays its own turn.
  return players.slice(state.currentPlayerIndex + (state.stealing ? 0 : 1)).filter((p) => !p.out && !p.frozen);
}

/** Whether the rest of the round can still cost the leader the win, or leave it at a tie. */
function canBeCaught(state: GameState, players: Player[], leader: Player): boolean {
  const toPlay = stillToPlay(state, players).filter((p) => p.id !== leader.id);
  // A card grabbed from the leader. A stolen song gives one more coin to buy it with.
  const coinsToCome = hasExtra(state, 'steal') ? 1 : 0;
  const canGrab = (p: Player) => hasExtra(state, 'powerups') && (p.coins ?? 0) + coinsToCome >= POWER_COST.grab;
  const score = scoreOf(leader) - toPlay.filter(canGrab).length;
  if (score < state.targetCards) return true;
  return teamsIn(players).some((p) => p.id !== leader.id && scoreOf(p) + (toPlay.includes(p) ? mostInATurn(state) + (canGrab(p) ? 1 : 0) : 0) >= score);
}

/** The most points a team can get before its next turn is over, apart from grabbed cards. */
function mostInATurn(state: GameState): number {
  const song = 1 + (hasExtra(state, 'betting') ? MAX_BET : 0) + (modeOf(state) === 'speed' ? 1 : 0) + (modeOf(state) === 'intro' ? CLIP_STARS[0] : 0);
  return song * (hasExtra(state, 'steal') ? 2 : 1) + (asksQuestion(state) ? 1 : 0);
}

/**
 * Whose turn is after the current player's: teams that are out are passed
 * over, and a frozen team misses one turn (and thaws). Counts the rounds.
 */
function nextIndex(state: Pick<GameState, 'currentPlayerIndex' | 'round'>, players: Player[]): { index: number; round: number; players: Player[] } {
  let index = state.currentPlayerIndex;
  let round = state.round;
  let out = players;
  for (let i = 0; i < players.length * 2; i++) {
    index = (index + 1) % players.length;
    if (index === 0) round += 1;
    const p = out[index];
    if (p.out) continue;
    if (p.frozen) {
      out = out.map((x, j) => (j === index ? { ...x, frozen: false } : x));
      continue;
    }
    return { index, round, players: out };
  }
  // Nobody else can play: the current player goes again.
  return { index: state.currentPlayerIndex, round, players: out };
}

/**
 * Gives a song a better year (found after it was dealt, see
 * src/facts/yearCheck.ts): every copy waiting in the deck, and the song now
 * playing as long as nothing about it depends on the old year yet (no spot
 * locked in, no question asked about it, not a second try or a steal).
 */
export function correctYear(state: GameState, songId: string, year: number): GameState {
  const fix = (s: Song) => (s.id === songId && s.year !== year ? { ...s, year } : s);
  const deck = state.deck.some((s) => s.id === songId && s.year !== year) ? state.deck.map(fix) : state.deck;
  const current =
    state.current?.id === songId &&
    state.current.year !== year &&
    state.phase === 'guessing' &&
    !asksQuestion(state) &&
    !state.stealing &&
    state.powers?.missedSlot === undefined &&
    !state.buzzer &&
    Object.keys(state.picks ?? {}).length === 0
      ? fix(state.current)
      : state.current;
  return deck === state.deck && current === state.current ? state : { ...state, deck, current };
}

/** Move on after a reveal: the next player draws. */
export function nextTurn(state: GameState): GameState {
  if (state.phase !== 'revealed') return state;
  // Only a game saved before a win went straight to the result.
  if (state.winnerIds.length > 0) return { ...state, phase: 'finished', current: null, question: null };
  const steal = state.lastGuess?.stealNext;
  if (steal) {
    // The same song, for the next team to steal.
    // A frozen team passed over on the way has missed its turn.
    const next = nextIndex(state, state.players);
    return {
      ...state,
      players: next.players,
      currentPlayerIndex: next.index,
      round: next.round,
      question: undefined,
      phase: 'guessing',
      lastGuess: null,
      stealing: true,
      missedBy: state.lastGuess!.playerId,
      ...FRESH_TURN,
    };
  }
  // More songs are on the way: wait for them rather than end the game.
  if (waitingForSongs(state)) return state;
  // After a steal the stealing team plays its own turn.
  return drawFor(state, !state.stealing);
}

/** Puts the deck's next song in play, ending any steal. With no songs left at all, the game is finished. */
function drawSong(from: GameState): GameState {
  const state = withMissedBack(from);
  const [current, ...deck] = state.deck;
  // A steal that ends without a guess (the song was skipped): the star held back for its question is due.
  const held = state.stealing && state.phase === 'guessing' && state.heldBonus?.result.correct ? state.heldBonus.playerId : null;
  const players = held ? state.players.map((p) => (p.id === held ? withStars(p, 1) : p)) : state.players;
  if (!current) return finishByMostCards({ ...state, players });
  return { ...state, players, heldBonus: undefined, deck, current, used: [...(state.used ?? []), songKeyOf(current)], stealing: false, missedBy: undefined };
}

/** The next song, for the next player (or with `advance` false, the same one again). */
function drawFor(from: GameState, advance: boolean): GameState {
  const state = drawSong(from);
  if (state.phase === 'finished') return state;
  const next =
    modeOf(state) === 'buzz' || modeOf(state) === 'shared'
      ? // Everyone plays every song: no turns, just the next song.
        { index: state.currentPlayerIndex, round: state.round + 1, players: state.players }
      : advance
      ? nextIndex(state, state.players)
      : { index: state.currentPlayerIndex, round: state.round, players: state.players };
  return withQuestion({
    ...state,
    players: next.players,
    currentPlayerIndex: next.index,
    round: next.round,
    phase: 'guessing',
    lastGuess: null,
    ...FRESH_TURN,
  });
}

/**
 * Uses a power-up on the current player's turn (extra 'powerups'), paying its
 * cost in coins. `targetId` is the team an attack is aimed at. Does nothing
 * when it can't be used: too few coins, already used this turn, a bad target.
 */
export function applyPower(state: GameState, power: Power, targetId?: string, rng: Rng = Math.random): GameState {
  if (!hasExtra(state, 'powerups') || state.phase !== 'guessing' || !POWERS.includes(power)) return state;
  const me = currentPlayer(state);
  const cost = POWER_COST[power];
  const turn = state.powers ?? {};
  if ((me.coins ?? 0) < cost) return state;
  if (power === 'hint' && (turn.hint || !canHint(state))) return state;
  if (power === 'retry' && turn.retry) return state;
  if (isAttack(power) && turn.attacked) return state;
  const target = isAttack(power) ? state.players.find((p) => p.id === targetId && p.id !== me.id && !p.out) : undefined;
  if (isAttack(power) && !target) return state;
  if (power === 'freeze' && target!.frozen) return state;
  if (power === 'grab' && target!.timeline.length < 2) return state;

  let players = state.players.map((p) => (p.id === me.id ? { ...p, coins: (p.coins ?? 0) - cost } : p));
  if (power === 'freeze') players = players.map((p) => (p.id === target!.id ? { ...p, frozen: true } : p));
  if (power === 'grab') {
    const at = Math.min(target!.timeline.length - 1, Math.floor(rng() * target!.timeline.length));
    const card = target!.timeline[at];
    players = players.map((p) =>
      p.id === target!.id
        ? { ...p, timeline: p.timeline.filter((_, i) => i !== at) }
        : p.id === me.id
          ? { ...p, timeline: insertSorted(p.timeline, card) }
          : p,
    );
  }
  const powers: TurnPowers = {
    ...turn,
    ...(power === 'hint' ? { hint: true } : {}),
    ...(power === 'retry' ? { retry: true } : {}),
    ...(isAttack(power) ? { attacked: true } : {}),
  };
  return { ...state, players, powers };
}

/** Whether the current player could use a power-up now (ignoring the target). */
export function canUsePower(state: GameState, power: Power): boolean {
  if (!hasExtra(state, 'powerups') || state.phase !== 'guessing') return false;
  const turn = state.powers ?? {};
  if ((currentPlayer(state).coins ?? 0) < POWER_COST[power]) return false;
  if (power === 'hint') return !turn.hint && canHint(state);
  if (power === 'retry') return !turn.retry;
  return !turn.attacked && attackTargets(state, power).length > 0;
}

/** The hint is the song's decade: not for sale while the question is just that. */
export const canHint = (state: { question?: { kind: QuestionKind } | null }): boolean => state.question?.kind !== 'decade';

/** The teams an attack can be aimed at. */
export function attackTargets(state: Pick<GameState, 'players' | 'currentPlayerIndex'>, power: Power): Player[] {
  const me = state.players[state.currentPlayerIndex];
  return state.players.filter(
    (p) => p.id !== me.id && !p.out && (power === 'freeze' ? !p.frozen : power === 'grab' ? p.timeline.length >= 2 : false),
  );
}

/** The decade of a year, for the hint: 1987 → 1980. */
export const decadeOf = (year: number) => Math.floor(year / 10) * 10;

/** Swap the current song for a new one without using up the turn (e.g. track not found on Spotify). */
export function skipSong(from: GameState): GameState {
  if (from.phase !== 'guessing') return from;
  if (waitingForSongs(from)) return from;
  const state = drawSong(from);
  if (state.phase === 'finished') return state;
  // Skipping a song that was up for stealing ends the steal: the team plays its own turn.
  // Power-ups already paid for go for the new song, a second try too: that one hasn't been missed yet.
  const powers = state.powers && { ...state.powers, missedSlot: undefined };
  return withQuestion({ ...state, powers, deadline: undefined, clip: undefined, buzzer: undefined, picks: undefined, bets: undefined, answers: undefined });
}

/** The songs played so far that the game still knows of, oldest first (a skipped song is forgotten). */
function heardSongs(state: GameState): Song[] {
  const known = [
    ...state.players.flatMap((p) => p.timeline),
    ...(state.misses ?? []).map((m) => m.song),
    ...(state.missed ?? []),
    ...(state.current ? [state.current] : []),
  ];
  const byKey = new Map(known.map((s) => [songKeyOf(s), s]));
  return (state.used ?? []).map((key) => byKey.get(key)).filter((s): s is Song => !!s);
}

/**
 * Adds freshly fetched songs to the deck, spread over decades and genres,
 * leaving out songs already dealt or waiting in the deck. `refill` replaces
 * the state's refill (undefined when the source has nothing more).
 */
export function addSongs(state: GameState, songs: readonly Song[], refill: unknown, rng: Rng = Math.random): GameState {
  // The deck there is pairs of songs, made at the start.
  if (state.duel) return state;
  const seen = new Set([...(state.used ?? []), ...state.deck.map(songKeyOf), ...state.players.flatMap((p) => p.timeline.map(songKeyOf))]);
  const fresh = unseenSongs(songs, seen);
  // The whole remaining deck is dealt again, so a batch from one decade
  // doesn't come up all in a row. The turns go on from the songs played.
  const next = { ...state, deck: spreadSongs([...state.deck, ...fresh], rng, heardSongs(state)), refill };
  // Too few songs for a bonus question before: maybe there are enough now.
  return next.phase === 'guessing' && next.question === null ? withQuestion(next, rng) : next;
}

/** Songs placed wrong that no team holds, each once. */
function missedSongs(state: Pick<GameState, 'missed' | 'players'>): Song[] {
  const held = new Set(state.players.flatMap((p) => p.timeline.map(songKeyOf)));
  return unseenSongs(state.missed ?? [], held);
}

/**
 * A last resort: an empty deck from a list with nothing more to fetch gets
 * the songs placed wrong back, shuffled.
 */
function withMissedBack(state: GameState, rng: Rng = Math.random): GameState {
  if (state.deck.length > 0 || state.refill) return state;
  const back = missedSongs(state);
  return back.length ? { ...state, deck: shuffle(back, rng), missed: [] } : state;
}

/**
 * The deck is empty and more songs are being fetched from the list (a
 * playlist): the next turn waits for new songs instead of ending the game.
 */
export const waitingForSongs = (state: Pick<GameState, 'deck' | 'refill' | 'winnerIds'>) =>
  state.winnerIds.length === 0 && state.deck.length === 0 && !!state.refill;

/**
 * Only when there are no songs left at all, no new ones to fetch and no
 * ones placed wrong to play again, does the game end before a team reaches
 * the target: then the most cards win.
 */
function finishByMostCards(state: GameState): GameState {
  const left = state.players.filter((p) => !p.out);
  const most = Math.max(...(left.length ? left : state.players).map(scoreOf));
  return {
    ...state,
    deck: [],
    current: null,
    question: null,
    phase: 'finished',
    winnerIds: (left.length ? left : state.players).filter((p) => scoreOf(p) === most).map((p) => p.id),
  };
}

/** Who plays after this reveal: the team that may steal the song, or else the next team whose turn it is. */
export function upNext(state: Pick<GameState, 'players' | 'currentPlayerIndex' | 'round' | 'lastGuess' | 'stealing'>): Player {
  const steal = state.lastGuess?.stealNext;
  if (steal) return state.players.find((p) => p.id === steal) ?? state.players[0];
  if (state.stealing) return state.players[state.currentPlayerIndex];
  return state.players[nextIndex(state, state.players).index];
}

const clipOf = (state: Pick<GameState, 'clip'>) => Math.max(0, Math.min(CLIPS_MS.length - 1, state.clip ?? 0));

/**
 * The teams as they finished: the winners first, then by score. Teams with the same score share a place.
 */
export function standings<P extends Pick<Player, 'id' | 'timeline' | 'stars' | 'minus'>>(players: readonly P[], winnerIds: readonly string[]): { player: P; place: number }[] {
  const won = (p: P) => winnerIds.includes(p.id);
  const ahead = (a: P, b: P) => (won(a) !== won(b) ? won(a) : !won(a) && scoreOf(a) > scoreOf(b));
  return players
    .map((player) => ({ player, place: 1 + players.filter((other) => ahead(other, player)).length }))
    .sort((a, b) => a.place - b.place);
}

/** The teams that have locked in on the current song (mode 'shared'), by player id. */
export const lockedTeams = (state: Pick<GameState, 'mode' | 'phase' | 'picks'>): string[] =>
  modeOf(state) === 'shared' && state.phase === 'guessing' ? Object.keys(state.picks ?? {}) : [];

/** Of those, the teams the host didn't wait for: they miss the song without having answered (mode 'shared'). */
export const passedTeams = (state: Pick<GameState, 'mode' | 'phase' | 'picks'>): string[] =>
  lockedTeams(state).filter((id) => state.picks?.[id] === -1);

/** How long the clip plays now, in mode 'intro'. */
export const clipMs = (state: Pick<GameState, 'clip'>) => CLIPS_MS[clipOf(state)];

/** A longer clip in mode 'intro', for fewer stars. */
export function longerClip(state: GameState): GameState {
  if (modeOf(state) !== 'intro' || state.phase !== 'guessing' || clipOf(state) >= CLIPS_MS.length - 1) return state;
  return { ...state, clip: clipOf(state) + 1 };
}

/** Sets a team's bet on this song (extra 'betting'): the one whose turn it is, or in mode 'shared' any that hasn't locked in. */
export function setBet(state: GameState, amount: number, playerId: string = currentPlayer(state).id): GameState {
  if (!hasExtra(state, 'betting') || !canPlace(state, playerId) || !Number.isFinite(amount)) return state;
  const bet = Math.max(0, Math.min(MAX_BET, Math.trunc(amount)));
  return modeOf(state) === 'shared' ? { ...state, bets: { ...state.bets, [playerId]: bet } } : { ...state, bet };
}

/** Starts the clock when the song starts (mode 'speed'); does nothing once it runs. */
export function startClock(state: GameState, now: number = Date.now()): GameState {
  if (modeOf(state) !== 'speed' || state.phase !== 'guessing' || state.deadline !== undefined) return state;
  return { ...state, deadline: now + SPEED_MS };
}

/** The time ran out (mode 'speed'): the turn is lost. */
export function timeUp(state: GameState, now: number = Date.now()): GameState {
  if (modeOf(state) !== 'speed' || state.phase !== 'guessing' || state.deadline === undefined || now < state.deadline) return state;
  const next = placeCurrent({ ...state, powers: undefined }, -1, null, now);
  return next.lastGuess ? { ...next, lastGuess: { ...next.lastGuess, timeout: true } } : next;
}
