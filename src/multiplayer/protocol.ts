import { POWERS, asksQuestion, canAddPlayer, canPlace, clipMs, extrasOf, hasExtra, decadeOf, isOpenSlot, isSecret, lockedTeams, modeOf, passedTeams, sharedTurn, type Extra, type GameMode, type Power, type GameState, type LastGuess, type Miss, type Phase, type Player, type QuestionKind, type Song } from '../game/engine';
import { duelView, isDueling, isSide, revealDuel, type DuelView } from '../game/duel';
import { answersAll, answerPlaces, isAnswer, isRanking, newYearView, songDone, teamAnswer, withLastPlace, type NewYearView } from '../game/newYear';
import { msg } from '../i18n';

/**
 * Shared play: the host device (the one that plays the music) opens a room
 * with a short code, before or during a game, and phones join it. Everyone,
 * the host included, picks a team, and while that team is guessing every
 * member votes for a spot on the timeline. When all of the team's connected
 * members have locked in, the most voted spot is the team's guess. Phones can
 * also send songs from their own Spotify to the game.
 *
 * This file is the pure part: the messages, the room state and the vote
 * counting. The connections are in `connection.ts`.
 */

/** Letters and digits that can't be mistaken for each other when read aloud or typed. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

export function newRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return code;
}

/** Tidies what someone typed: upper case, no spaces or dashes. */
export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

export const isValidCode = (code: string) =>
  code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));

/** The member id of the host's own device. */
export const HOST_ID = 'host';

/** At most this many songs are taken from one phone at a time. */
export const MAX_SONGS_PER_MESSAGE = 200;

export interface Member {
  /** Chosen by the phone and kept across reloads, so a reconnect is the same member. */
  id: string;
  name: string;
  /** The team (player id in the game, `p1`, `p2`…), or null until chosen. */
  teamId: string | null;
  connected: boolean;
  /** The slot this member votes for in the current turn. */
  vote: number | null;
  /** Locked in their vote. */
  locked: boolean;
  /** The answer (index into the choices) this member votes for on the bonus question. */
  answer?: number | null;
  /** How many songs this member added from their Spotify. */
  songs?: number;
  /** A random emoji as a profile picture, given when they join. */
  emoji?: string;
  /** The turn (`turnOf`) after whose reveal this member wants the next song. */
  next?: string;
  /** The turn (`turnOf`) whose song this member wants to skip (mode 'buzz'). */
  skip?: string;
  /** This member's vote on the answer being judged: right (true) or wrong (mode 'buzz'). */
  verdict?: boolean;
  /** Plays the music on their own device too, in step with the host (for example on a video call). */
  listen?: boolean;
  /** The host's own device while it is the TV screen: nobody answers on it, so the team doesn't wait for it. */
  watching?: boolean;
}

/** Here, and able to answer. */
export const isPlaying = (m: Pick<Member, 'connected' | 'watching'>) => m.connected && !m.watching;

/** The emoji people get as their picture. */
export const AVATARS = [
  '🦊', '🐼', '🐸', '🐙', '🦄', '🐝', '🦉', '🐧', '🐯', '🐨', '🦁', '🐵', '🐢', '🦖', '🐳', '🦩',
  '🦔', '🐞', '🦜', '🐬', '🦦', '🐮', '🐷', '🐰', '🌵', '🍄', '🌻', '🍉', '🍩', '🌮', '🎸', '🎺',
  '🥁', '🎷', '🎻', '🎹', '🪩', '🎧', '🚀', '⭐', '🌈', '🔥', '👾', '🤖', '👻', '🎃', '🍕', '🧁',
];

/** A random emoji that nobody else in the room has, if there is one left. */
export function pickAvatar(members: readonly Member[], rng: () => number = Math.random, not?: string): string {
  const taken = new Set(members.map((m) => m.emoji));
  const free = AVATARS.filter((a) => !taken.has(a) && a !== not);
  const pool = free.length ? free : AVATARS.filter((a) => a !== not);
  return pool[Math.floor(rng() * pool.length)];
}

/** A member's name with their picture, as shown on vote tags. */
export const label = (m: Pick<Member, 'name' | 'emoji'>) => (m.emoji ? `${m.emoji} ${m.name}` : m.name);

export interface Room {
  code: string;
  members: Member[];
  /** Songs phones sent before the game started; they join the deck at the start. */
  pending?: Song[];
  /** Every song the phones have sent while this room was open, for "Play again". */
  sent?: Song[];
  /** Members the host removed: they can't join this room again unless let back in. */
  kicked?: { id: string; name: string }[];
  /** Who moves the game on after a reveal (and plays or pauses) besides the host. Missing: 'majority'. */
  nextRule?: NextRule;
}

/**
 * Besides the host, who starts the next song after the reveal:
 *  - 'host': only the host (phones can't play or pause either),
 *  - 'anyone': any player's tap,
 *  - 'majority': more than half of the connected players tap "Next song".
 */
export type NextRule = 'host' | 'anyone' | 'majority';
export const NEXT_RULES: NextRule[] = ['majority', 'anyone', 'host'];
export const nextRuleOf = (room: Pick<Room, 'nextRule'> | null): NextRule =>
  room?.nextRule && NEXT_RULES.includes(room.nextRule) ? room.nextRule : 'majority';

export interface Team {
  id: string;
  name: string;
}

/** Team ids before a game starts match the ids `createGame` gives the players. */
export const lobbyTeams = (names: readonly string[], prefix = 'p'): Team[] =>
  names.map((n) => n.trim()).filter(Boolean).map((name, i) => ({ id: `${prefix}${i + 1}`, name }));

/** `name`, or "Anna 2" when there is an Anna already. */
export function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  let free = name;
  for (let n = 2; used.has(free.toLowerCase()); n++) free = `${name} ${n}`;
  return free;
}

/**
 * Everyone for themselves, before the start: the players typed in on the host's screen
 * (`typed`), then one player for each phone, with the phone's member id as its id.
 */
export function soloPlayers(typed: readonly Team[], members: readonly Member[]): Team[] {
  const players: Team[] = [];
  for (const { id, name } of [...typed, ...members.filter((m) => m.id !== HOST_ID)]) {
    players.push({ id, name: freeName(name, players.map((p) => p.name)) });
  }
  return players;
}

/** Everyone for themselves, before the start: each phone is its own player, and the host's device is nobody's. */
export function claimOwnPlayers(room: Room): Room {
  const own = (m: Member) => (m.id === HOST_ID ? null : m.id);
  if (room.members.every((m) => m.teamId === own(m))) return room;
  return { ...room, members: room.members.map((m) => (m.teamId === own(m) ? m : withoutVote({ ...m, teamId: own(m) }))) };
}

/** Players in a running game that no connected phone plays for. */
export const freePlayers = (teams: readonly Team[], members: readonly Member[]): Team[] =>
  teams.filter((t) => !members.some((m) => m.teamId === t.id && m.connected));

/** What phones see of the game: everything except the song that is playing. */
export interface GameView {
  players: Player[];
  currentPlayerIndex: number;
  phase: Phase;
  targetCards: number;
  lastGuess: LastGuess | null;
  winnerIds: string[];
  round: number;
  /** Missing from hosts older than game modes: 'classic'. */
  mode?: GameMode | Extra;
  /** What is added to the mode. Read both with modeOf and extrasOf: older hosts send an extra as the mode. */
  extras?: Extra[];
  /** The bonus question while guessing, without its answer. */
  question?: PublicQuestion | null;
  /** The team whose turn it is is stealing a song the previous team missed (extra 'steal'). */
  stealing?: boolean;
  /** Power-ups used this turn (extra 'powerups'), with the decade when a hint was bought. */
  powers?: { hintDecade?: number; retry?: boolean; missedSlot?: number; attacked?: boolean };
  /** The team's bet this turn (extra 'betting'). */
  bet?: number;
  /** The teams' bets (mode 'shared' with extra 'betting'). Phones get only their own team's (see viewFor). */
  bets?: Record<string, number>;
  /** Time left when this view was made, once the clock runs: to lock in (mode 'speed') or to say the answer (mode 'buzz'). */
  timeLeftMs?: number;
  /** How long the clip plays (mode 'intro'). */
  clipMs?: number;
  /** The teams that have locked in on the song so far, without their spots (mode 'shared'). */
  picked?: string[];
  /** Those of them the host didn't wait for: they never answered. */
  passed?: string[];
  /** The team whose turn it is to place the song (mode 'shared' with turns); missing when all place at once. */
  sharedTurn?: string;
  /** Songs placed wrong so far. Missing from older hosts. */
  misses?: Miss[];
  /**
   * The team that buzzed in first and the song, so the others can judge its answer
   * (mode 'buzz'). The only time phones get the song before the reveal.
   */
  buzzer?: { playerId: string; by?: string; song: Song };
  /** The background the game's music brings. Missing from older hosts. */
  backdrop?: string;
  /** The New Year quiz, without the places of songs not revealed yet. */
  newYear?: NewYearView;
  /** The two songs that meet (mode 'duel'), without their numbers until the reveal. */
  duel?: DuelView;
}

/** A bonus question as phones see it: the right answer stays on the host until the reveal. */
export interface PublicQuestion {
  kind: QuestionKind;
  choices: string[];
}

/** What is happening on the host's screen right now, beyond the game itself. */
export interface Live {
  /** The song is playing. */
  playing: boolean;
  /** The spot the host has tapped while not voting as a team member. */
  hostPick: number | null;
  /** The songs that can be heard on the host's device now: all of them when the game is over, or the two that met (mode 'duel'). Missing when they can't, or not by the phones. */
  replay?: { songs: string[]; id: string | null; playing: boolean; loading: boolean };
}

export const NO_LIVE: Live = { playing: false, hostPick: null };

export interface RoomView {
  code: string;
  members: Member[];
  teams: Team[];
  /** Null before the game starts (and between games). */
  game: GameView | null;
  /** Set when the team's votes are split and no spot has the most. */
  split: boolean;
  /** The teams whose votes are split, when all teams place at once (mode 'shared'). */
  splitTeams?: string[];
  live: Live;
  /** Everyone for themselves: each phone is a player of its own, and there are no teams to pick. */
  solo?: boolean;
  /** Then: a phone can still join the running game as a new player. */
  canJoin?: boolean;
  /** Songs sent by phones waiting for the game to start. */
  pendingSongs: number;
  nextRule: NextRule;
}

/** Phone → host. */
export type ClientMessage =
  | { type: 'hello'; memberId: string; name: string }
  | { type: 'team'; teamId: string | null }
  | { type: 'vote'; slot: number | null }
  | { type: 'lock'; locked: boolean }
  /** Set the team's bet for this turn (extra 'betting'). */
  | { type: 'bet'; amount: number }
  /** Use a power-up on the team's turn (extra 'powerups'); `target` is the team an attack is aimed at. */
  | { type: 'power'; power: Power; target?: string }
  /** Everyone for themselves: into the running game as a new player. */
  | { type: 'join' }
  /** A vote for an answer to the bonus question (index into its choices). */
  | { type: 'answer'; choice: number | null }
  /** A new random emoji picture. */
  | { type: 'reroll' }
  | { type: 'songs'; songs: Song[] }
  /** Pasted Spotify song links (track ids); the host turns them into songs. */
  | { type: 'song-links'; ids: string[] }
  /** A new name for the sender's own team. */
  | { type: 'team-name'; name: string }
  /**
   * Move on after the reveal: the next song (or the winner), or with the
   * 'majority' rule a vote for it (`want: false` takes it back). `turn` is
   * the `turnOf` the phone saw, so two taps don't skip a turn.
   */
  | { type: 'next'; turn: string; want?: boolean }
  /** Mode 'buzz': the sender doesn't know the song and wants to skip it (`want: false` takes it back). */
  | { type: 'skip'; turn: string; want: boolean }
  /** Start or pause the song on the host's device. */
  | { type: 'play'; playing: boolean }
  /** On the result page, or after the numbers in mode 'duel': play (or pause) one of the songs in `live.replay` on the host's device. */
  | { type: 'replay'; songId: string; playing: boolean }
  /**
   * Mode 'intro': the team whose turn it is hears the clip again, or a longer one for fewer
   * stars. `turn` and `clipMs` are what the phone saw, so two taps don't cost two steps.
   */
  | { type: 'intro'; longer: boolean; turn: string; clipMs: number }
  /** Buzz in for the sender's team: they know the song (mode 'buzz'). */
  | { type: 'buzz' }
  /** A vote on the answer of the team that buzzed in (mode 'buzz'): most of the judges decide. */
  | { type: 'judge'; right: boolean }
  /** Play the music on this phone too (true), or only on the host's device. */
  | { type: 'listen'; on: boolean };

/** Something a phone asks the host's screen to do. */
export type Command = Extract<ClientMessage, { type: 'next' } | { type: 'play' } | { type: 'replay' } | { type: 'intro' }>;

/** Names one turn, for `next` messages. */
export const turnOf = (game: Pick<GameState, 'round' | 'currentPlayerIndex' | 'stealing'>) =>
  `${game.round}:${game.currentPlayerIndex}${game.stealing ? ':steal' : ''}`;

/** Host → phone. */
export type HostMessage =
  | { type: 'state'; view: RoomView }
  /** `skipped`: pasted links that gave no song (for example, the host isn't logged in to look them up). */
  | { type: 'songs-added'; added: number; skipped?: number }
  | { type: 'closed'; reason: string }
  /** The song to play and where it is, sent only to members who listen on their own device. Null: nothing to play. */
  | { type: 'audio'; audio: Audio | null };

/**
 * What a phone that plays the music itself needs: the song (its Spotify track
 * or YouTube video), whether it plays, and how far into it the host is.
 */
export interface Audio {
  spotifyId?: string;
  youtubeId?: string;
  playing: boolean;
  positionMs: number;
}

const SPOTIFY_ID = /^[A-Za-z0-9]{10,40}$/;
const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;

/** Only a well-formed audio message from the host is played; null otherwise. */
export function cleanAudio(input: unknown): Audio | null {
  if (!input || typeof input !== 'object') return null;
  const { spotifyId, youtubeId, playing, positionMs } = input as Record<string, unknown>;
  const sid = typeof spotifyId === 'string' && SPOTIFY_ID.test(spotifyId) ? spotifyId : undefined;
  const yid = typeof youtubeId === 'string' && YOUTUBE_ID.test(youtubeId) ? youtubeId : undefined;
  if (!sid && !yid) return null;
  const pos = typeof positionMs === 'number' && Number.isFinite(positionMs) ? Math.max(0, positionMs) : 0;
  return { ...(yid ? { youtubeId: yid } : { spotifyId: sid }), playing: playing === true, positionMs: pos };
}

/** The Spotify track id in a `spotify:track:…` uri, or null. */
export function spotifyIdOf(uri: string | null | undefined): string | null {
  const id = /^spotify:track:([A-Za-z0-9]+)$/.exec(uri ?? '')?.[1];
  return id && SPOTIFY_ID.test(id) ? id : null;
}

/** The members (not the host's own device) who play the music on their own device and are here now. */
export const listeners = (members: readonly Member[]): Member[] =>
  members.filter((m) => m.listen && m.connected && m.id !== HOST_ID);

/** In place of a song that is up for stealing, for the phones: only that it was missed. */
const SECRET_SONG: Song = { id: 'secret', title: '', artist: '', year: 0 };

export function gameView(game: GameState | null, now: number = Date.now()): GameView | null {
  if (!game) return null;
  const { players, currentPlayerIndex, phase, targetCards, lastGuess, winnerIds, round } = game;
  const mode = modeOf(game);
  const q = asksQuestion(game) && phase === 'guessing' ? game.question : null;
  const question = q ? { kind: q.kind, choices: q.choices } : null;
  const pw = phase === 'guessing' ? game.powers : undefined;
  const powers = pw
    ? {
        ...(pw.hint && game.current ? { hintDecade: decadeOf(game.current.year) } : {}),
        ...(pw.retry ? { retry: true } : {}),
        ...(pw.missedSlot !== undefined ? { missedSlot: pw.missedSlot } : {}),
        ...(pw.attacked ? { attacked: true } : {}),
      }
    : undefined;
  const guessing = phase === 'guessing';
  return {
    players,
    currentPlayerIndex,
    phase,
    targetCards,
    lastGuess: lastGuess && isSecret(lastGuess) ? { ...lastGuess, song: SECRET_SONG } : lastGuess,
    winnerIds,
    round,
    mode,
    ...(extrasOf(game).length ? { extras: extrasOf(game) } : {}),
    question,
    stealing: !!game.stealing,
    powers,
    ...(hasExtra(game, 'betting') && guessing ? (mode === 'shared' ? { bets: game.bets ?? {} } : { bet: game.bet ?? 0 }) : {}),
    ...((mode === 'speed' || (mode === 'buzz' && game.buzzer)) && guessing && game.deadline !== undefined ? { timeLeftMs: Math.max(0, game.deadline - now) } : {}),
    ...(mode === 'intro' && guessing ? { clipMs: clipMs(game) } : {}),
    ...(mode === 'shared' ? { picked: lockedTeams(game), passed: passedTeams(game) } : {}),
    ...(sharedTurn(game) ? { sharedTurn: sharedTurn(game)! } : {}),
    ...(game.misses?.length ? { misses: game.misses } : {}),
    ...(mode === 'buzz' && guessing && game.buzzer && game.current ? { buzzer: { ...game.buzzer, song: game.current } } : {}),
    ...(game.backdrop ? { backdrop: game.backdrop } : {}),
    ...(game.newYear ? { newYear: newYearView(game)! } : {}),
    ...(game.duel ? { duel: duelView(game)! } : {}),
  };
}

/** Mode 'buzz': the team a member buzzes in for, and their name tag, or null when they can't buzz now. */
export function buzzRequest(room: Room, game: GameState | null, memberId: string): { playerId: string; by: string } | null {
  if (!game || modeOf(game) !== 'buzz' || game.phase !== 'guessing' || game.buzzer) return null;
  const member = room.members.find((m) => m.id === memberId);
  if (!member?.teamId || !game.players.some((p) => p.id === member.teamId)) return null;
  return { playerId: member.teamId, by: label(member) };
}

/**
 * Mode 'buzz': whether a member judges the answer of the team that buzzed in.
 * The other teams judge; only when nobody on another team is here (playing
 * alone) does the team judge itself.
 */
export function canJudge(
  members: readonly Member[],
  game: Pick<GameState, 'mode' | 'phase'> & { buzzer?: { playerId: string } },
  memberId: string,
): boolean {
  if (modeOf(game) !== 'buzz' || game.phase !== 'guessing' || !game.buzzer) return false;
  const member = members.find((m) => m.id === memberId);
  if (!member?.teamId) return false;
  if (member.teamId !== game.buzzer.playerId) return true;
  return !members.some((m) => isPlaying(m) && m.teamId && m.teamId !== game.buzzer!.playerId);
}

/** Mode 'buzz': a member's verdict (true for right), or null when they may not judge now. */
export function judgeRequest(room: Room, game: GameState | null, memberId: string, msg: unknown): boolean | null {
  if (!game || !msg || typeof msg !== 'object' || !canJudge(room.members, game, memberId)) return null;
  const { right } = msg as Record<string, unknown>;
  return typeof right === 'boolean' ? right : null;
}

/** Mode 'buzz': how the vote on the answer stands. */
export interface VerdictVotes {
  right: number;
  wrong: number;
  /** Everyone who judges, and how many of them have to agree: more than half. */
  total: number;
  needed: number;
  /** What most of them say, or null while neither has enough. */
  decided: boolean | null;
  /** Everyone has voted and neither has enough: someone has to change their vote. */
  tie: boolean;
}

/** Mode 'buzz': the votes of those who judge the answer of the team that buzzed in. */
export function verdictVotes(members: readonly Member[], game: Parameters<typeof canJudge>[1]): VerdictVotes {
  const judges = members.filter((m) => isPlaying(m) && canJudge(members, game, m.id));
  const right = judges.filter((m) => m.verdict === true).length;
  const wrong = judges.filter((m) => m.verdict === false).length;
  const total = judges.length;
  const needed = Math.floor(total / 2) + 1;
  const decided = right >= needed ? true : wrong >= needed ? false : null;
  return { right, wrong, total, needed, decided, tie: decided === null && total > 0 && right + wrong === total };
}

/** A member on the team whose turn it is, while it guesses. */
const onTurn = (room: Room, game: GameState, memberId: string) =>
  game.phase === 'guessing' && room.members.find((m) => m.id === memberId)?.teamId === game.players[game.currentPlayerIndex]?.id;

export const teamOf = (room: Room, memberId: string): string | null => room.members.find((m) => m.id === memberId)?.teamId ?? null;

/** A bet a member may set now (extra 'betting'), or null. */
export function betRequest(room: Room, game: GameState | null, memberId: string, msg: unknown): number | null {
  if (!game || !hasExtra(game, 'betting') || !msg || typeof msg !== 'object' || !canPlace(game, teamOf(room, memberId))) return null;
  const { amount } = msg as Record<string, unknown>;
  return typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
}

/** Mode 'intro': whether a member may ask for the clip again (theirs is the team whose turn it is). */
export const mayReplayIntro = (room: Room, game: GameState | null, memberId: string): boolean =>
  !!game && modeOf(game) === 'intro' && onTurn(room, game, memberId);

/** A power-up a member may use now: theirs is the team whose turn it is, and the message is well formed. */
export function powerRequest(room: Room, game: GameState | null, memberId: string, msg: unknown): { power: Power; target?: string } | null {
  if (!game || game.phase !== 'guessing' || !hasExtra(game, 'powerups') || !msg || typeof msg !== 'object') return null;
  const { power, target } = msg as Record<string, unknown>;
  if (typeof power !== 'string' || !POWERS.includes(power as Power)) return null;
  const member = room.members.find((m) => m.id === memberId);
  if (!member || member.teamId !== game.players[game.currentPlayerIndex]?.id) return null;
  return { power: power as Power, ...(typeof target === 'string' ? { target } : {}) };
}

export function teamsOf(game: GameState | null, lobby: readonly Team[]): Team[] {
  return game ? game.players.map(({ id, name }) => ({ id, name })) : lobby.slice();
}

export function roomView(room: Room, game: GameState | null, lobby: readonly Team[] = [], live: Live = NO_LIVE, solo = !!game?.solo): RoomView {
  const decision = game ? teamDecision(room, game) : null;
  return {
    code: room.code,
    members: room.members,
    teams: teamsOf(game, lobby),
    game: gameView(game),
    split: decision?.kind === 'split',
    ...(game && modeOf(game) === 'shared'
      ? { splitTeams: game.players.filter((p) => teamDecision(room, game, p.id).kind === 'split').map((p) => p.id) }
      : {}),
    live,
    ...(solo ? { solo, canJoin: !game || canAddPlayer(game) } : {}),
    pendingSongs: room.pending?.length ?? 0,
    nextRule: nextRuleOf(room),
  };
}

/**
 * The view as one member may see it. In mode 'shared' every team places the same song at the
 * same time (and in the New Year quiz ranks the same songs, and in mode 'duel' picks one of the same two), so a phone gets only its own team's
 * votes; of the others, just who has locked in.
 */
export function viewFor(view: RoomView, memberId: string): RoomView {
  const { game } = view;
  if (game?.mode !== 'shared' && !game?.newYear && !game?.duel) return view;
  const teamId = view.members.find((m) => m.id === memberId)?.teamId;
  return {
    ...view,
    ...(game.bets ? { game: { ...game, bets: teamId && teamId in game.bets ? { [teamId]: game.bets[teamId] } : {} } } : {}),
    members: view.members.map((m) => (m.id === memberId || (teamId && m.teamId === teamId) ? m : { ...m, vote: null, answer: null })),
  };
}

/** The connected members of a team: the one whose turn it is, unless another is asked for. */
export function activeVoters(
  room: Room,
  game: Pick<GameState, 'players' | 'currentPlayerIndex'>,
  teamId = game.players[game.currentPlayerIndex]?.id,
): Member[] {
  return room.members.filter((m) => isPlaying(m) && m.teamId === teamId);
}

/** The members' votes for one thing, as choice → member names. */
function votesBy(members: readonly Member[], choiceOf: (m: Member) => number | null | undefined): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const m of members) {
    const choice = choiceOf(m);
    if (choice === null || choice === undefined) continue;
    const names = out.get(choice);
    if (names) names.push(label(m));
    else out.set(choice, [label(m)]);
  }
  return out;
}

/** Who votes for which slot, as slot → member names. */
export const votesBySlot = (members: readonly Member[]) => votesBy(members, (m) => m.vote);

/** Who votes for which answer to the bonus question, as choice → member names. */
export const votesByAnswer = (members: readonly Member[]) => votesBy(members, (m) => m.answer);

/** The member with nothing voted for or locked in: a new song, or another team. */
const withoutVote = (m: Member): Member => ({ ...m, vote: null, answer: null, locked: false });

/** The one value with the most votes, or null when two or more share the most (or there are none). */
function mostVoted(votes: Map<number, string[]>): number | null {
  const tally = [...votes].map(([value, names]) => ({ value, n: names.length }));
  if (!tally.length) return null;
  const most = Math.max(...tally.map((t) => t.n));
  const top = tally.filter((t) => t.n === most);
  return top.length === 1 ? top[0].value : null;
}

/** The game has a bonus question for the current song. */
export const hasQuestion = (game: Pick<GameState, 'mode' | 'extras' | 'question' | 'phase'>) =>
  asksQuestion(game) && game.phase === 'guessing' && !!game.question;

/** A member has voted for everything the turn asks: a spot, and an answer when there is a bonus question. */
export const readyToLock = (m: Pick<Member, 'vote' | 'answer'>, question: boolean) =>
  m.vote !== null && (!question || (m.answer !== null && m.answer !== undefined));

export type Decision =
  /** Nobody on the team has joined: the host's device decides as usual. */
  | { kind: 'none' }
  /** Some members still have to vote or lock in. */
  | { kind: 'waiting'; locked: number; total: number }
  /** Everyone locked in, but two or more spots (or bonus answers) have the most votes. */
  | { kind: 'split' }
  /** Everyone locked in: this is the team's guess, and its answer to the bonus question (null if none). */
  | { kind: 'place'; slot: number; answer: number | null };

/** What a team has decided: the one whose turn it is, or in mode 'shared' (where all place at once) any team. */
export function teamDecision(room: Room, game: GameState, teamId = game.players[game.currentPlayerIndex]?.id): Decision {
  if (!canPlace(game, teamId)) return { kind: 'none' };
  const voters = activeVoters(room, game, teamId);
  if (voters.length === 0) return { kind: 'none' };
  const question = hasQuestion(game);
  const locked = voters.filter((m) => m.locked && readyToLock(m, question)).length;
  if (locked < voters.length) return { kind: 'waiting', locked, total: voters.length };
  const slot = mostVoted(votesBySlot(voters));
  const answer = question ? mostVoted(votesByAnswer(voters)) : null;
  if (slot === null || (question && answer === null)) return { kind: 'split' };
  return { kind: 'place', slot, answer };
}

/** Mode 'shared': the spots (and answers) of the teams where everyone has locked in, not placed in the game yet. */
export function sharedPlacements(room: Room, game: GameState): { playerId: string; slot: number; answer: number | null }[] {
  if (modeOf(game) !== 'shared') return [];
  return game.players.flatMap((p) => {
    const d = teamDecision(room, game, p.id);
    return d.kind === 'place' ? [{ playerId: p.id, slot: d.slot, answer: d.answer }] : [];
  });
}

/** The New Year quiz: where a team is with the song that plays. */
export interface RankingTeam {
  playerId: string;
  /** Has locked in. */
  ready: boolean;
  /** The next song waits for this team. Not for one whose phones are all gone. */
  waited: boolean;
  /** No phone plays for the team: it answers on the host's screen. */
  here: boolean;
}

/** The New Year quiz: who answers for a team that has phones. The host is one of them, unless their screen is only for watching. */
const rankers = (room: Room, teamId: string) => room.members.filter((m) => m.teamId === teamId && (m.id !== HOST_ID || !m.watching));

/** The New Year quiz: the teams, and which of them the next song waits for. */
export function rankingTeams(room: Room | null, game: GameState): RankingTeam[] {
  const ny = game.newYear;
  if (!ny) return [];
  return game.players.map(({ id }) => {
    const phones = room?.members.some((m) => m.teamId === id && m.id !== HOST_ID);
    const voters = phones ? rankers(room!, id).filter(isPlaying) : [];
    if (phones) return { playerId: id, here: false, waited: voters.length > 0, ready: voters.length > 0 && voters.every((m) => m.locked && answersAll(m.vote, ny.step)) };
    return { playerId: id, here: true, waited: true, ready: !!ny.here[id]?.locked };
  });
}

/** The New Year quiz: every team that is here has locked in. */
export function allRanked(room: Room | null, game: GameState): boolean {
  if (!isRanking(game)) return false;
  const teams = rankingTeams(room, game).filter((t) => t.waited);
  return teams.length > 0 && teams.every((t) => t.ready);
}

/** The New Year quiz: on from the song that plays, with what the teams have answered by now. */
export function finishSong(room: Room | null, game: GameState): GameState {
  const ny = game.newYear;
  if (!ny) return game;
  const answers = Object.fromEntries(
    rankingTeams(room, game).map(({ playerId, here }) => {
      if (here) return [playerId, answerPlaces(ny.here[playerId]?.code)];
      return [playerId, teamAnswer(rankers(room!, playerId).map((m) => m.vote))];
    }),
  );
  return songDone(game, ny.at, ny.step, answers);
}

/**
 * The New Year quiz, between two songs of a month: the answers so far stay, to be changed or locked
 * in again. After two songs the third has only one place left.
 */
export function unlockAnswers(room: Room, step: number): Room {
  return { ...room, members: room.members.map((m) => ({ ...m, locked: false, vote: step === 2 ? withLastPlace(m.vote) : m.vote })) };
}

/** Mode 'duel': where a team is with the two songs that meet. */
export interface DuelTeam {
  playerId: string;
  /** Has locked in, and agrees. */
  ready: boolean;
  /** Everyone has locked in, half for each song: they have to agree. */
  split: boolean;
  /** The reveal waits for this team. Not for one whose phones are all gone. */
  waited: boolean;
  /** No phone plays for the team: it answers on the host's screen. */
  here: boolean;
}

/** Mode 'duel': who answers for a team that has phones. The host is one of them, unless their screen is only for watching. */
const duelers = (members: readonly Member[], teamId: string) => members.filter((m) => m.teamId === teamId && (m.id !== HOST_ID || !m.watching));

/** Mode 'duel': the teams, and which of them the reveal waits for. `here` is who has answered on the host's screen. */
export function duelTeams(members: readonly Member[], players: readonly Pick<Player, 'id'>[], here: readonly string[]): DuelTeam[] {
  return players.map(({ id }) => {
    if (!members.some((m) => m.teamId === id && m.id !== HOST_ID)) return { playerId: id, here: true, waited: true, split: false, ready: here.includes(id) };
    const voters = duelers(members, id).filter(isPlaying);
    const locked = voters.length > 0 && voters.every((m) => m.locked);
    // Another team's votes are hidden from phones: then nothing is said about them.
    const split = locked && voters.every((m) => m.vote !== null) && mostVoted(votesBySlot(voters)) === null;
    return { playerId: id, here: false, waited: voters.length > 0, split, ready: locked && !split };
  });
}

const teamsInDuel = (room: Room | null, game: GameState) => duelTeams(room?.members ?? [], game.players, Object.keys(game.duel?.here ?? {}));

/** Mode 'duel': every team that is here has locked in. */
export function allDueled(room: Room | null, game: GameState): boolean {
  if (!isDueling(game)) return false;
  const teams = teamsInDuel(room, game).filter((t) => t.waited);
  return teams.length > 0 && teams.every((t) => t.ready);
}

/** Mode 'duel': the numbers, with what the teams have answered by now. */
export function finishDuel(room: Room | null, game: GameState): GameState {
  if (!game.duel) return game;
  const picks = Object.fromEntries(
    teamsInDuel(room, game).map(({ playerId, here }) => {
      if (here) return [playerId, game.duel!.here[playerId] ?? null];
      const pick = mostVoted(votesBySlot(duelers(room!.members, playerId)));
      return [playerId, isSide(pick) ? pick : null];
    }),
  );
  return revealDuel(game, game.round, picks);
}

/** The host's own device becomes (or stops being) a screen to watch, where nobody votes. */
export function setWatching(room: Room, watching: boolean): Room {
  return {
    ...room,
    members: room.members.map((m) => {
      if (m.id !== HOST_ID || !!m.watching === watching) return m;
      const { watching: _, ...rest } = m;
      return watching ? withoutVote({ ...rest, watching }) : rest;
    }),
  };
}

/** Everyone's votes cleared, for a new song or turn. */
export function clearVotes(room: Room): Room {
  return { ...room, members: room.members.map(({ next: _, skip: __, verdict: ___, ...m }) => withoutVote(m)) };
}

/** Records a member's vote for the next song after the reveal of `turn`. */
export function voteNext(room: Room, memberId: string, turn: string, want = true): Room {
  return {
    ...room,
    members: room.members.map((m) => {
      if (m.id !== memberId) return m;
      if (want) return { ...m, next: turn };
      const { next: _, ...rest } = m;
      return rest;
    }),
  };
}

/** Mode 'buzz': records whether a member wants to skip the song of `turn`. */
export function voteSkip(room: Room, memberId: string, turn: string, want: boolean): Room {
  return {
    ...room,
    members: room.members.map((m) => {
      if (m.id !== memberId) return m;
      const { skip: _, ...rest } = m;
      return want ? { ...rest, skip: turn } : rest;
    }),
  };
}

/** Mode 'buzz': how many of the players with phones want to skip the song, and how many they are. */
export function skipVotes(members: readonly Member[], turn: string): { yes: number; total: number } {
  const players = nextVoters(members);
  return { yes: players.filter((m) => m.skip === turn).length, total: players.length };
}

/** Mode 'buzz': every player with a phone wants to skip the song, and nobody has buzzed in. */
export function everyoneSkips(room: Room, game: GameState): boolean {
  if (modeOf(game) !== 'buzz' || game.phase !== 'guessing' || game.buzzer) return false;
  const { yes, total } = skipVotes(room.members, turnOf(game));
  return yes > 0 && yes === total;
}

/** The phones that can start the next song: connected, and on a team (the others are still choosing one, and have no button for it). */
export const nextVoters = (members: readonly Member[]): Member[] => members.filter((m) => m.connected && m.id !== HOST_ID && m.teamId);

/** How many of those players want the next song, and how many it takes. */
export function nextVotes(members: readonly Member[], turn: string): { yes: number; needed: number } {
  const players = nextVoters(members);
  const yes = players.filter((m) => m.next === turn).length;
  return { yes, needed: Math.floor(players.length / 2) + 1 };
}

/** The phones' majority wants the next song after this reveal. */
export function majorityWantsNext(room: Room, game: GameState): boolean {
  if (game.phase !== 'revealed' || nextRuleOf(room) !== 'majority') return false;
  const { yes, needed } = nextVotes(room.members, turnOf(game));
  return yes > 0 && yes >= needed;
}

/**
 * Lobby team ids are places in the list (p1, p2…), so removing or adding a team
 * in the middle moves the ones after it: their members move along. `before`
 * is the list the members' ids belong to.
 */
export function followTeams(room: Room, before: readonly Team[], after: readonly Team[]): Room {
  const moved = after.length - before.length;
  if (Math.abs(moved) !== 1) return dropMissingTeams(room, after);
  const at = before.findIndex((t, i) => t.name !== after[i]?.name);
  if (at === -1) return room;
  const idAfter = (id: string) => {
    const i = before.findIndex((t) => t.id === id);
    if (i !== -1 && i < at) return id;
    return i === -1 || (moved < 0 && i === at) ? null : (after[i + moved]?.id ?? null);
  };
  return {
    ...room,
    members: room.members.map((m) => {
      const teamId = m.teamId && idAfter(m.teamId);
      return teamId === m.teamId ? m : withoutVote({ ...m, teamId });
    }),
  };
}

/** Members whose team no longer exists (a team removed before the start) choose again. */
export function dropMissingTeams(room: Room, teams: readonly Team[]): Room {
  const ids = new Set(teams.map((t) => t.id));
  if (room.members.every((m) => m.teamId === null || ids.has(m.teamId))) return room;
  return { ...room, members: room.members.map((m) => (m.teamId && !ids.has(m.teamId) ? withoutVote({ ...m, teamId: null }) : m)) };
}

const cleanName = (name: unknown) => (typeof name === 'string' && name.trim().slice(0, 24)) || msg().app.defaultPlayer;

/** Only well-formed songs from a phone are used. */
export function cleanSongs(input: unknown): Song[] {
  if (!Array.isArray(input)) return [];
  const out: Song[] = [];
  for (const s of input.slice(0, MAX_SONGS_PER_MESSAGE)) {
    if (!s || typeof s !== 'object') continue;
    const { id, title, artist, year, spotifyId } = s as Record<string, unknown>;
    if (typeof title !== 'string' || typeof artist !== 'string' || typeof year !== 'number') continue;
    if (!Number.isInteger(year) || year < 1900 || year > 2100 || !title.trim() || !artist.trim()) continue;
    const sid = typeof spotifyId === 'string' && /^[A-Za-z0-9]{10,40}$/.test(spotifyId) ? spotifyId : undefined;
    out.push({
      id: typeof id === 'string' && id ? id.slice(0, 80) : `phone:${title}|${artist}`.slice(0, 80),
      title: title.slice(0, 200),
      artist: artist.slice(0, 200),
      year,
      ...(sid ? { spotifyId: sid } : {}),
    });
  }
  return out;
}

/**
 * Applies a phone's (or the host's own) message to the room. Votes only
 * count from the team whose turn it is (in mode 'shared', from every team that
 * hasn't placed the song yet). Songs are handled by the caller.
 */
export function applyMessage(
  room: Room,
  game: GameState | null,
  memberId: string,
  msg: ClientMessage,
  teams: readonly Team[] = teamsOf(game, []),
): Room {
  const members = room.members.slice();
  const i = members.findIndex((m) => m.id === memberId);
  if (msg.type === 'hello') {
    const name = cleanName(msg.name);
    if (i === -1) {
      members.push({ id: memberId, name, teamId: null, connected: true, vote: null, locked: false, emoji: pickAvatar(members) });
    } else {
      members[i] = { ...members[i], name, connected: true, emoji: members[i].emoji ?? pickAvatar(members) };
    }
    return { ...room, members };
  }
  if (i === -1 || msg.type === 'songs' || msg.type === 'song-links' || msg.type === 'team-name' || msg.type === 'next' || msg.type === 'skip' || msg.type === 'play' || msg.type === 'replay' || msg.type === 'intro' || msg.type === 'power' || msg.type === 'bet' || msg.type === 'buzz' || msg.type === 'join') return room;
  const m = members[i];
  if (msg.type === 'judge') {
    const right = judgeRequest(room, game, memberId, msg);
    if (right === null || right === m.verdict) return room;
    members[i] = { ...m, verdict: right };
  } else if (msg.type === 'reroll') {
    members[i] = { ...m, emoji: pickAvatar(members, Math.random, m.emoji) };
  } else if (msg.type === 'listen') {
    if (!!m.listen === (msg.on === true)) return room;
    if (msg.on === true) members[i] = { ...m, listen: true };
    else {
      const { listen: _, ...rest } = m;
      members[i] = rest;
    }
  } else if (msg.type === 'team') {
    const valid = msg.teamId === null || teams.some((t) => t.id === msg.teamId);
    if (!valid) return room;
    if (game?.solo && msg.teamId !== null) {
      // One phone per player: only a player whose phone is gone can be taken over.
      if (m.teamId === msg.teamId || !freePlayers(teams, members).some((t) => t.id === msg.teamId)) return room;
      members.forEach((other, j) => {
        if (other.teamId === msg.teamId) members[j] = withoutVote({ ...other, teamId: null });
      });
    }
    members[i] = withoutVote({ ...m, teamId: msg.teamId });
  } else if (game?.newYear) {
    if (!isRanking(game) || !m.teamId) return room;
    const { step } = game.newYear;
    if (msg.type === 'vote') {
      if (msg.slot !== null && !isAnswer(msg.slot, step)) return room;
      members[i] = { ...m, vote: msg.slot, locked: false };
    } else if (msg.type === 'lock') members[i] = { ...m, locked: msg.locked === true && answersAll(m.vote, step) };
    else return room;
  } else if (game?.duel) {
    if (!isDueling(game) || !m.teamId) return room;
    if (msg.type === 'vote') {
      if (msg.slot !== null && !isSide(msg.slot)) return room;
      members[i] = { ...m, vote: msg.slot, locked: false };
    } else if (msg.type === 'lock') members[i] = { ...m, locked: msg.locked === true && m.vote !== null };
    else return room;
  } else {
    if (!game || !canPlace(game, m.teamId)) return room;
    if (msg.type === 'vote') {
      const timeline = game.players.find((p) => p.id === m.teamId)!.timeline;
      const slot = msg.slot === null ? null : Math.trunc(msg.slot);
      if (slot !== null && !isOpenSlot(timeline, slot)) return room;
      // A changed vote has to be locked in again.
      members[i] = { ...m, vote: slot, locked: false };
    } else if (msg.type === 'answer') {
      const choices = hasQuestion(game) ? game.question!.choices.length : 0;
      const choice = msg.choice === null ? null : Math.trunc(msg.choice);
      if (choice !== null && !(choice >= 0 && choice < choices)) return room;
      members[i] = { ...m, answer: choice, locked: false };
    } else {
      members[i] = { ...m, locked: msg.locked && readyToLock(m, hasQuestion(game)) };
    }
  }
  return { ...room, members };
}

/** The most a team name can be. */
export const MAX_TEAM_NAME = 24;

/** A typed team name, tidied; null if nothing is left. */
export function cleanTeamName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.replace(/\s+/g, ' ').trim().slice(0, MAX_TEAM_NAME);
  return name || null;
}

/** The team a member may rename and its new name, or null: only members of an existing team rename it. */
export function teamRename(room: Room, teams: readonly Team[], memberId: string, name: unknown): { teamId: string; name: string } | null {
  const teamId = room.members.find((m) => m.id === memberId)?.teamId;
  const clean = cleanTeamName(name);
  if (!teamId || !clean || !teams.some((t) => t.id === teamId)) return null;
  return { teamId, name: clean };
}

/**
 * The names typed in setup with one team renamed. Lobby team ids count only
 * the names that aren't empty (see `lobbyTeams`), so blanks are skipped.
 */
export function renameLobbyTeam(names: readonly string[], teamId: string, name: string): string[] {
  const n = Number(/^p(\d+)$/.exec(teamId)?.[1]);
  let seen = 0;
  return names.map((raw) => (raw.trim() && ++seen === n ? name : raw));
}

/** The host moves a member to a team (or to none). */
export function moveMember(room: Room, memberId: string, teamId: string | null, teams: readonly Team[]): Room {
  if (teamId !== null && !teams.some((t) => t.id === teamId)) return room;
  return { ...room, members: room.members.map((m) => (m.id === memberId ? withoutVote({ ...m, teamId }) : m)) };
}

/** The host removes a member; they can't join again until let back in. Not the host itself. */
export function kickMember(room: Room, memberId: string): Room {
  const m = room.members.find((x) => x.id === memberId);
  if (!m || memberId === HOST_ID) return room;
  const kicked = [...(room.kicked ?? []).filter((k) => k.id !== memberId), { id: m.id, name: m.name }];
  return { ...room, members: room.members.filter((x) => x.id !== memberId), kicked };
}

export function letBackIn(room: Room, memberId: string): Room {
  return { ...room, kicked: (room.kicked ?? []).filter((k) => k.id !== memberId) };
}

export const isKicked = (room: Room | null, memberId: string) => !!room?.kicked?.some((k) => k.id === memberId);

/** Sent to a removed phone. A code on the wire: phones show remote.removedText from src/i18n in their own language. */
export const KICKED_REASON = 'The host removed you from the game.';

export function setConnected(room: Room, memberId: string, connected: boolean): Room {
  return {
    ...room,
    members: room.members.map((m) =>
      m.id === memberId ? { ...m, connected, ...(connected ? {} : { locked: false }) } : m,
    ),
  };
}

export function countSongs(room: Room, memberId: string, added: number): Room {
  return { ...room, members: room.members.map((m) => (m.id === memberId ? { ...m, songs: (m.songs ?? 0) + added } : m)) };
}

/** The PeerJS id the host registers under. Prefixed so codes don't clash with other apps on the public server. */
export const peerIdFor = (code: string) => `the-musicquiz-${code.toLowerCase()}`;
