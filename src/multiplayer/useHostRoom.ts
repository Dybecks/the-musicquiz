import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { addPlayer, addSongs, canAddPlayer, applyPower, buzzIn, judgeBuzz, modeOf, nobodyKnows, placeCurrent, placeFor, setBet, type GameState, type Song } from '../game/engine';
import { mergeSongs } from '../spotify/personalDeck';
import { isLoggedIn } from '../spotify/auth';
import { spotifyBlockedUntil } from '../spotify/api';
import { songsFromLinks } from '../spotify/listening';
import { cleanTrackIds } from '../spotify/songLinks';
import { openHost, type HostLink, type HostStatus } from './connection';
import {
  HOST_ID,
  NO_LIVE,
  applyMessage,
  cleanSongs,
  clearVotes,
  countSongs,
  claimOwnPlayers,
  dropMissingTeams,
  followTeams,
  freeName,
  soloPlayers,
  isKicked,
  kickMember,
  KICKED_REASON,
  letBackIn,
  majorityWantsNext,
  moveMember,
  nextRuleOf,
  turnOf,
  voteNext,
  newRoomCode,
  pickAvatar,
  roomView,
  viewFor,
  setConnected,
  setWatching,
  cleanTeamName,
  teamDecision,
  sharedPlacements,
  allDueled,
  allRanked,
  finishDuel,
  finishSong,
  unlockAnswers,
  powerRequest,
  betRequest,
  teamOf,
  mayReplayIntro,
  buzzRequest,
  everyoneSkips,
  voteSkip,
  verdictVotes,
  teamRename,
  teamsOf,
  listeners,
  type Audio,
  type ClientMessage,
  type Command,
  type Decision,
  type Live,
  type NextRule,
  type Room,
  type Team,
} from './protocol';
import { msg as texts } from '../i18n';
import { readJson, readStored, writeStored } from '../lib/storage';

const ROOM_KEY = 'mq.room';
const HOST_NAME_KEY = 'mq.hostName';
/** Set when the host stopped sharing: no room is opened by itself until they share again. */
const SHARING_OFF_KEY = 'mq.sharingOff';

const sharingOff = () => readStored(SHARING_OFF_KEY) === '1';
const setSharingOff = (off: boolean) => writeStored(SHARING_OFF_KEY, off ? '1' : null);
const hostName = () => readStored(HOST_NAME_KEY) || texts().app.defaultHost;

function loadRoom(): Room | null {
  try {
    const room = readJson<Room>(ROOM_KEY);
    // After a reload nobody but the host is connected until their phone reconnects.
    return room?.code
      ? { ...room, members: room.members.map((m) => ({ ...m, connected: m.id === HOST_ID, locked: false })) }
      : null;
  } catch {
    return null;
  }
}

export interface HostRoom {
  room: Room | null;
  status: HostStatus | null;
  decision: Decision;
  teams: Team[];
  /** Everyone for themselves: the teams are single players. */
  solo: boolean;
  /** Opens a room with a new code. */
  share: () => void;
  /** Closes the room and tells the phones. */
  stop: (reason?: string) => void;
  /** The host's own device as a member: choose a team, vote, lock in, change name. */
  act: (msg: ClientMessage) => void;
  /** The host's device is the TV screen, where nobody votes (or no longer is). */
  watch: (on: boolean) => void;
  /** What the host's screen shows right now (song playing, tapped spot), for the phones. */
  setLive: (live: Live) => void;
  /** Takes the songs phones sent before the start, to put in the new game's deck. */
  takePending: () => Song[];
  /** Another game with the same players: the songs their phones sent join that one too. */
  repeatSongs: () => void;
  /** Removes a member (not the host); they can't join again until let back in. */
  kick: (memberId: string) => void;
  letBackIn: (memberId: string) => void;
  /** Puts a member on a team (or on none). */
  move: (memberId: string, teamId: string | null) => void;
  /** Renames a team, for the host. */
  renameTeam: (teamId: string, name: string) => void;
  /** The game screen carries out what phones ask (next song, play, pause); returns an unsubscribe function. */
  onCommand: (fn: (cmd: Command, memberId: string) => void) => () => void;
  setNextRule: (rule: NextRule) => void;
  /** The song playing here and where it is, for the phones that play the music themselves. */
  setAudio: (audio: Audio | null) => void;
}

/**
 * The host side of shared play. Lives for as long as the room is open: in
 * setup (the lobby), through the game and on to the next one. Keeps the room
 * (members, teams, votes), sends every change to all phones as it happens,
 * places the team's guess once all its members have locked in, and adds the
 * songs phones send.
 */
export function useHostRoom(
  game: GameState | null,
  setGame: Dispatch<SetStateAction<GameState | null>>,
  lobby: Team[],
  /** Gives a team a new name, in the game and in setup. */
  onRenameTeam: (teamId: string, name: string) => void,
  /** Open a room by itself, so the code is always there (not while this device joins someone else's game). */
  autoOpen = true,
  /** Everyone for themselves: `lobby` is only the players without a phone, and each phone is one more. */
  lobbySolo = false,
): HostRoom {
  const [room, setRoom] = useState<Room | null>(loadRoom);
  const [off, setOff] = useState(sharingOff);
  const [status, setStatus] = useState<HostStatus | null>(null);
  const [live, setLiveState] = useState<Live>(NO_LIVE);
  const [audio, setAudio] = useState<Audio | null>(null);
  const link = useRef<HostLink | null>(null);
  /** Pasted song links waiting to be looked up, one paste after another. */
  const linkQueue = useRef<Promise<unknown>>(Promise.resolve());
  const solo = game ? !!game.solo : lobbySolo;
  /** Before the start of a game of everyone for themselves, who has joined is who plays. */
  const members = solo && !game ? room?.members : undefined;
  const teams = useMemo(() => teamsOf(game, solo ? soloPlayers(lobby, members ?? []) : lobby), [game, lobby, solo, members]);
  const commandHandler = useRef<((cmd: Command, memberId: string) => void) | null>(null);
  const latest = useRef({ game, teams, room, onRenameTeam });
  latest.current = { game, teams, room, onRenameTeam };
  const code = room?.code ?? null;

  const receiveSongs = useCallback(
    (memberId: string, raw: unknown, skipped = 0) => {
      const songs = cleanSongs(raw);
      if (songs.length === 0) {
        if (skipped) link.current?.sendTo(memberId, { type: 'songs-added', added: 0, skipped });
        return;
      }
      const g = latest.current.game;
      let added: number;
      if (g && g.phase !== 'finished') {
        const next = addSongs(g, songs, g.refill);
        added = next.deck.length - g.deck.length;
        // Put the new songs into the deck the game has now, even if it moved on meanwhile.
        setGame((cur) => (cur && cur.phase !== 'finished' ? addSongs(cur, songs, cur.refill) : cur));
      } else {
        const pending = latest.current.room?.pending ?? [];
        added = mergeSongs(pending, songs).length - pending.length;
        setRoom((r) => (r ? { ...r, pending: mergeSongs(r.pending ?? [], songs) } : r));
      }
      setRoom((r) => (r ? { ...countSongs(r, memberId, added), sent: mergeSongs(r.sent ?? [], songs) } : r));
      link.current?.sendTo(memberId, { type: 'songs-added', added, ...(skipped ? { skipped } : {}) });
    },
    [setGame],
  );

  // Open the connection for the room's code (also after a reload).
  useEffect(() => {
    if (!code) return;
    const l = openHost(code, {
      onStatus: (s) => {
        // Trying again after an error: it still holds until the room is open.
        setStatus((cur) => (s.kind === 'opening' && cur?.kind === 'error' ? cur : s));
        if (s.kind === 'taken') setRoom((r) => (r ? { ...r, code: newRoomCode() } : r));
      },
      onMessage: (memberId, msg) => {
        if (memberId === HOST_ID) return; // A phone can't pretend to be the host.
        if (isKicked(latest.current.room, memberId)) return link.current?.dismiss(memberId, KICKED_REASON);
        if (msg.type === 'songs') return receiveSongs(memberId, msg.songs);
        if (msg.type === 'song-links') {
          const ids = cleanTrackIds(msg.ids);
          if (ids.length === 0) return;
          // One paste at a time, so two phones don't send a burst of requests to Spotify together.
          linkQueue.current = linkQueue.current
            .then(() => songsFromLinks(ids, isLoggedIn() && !spotifyBlockedUntil()))
            .then(({ songs, skipped }) => receiveSongs(memberId, songs, skipped))
            .catch(() => link.current?.sendTo(memberId, { type: 'songs-added', added: 0, skipped: ids.length }));
          return;
        }
        if (msg.type === 'next' || msg.type === 'play' || msg.type === 'replay') {
          const r = latest.current.room;
          // Only members in the room, not just anyone who connects, and as the host allows.
          if (!r?.members.some((m) => m.id === memberId)) return;
          const rule = nextRuleOf(r);
          if (rule === 'host') return;
          if (msg.type === 'next' && rule === 'majority') {
            if (typeof msg.turn === 'string') setRoom((cur) => (cur ? voteNext(cur, memberId, msg.turn, msg.want !== false) : cur));
            return;
          }
          commandHandler.current?.(msg, memberId);
          return;
        }
        if (msg.type === 'skip') {
          if (typeof msg.turn === 'string') setRoom((r) => (r ? voteSkip(r, memberId, msg.turn, msg.want === true) : r));
          return;
        }
        if (msg.type === 'bet') {
          const r = latest.current.room;
          const amount = r ? betRequest(r, latest.current.game, memberId, msg) : null;
          const teamId = r && teamOf(r, memberId);
          if (amount !== null && teamId) setGame((g) => (g ? setBet(g, amount, teamId) : g));
          return;
        }
        if (msg.type === 'intro') {
          const r = latest.current.room;
          if (r && mayReplayIntro(r, latest.current.game, memberId)) commandHandler.current?.(msg, memberId);
          return;
        }
        if (msg.type === 'power') {
          const r = latest.current.room;
          const req = r && powerRequest(r, latest.current.game, memberId, msg);
          if (req) setGame((g) => (g ? applyPower(g, req.power, req.target) : g));
          return;
        }
        if (msg.type === 'buzz') {
          const r = latest.current.room;
          const req = r && buzzRequest(r, latest.current.game, memberId);
          if (req) setGame((g) => (g ? buzzIn(g, req.playerId, req.by) : g));
          return;
        }
        if (msg.type === 'team-name') {
          const { room: r, teams: t } = latest.current;
          const rename = r && teamRename(r, t, memberId, msg.name);
          if (rename) latest.current.onRenameTeam(rename.teamId, rename.name);
          return;
        }
        if (msg.type === 'join') {
          const { room: r, game: g } = latest.current;
          const m = r?.members.find((x) => x.id === memberId);
          if (!m || !g?.solo) return;
          // Someone who left comes back to the player they were.
          if (!g.players.some((p) => p.id === memberId) && !canAddPlayer(g)) return;
          setGame((cur) => (cur ? addPlayer(cur, memberId, freeName(m.name, cur.players.map((p) => p.name))) : cur));
          setRoom((cur) => (cur ? moveMember(cur, memberId, memberId, [{ id: memberId, name: m.name }]) : cur));
          return;
        }
        setRoom((r) => (r ? applyMessage(r, latest.current.game, memberId, msg, latest.current.teams) : r));
      },
      onLeave: (memberId) => setRoom((r) => (r ? setConnected(r, memberId, false) : r)),
    });
    link.current = l;
    return () => {
      l.close();
      if (link.current === l) link.current = null;
    };
  }, [code, receiveSongs]);

  useEffect(() => {
    writeStored(ROOM_KEY, room && JSON.stringify(room));
  }, [room]);

  // A team removed in setup: its members choose again, and the others keep their team.
  const lastTeams = useRef({ teams, solo });
  const inLobby = !game;
  useEffect(() => {
    const before = lastTeams.current;
    lastTeams.current = { teams, solo };
    setRoom((r) => {
      if (!r) return r;
      // Everyone for themselves: ids say who is who, so nothing moves.
      if (solo) return inLobby ? claimOwnPlayers(r) : dropMissingTeams(r, teams);
      return before.solo ? dropMissingTeams(r, teams) : followTeams(r, before.teams, teams);
    });
  }, [teams, solo, inLobby]);

  // A new song, turn or game: everyone votes afresh.
  // A second try (power-up 'retry') is a fresh vote too, and so is a card more on the timeline
  // (power-up 'grab'): the spots after it are other spots then.
  const turnKey = game
    ? `${game.round}:${game.currentPlayerIndex}:${game.phase}:${game.current?.id ?? ''}:${game.powers?.missedSlot ?? ''}:${game.players[game.currentPlayerIndex]?.timeline.length}`
    : 'lobby';
  const lastTurn = useRef(turnKey);
  /** The turn the votes in the room are for: behind `turnKey` until they have been cleared. */
  const [votesFor, setVotesFor] = useState(turnKey);
  /** The New Year quiz: which of the month's songs plays. After the first, the answers so far stay. */
  const songStep = game?.phase === 'guessing' ? (game.newYear?.step ?? 0) : 0;
  useEffect(() => {
    if (lastTurn.current === turnKey) return;
    lastTurn.current = turnKey;
    setVotesFor(turnKey);
    setRoom((r) => (r ? (songStep ? unlockAnswers(r, songStep) : clearVotes(r)) : r));
  }, [turnKey, songStep]);

  // Most of the players want the next song: on to it.
  const nextNow = !!room && !!game && majorityWantsNext(room, game);
  useEffect(() => {
    if (nextNow && game) commandHandler.current?.({ type: 'next', turn: turnOf(game) }, HOST_ID);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextNow]);

  // Name that song: every player with a phone wants to skip it. Never with votes left from the song before.
  const skipNow = !!room && !!game && votesFor === turnKey && everyoneSkips(room, game);
  const songId = game?.current?.id;
  useEffect(() => {
    // Someone may have buzzed in at the same moment: that goes first.
    if (skipNow) setGame((g) => (g && g.current?.id === songId && !g.buzzer ? nobodyKnows(g) : g));
  }, [skipNow, songId, setGame]);

  // Name that song: most of those who judge agree on the answer. Never with votes from another song.
  const verdict = room && game?.buzzer && votesFor === turnKey ? verdictVotes(room.members, game).decided : null;
  useEffect(() => {
    if (verdict !== null) setGame((g) => (g && g.current?.id === songId ? judgeBuzz(g, verdict) : g));
  }, [verdict, songId, setGame]);

  // The New Year quiz: all have locked in, on to the next song or the month's list. Never with
  // locks left from the song before.
  const songRanked = !!game?.newYear && votesFor === turnKey && allRanked(room, game);
  useEffect(() => {
    if (songRanked) setGame((g) => (g && g.current?.id === songId ? finishSong(latest.current.room, g) : g));
  }, [songRanked, songId, setGame]);

  // The streaming duel: all have locked in, on to the numbers. Never with locks left from the pair before.
  const dueled = !!game?.duel && votesFor === turnKey && allDueled(room, game);
  useEffect(() => {
    if (dueled) setGame((g) => (g && g.current?.id === songId ? finishDuel(latest.current.room, g) : g));
  }, [dueled, songId, setGame]);

  const decision: Decision = room && game && modeOf(game) !== 'shared' ? teamDecision(room, game) : { kind: 'none' };

  // The whole team locked in: that's the guess. Only when the decision changes, not when the
  // turn does: votes from before a second try (power-up 'retry') must not be placed again.
  const placeSlot = decision.kind === 'place' ? decision.slot : null;
  const placeAnswer = decision.kind === 'place' ? decision.answer : null;
  useEffect(() => {
    if (placeSlot === null) return;
    setGame((g) => (g && g.phase === 'guessing' ? placeCurrent(g, placeSlot, placeAnswer) : g));
  }, [placeSlot, placeAnswer, setGame]);

  // Same song for every team: each team's guess goes in as soon as that team has locked in,
  // whatever the others do. Never with votes left from the song before.
  const placements = room && game && votesFor === turnKey ? sharedPlacements(room, game) : [];
  const placementsKey = placements.map((p) => `${p.playerId}:${p.slot}:${p.answer}`).join(',');
  useEffect(() => {
    if (placements.length) setGame((g) => g && placements.reduce((s, p) => placeFor(s, p.playerId, p.slot, p.answer), g));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placementsKey, turnKey, setGame]);

  // Every change goes to every phone right away. Also while the PeerJS server
  // can't be reached: phones that came in through the relay still listen.
  const sharing = !!status && status.kind !== 'taken';
  useEffect(() => {
    if (!room || !sharing) return;
    const view = roomView(room, game, teams, live, solo);
    link.current?.broadcast((memberId) => ({ type: 'state', view: viewFor(view, memberId) }));
  }, [room, game, teams, live, solo, sharing, status]);

  // The song goes only to the phones that play the music themselves: the others
  // never get it before the reveal. Sent again when someone starts listening or comes back.
  const listening = room ? listeners(room.members).map((m) => m.id).join(',') : '';
  const sentAudio = useRef(new Map<string, Audio | null>());
  useEffect(() => {
    if (!sharing) return sentAudio.current.clear();
    const now = new Set(listening ? listening.split(',') : []);
    for (const id of [...sentAudio.current.keys()]) if (!now.has(id)) sentAudio.current.delete(id);
    for (const id of now) {
      if (sentAudio.current.has(id) && sentAudio.current.get(id) === audio) continue;
      sentAudio.current.set(id, audio);
      link.current?.sendTo(id, { type: 'audio', audio });
    }
  }, [audio, listening, sharing, status]);

  const share = useCallback(() => {
    setOff(false);
    setSharingOff(false);
    setRoom(
      (r) =>
        r ?? {
          code: newRoomCode(),
          members: [
            {
              id: HOST_ID,
              name: hostName(),
              teamId: null,
              connected: true,
              vote: null,
              locked: false,
              emoji: pickAvatar([]),
            },
          ],
        },
    );
  }, []);

  const stop = useCallback((reason?: string) => {
    // Stopped by the host: stays off. Ended with the game: the next game gets a new code.
    if (reason === 'stopped') {
      setOff(true);
      setSharingOff(true);
    }
    link.current?.close(reason);
    link.current = null;
    setRoom(null);
    setStatus(null);
  }, []);

  // A code is always there, unless the host stopped sharing. While this device
  // has joined someone else's game it hosts nothing.
  useEffect(() => {
    if (autoOpen && !off && !room) share();
    else if (!autoOpen && room) stop();
  }, [autoOpen, off, room, share, stop]);

  const act = useCallback((msg: ClientMessage) => {
    if (msg.type === 'hello') writeStored(HOST_NAME_KEY, msg.name.trim());
    setRoom((r) => {
      if (!r) return r;
      // Rooms from before the host could be a member get one.
      const withHost = r.members.some((m) => m.id === HOST_ID)
        ? r
        : applyMessage(r, null, HOST_ID, { type: 'hello', memberId: HOST_ID, name: hostName() });
      return applyMessage(withHost, latest.current.game, HOST_ID, msg, latest.current.teams);
    });
  }, []);

  const watch = useCallback((on: boolean) => setRoom((r) => (r ? setWatching(r, on) : r)), []);

  const setLive = useCallback(
    (next: Live) => setLiveState((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next)),
    [],
  );

  const takePending = useCallback(() => {
    const songs = room?.pending ?? [];
    if (songs.length) setRoom((r) => (r ? { ...r, pending: [] } : r));
    return songs;
  }, [room]);

  const repeatSongs = useCallback(() => setRoom((r) => (r?.sent?.length ? { ...r, pending: r.sent } : r)), []);

  const kick = useCallback((memberId: string) => {
    if (memberId === HOST_ID) return;
    link.current?.dismiss(memberId, KICKED_REASON);
    setRoom((r) => (r ? kickMember(r, memberId) : r));
  }, []);

  const allowBack = useCallback((memberId: string) => setRoom((r) => (r ? letBackIn(r, memberId) : r)), []);

  const move = useCallback(
    (memberId: string, teamId: string | null) => setRoom((r) => (r ? moveMember(r, memberId, teamId, latest.current.teams) : r)),
    [],
  );

  const renameTeam = useCallback((teamId: string, name: string) => {
    const clean = cleanTeamName(name);
    if (clean && latest.current.teams.some((t) => t.id === teamId)) latest.current.onRenameTeam(teamId, clean);
  }, []);

  const setNextRule = useCallback((rule: NextRule) => setRoom((r) => (r ? { ...r, nextRule: rule } : r)), []);

  const onCommand = useCallback((fn: (cmd: Command, memberId: string) => void) => {
    commandHandler.current = fn;
    return () => {
      if (commandHandler.current === fn) commandHandler.current = null;
    };
  }, []);

  return { room, status, decision, teams, solo, share, stop, act, watch, setLive, takePending, repeatSongs, kick, letBackIn: allowBack, move, renameTeam, onCommand, setNextRule, setAudio };
}
