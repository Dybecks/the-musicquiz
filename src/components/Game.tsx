import { useEffect, useRef, useState, type Dispatch, type SetStateAction, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ANSWER_SECONDS, hasExtra, leadersAtTarget, onePointAway, teamsIn, standings, addSongs, applyPower, buzzIn, changeVerdict, clipMs, isSecret, judgeBuzz, nobodyKnows, correctYear, canPlace, currentPlayer, lockedTeams, longerClip, modeOf, passedTeams, setBet, startClock, timeUp, usesStars, nextTurn, placeCurrent, placeFor, scoreOf, sharedTurn, skipSong, resultFor, startOf, startPositionMs, upNext, waitingForSongs, type GameState, type LastGuess, type Player, type Song } from '../game/engine';
import { fetchBatch, type RefillPlan } from '../spotify/listening';
import {
  createEmbedPlayback,
  createPremiumPlayback,
  BrowserCantPlayError,
  PremiumNeededError,
  createSilentPlayback,
  type Playback,
  type PlaybackKind,
} from '../spotify/playback';
import { createYouTubePlayback } from '../youtube/playback';
import { videoFirst } from '../youtube/videoFirst';
import { coverReason, secondsToVideo } from '../youtube/videoCover';
import { hideNowPlaying, primeNowPlaying, showNowPlaying, unprimeNowPlaying } from '../spotify/nowPlaying';
import { loadFact, type SongFact } from '../facts';
import { loadArtwork } from '../facts/artwork';
import { betterYear } from '../facts/yearCheck';
import { VerdictButtons, VerdictStatus } from './VerdictButtons';
import { SongArt } from './SongArt';
import { MissedSongs } from './MissedSongs';
import { Timeline, type Lock, type Replay } from './Timeline';
import { TV_LAYOUTS, TvBoards, useFitTurn, useTvTop, type TvLayout } from './TvBoards';
import { stripColumns } from './fitBoards';
import { TvStandings } from './TvStandings';
import { useTopOfPage, useTopOfTurn } from './useTopOfPage';
import { useSmoothMove } from './useSmoothMove';
import type { HostRoom } from '../multiplayer/useHostRoom';
import { findTrackUri } from '../spotify/api';
import { HOST_ID, canJudge, teamDecision, spotifyIdOf, gameView, label, activeVoters, hasQuestion, nextRuleOf, nextVoters, nextVotes, readyToLock, skipVotes, turnOf, verdictVotes, votesByAnswer, votesBySlot, type Live } from '../multiplayer/protocol';
import { BonusOutcome, BonusQuestion, SharedBonusOutcome } from './BonusQuestion';
import { PowerUps } from './PowerUps';
import { VerdictList } from './VerdictList';
import { BetPicker, BuzzedFirst, IntroInfo, SpeedClock } from './TurnExtras';
import { BackdropChips } from './backdrop/Backdrop';
import { setBackdropTv } from './backdrop/choice';
import { SettingsGear } from './SettingsGear';
import { FullscreenButton } from './FullscreenButton';
import { SharePanel } from './SharePanel';
import { useCodeHidden } from './RoomCode';
import { JoinQr } from './JoinQr';
import { useWakeLock } from './useWakeLock';
import { msg, useLang, useT, type Messages } from '../i18n';
import { SongNotFoundError } from '../spotify/playback';
import { PlayerBar, type Clock } from './PlayerBar';
import { Rich } from '../i18n/Rich';
import { isLoggedIn } from '../spotify/auth';
import { SOUNDS, playsFrom, saveVideos, savedVideos, showsVideos, skipToPlayable, soundOf, type Sound } from './sound';
import { errorMessage } from '../lib/errors';
import { readStored, writeJson, writeStored } from '../lib/storage';
import { Score } from './Score';

/**
 * Sets the game. With a function when phones may change it at the same moment (every team places at
 * once in mode 'shared'), so that neither change is lost.
 */
type Change = Dispatch<SetStateAction<GameState | null>>;

interface Props {
  state: GameState;
  mode: PlaybackKind;
  onModeChange: (mode: PlaybackKind) => void;
  /** How Spotify plays for this host, for a game that switches to it. */
  spotifyMode: 'premium' | 'embed';
  onChange: Change;
  onQuit: () => void;
  /** Another game with the same music, teams and code. */
  onPlayAgain: () => void;
  /** Phones following the game (see useHostRoom). */
  host: HostRoom;
  /** The place in the header for the gear with the settings. */
  settingsPlace: HTMLElement | null;
}

type SongStatus = 'loading' | 'ready' | 'error';

/** When the TV screen shows the music video: right away, or once the song is revealed. */
type VideoWhen = 'always' | 'countdown' | 'answer';
const VIDEO_WHENS: readonly VideoWhen[] = ['always', 'countdown', 'answer'];
const TV_KEY = 'mq.tv';
const TV_LAYOUT_KEY = 'mq.tvLayout';
const VIDEO_WHEN_KEY = 'mq.videoWhen';
/** Setup.tsx starts the next game with the same time. */
const ANSWER_SECONDS_KEY = 'mq.answerSeconds';
const WRONG_COSTS_KEY = 'mq.wrongCosts';

/** A choice kept in this browser. */
function useStored<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const saved = readStored(key) as T | null;
    return saved && allowed.includes(saved) ? saved : fallback;
  });
  const set = (v: T) => {
    writeStored(key, v);
    setValue(v);
  };
  return [value, set];
}

/** The song this screen is about: the one playing, or the one just revealed. */
const songShown = (s: GameState): Song | null => (s.phase === 'guessing' ? s.current : s.phase === 'revealed' ? (s.lastGuess?.song ?? null) : null);

/** Fetch more songs when this few are left in the deck. */
const REFILL_AT = 6;

/** False once the game was left: an answer that comes after that must not bring the game back. */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}

/**
 * Keeps the deck topped up for lists that are fetched a few songs at a
 * time (playlists): when it runs low, one more batch (one request) is
 * fetched in the background.
 */
function useRefill(state: GameState, onChange: Change): string | null {
  const busy = useRef(false);
  const alive = useAlive();
  const [note, setNote] = useState<string | null>(null);
  const plan = state.refill as RefillPlan | undefined;
  const low = !!plan && state.phase !== 'finished' && state.deck.length <= REFILL_AT;

  useEffect(() => {
    if (!low || !plan || busy.current) return;
    busy.current = true;
    fetchBatch(plan)
      .then(({ songs, plan: next }) => alive.current && onChange((g) => g && addSongs(g, songs, next ?? undefined)))
      .catch((e) => {
        if (!alive.current) return;
        setNote(msg().game.refillFailed(errorMessage(e)));
        onChange((g) => g && { ...g, refill: undefined });
      })
      .finally(() => {
        busy.current = false;
      });
    // Runs again whenever the deck shrinks or the plan changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [low, state.deck.length, plan]);

  return note;
}

/** Songs checked ahead of the one playing (see useYearCheck). */
const YEAR_CHECK_AHEAD = 2;

/**
 * Checks the year of the song playing and the next few against their fun
 * fact (src/facts/yearCheck.ts), and gives a song the fact's year when the
 * card's is later than the song. Songs further ahead are checked while
 * earlier ones play, so their cards are right before they come up.
 */
function useYearCheck(state: GameState, onChange: Change): void {
  const alive = useAlive();
  const checked = useRef(new Set<string>());
  const songs = [state.current, ...state.deck.slice(0, YEAR_CHECK_AHEAD)];
  const key = songs.map((s) => s?.id ?? '').join('|');
  useEffect(() => {
    if (state.phase === 'finished') return;
    for (const song of songs) {
      if (!song || checked.current.has(song.id)) continue;
      checked.current.add(song.id);
      betterYear(song)
        .then((year) => {
          if (year === null || !alive.current) return;
          onChange((g) => g && correctYear(g, song.id, year));
        })
        .catch(() => {});
    }
    // Runs again when the song playing or the next ones change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export function Game({ state, mode, onModeChange, spotifyMode, onChange, onQuit, onPlayAgain, host, settingsPlace }: Props) {
  const t = useT();
  const tg = t.game;
  const refillNote = useRefill(state, onChange);
  useYearCheck(state, onChange);
  const question = hasQuestion(state) ? state.question! : null;
  // The host on the team whose turn it is votes like everyone else on it.
  const hostMember = host.room?.members.find((m) => m.id === HOST_ID);
  /** Mode 'buzz': no turns and no timelines to place on; the first to buzz in answers out loud. */
  const buzzMode = modeOf(state) === 'buzz';
  /** Mode 'shared': no turns either; every team places the song at the same time, and all timelines are on this screen. */
  const sharedMode = modeOf(state) === 'shared';
  /** The TV screen: the music video big, and every team's timeline. For a host who isn't playing. */
  const [tvSetting, setTvSetting] = useStored<'on' | 'off'>(TV_KEY, 'off', ['on', 'off']);
  const tv = tvSetting === 'on';
  useEffect(() => {
    setBackdropTv(tv);
    return () => setBackdropTv(false);
  }, [tv]);
  const [codeHidden] = useCodeHidden();
  const [tvLayout, setTvLayout] = useStored<TvLayout>(TV_LAYOUT_KEY, 'side', TV_LAYOUTS);
  const main = useTvTop(tv);
  /** The TV screen's answer: it takes the timelines' place beside the video, in every layout. */
  const tvAnswer = tv && state.phase === 'revealed';
  useWakeLock(true);
  useFitTurn(main, tv && (tvAnswer || tvLayout !== 'side'));
  useSmoothMove(main, tv, tvAnswer);
  // Nobody votes on the TV screen, so a host who is on a team isn't waited for there.
  const { watch } = host;
  const hostHere = !!hostMember;
  useEffect(() => {
    if (hostHere) watch(tv);
  }, [watch, hostHere, tv]);
  /** The song must not be given away: the teams are guessing, or it was missed and is up for stealing. */
  const secret = state.phase === 'guessing' || (state.phase === 'revealed' && isSecret(state.lastGuess));
  /** Mode 'shared': the team picked here to place for. */
  const [placingFor, setPlacingFor] = useState<string | null>(null);
  /** Mode 'shared' with turns: the team placing now. */
  const turnTeam = state.players.find((p) => p.id === sharedTurn(state));
  const focus = sharedMode && !tv ? sharedFocus(state, host.room, placingFor) : null;
  /** The team this screen is about: the one whose turn it is, or in mode 'shared' the one that places here. */
  const player = focus ?? currentPlayer(state);
  const hostVoting = !!hostMember && hostMember.teamId === player.id && canPlace(state, player.id) && (!sharedMode || !!focus);
  // Phones' votes in mode 'shared' stay off this screen, often a TV: the other teams would see them.
  const voters = host.room && state.phase === 'guessing' && !sharedMode ? activeVoters(host.room, state) : null;
  const votes = voters ? votesBySlot(voters) : undefined;
  const answerVotes = voters ? votesByAnswer(voters) : undefined;
  const decision = sharedMode && host.room ? (focus ? teamDecision(host.room, state, focus.id) : ({ kind: 'none' } as const)) : host.decision;
  /** The turn that the host has chosen to answer here although the team has phones. */
  const [answeringFor, setAnsweringFor] = useState<string | null>(null);
  const answerTurn = turnOf(state);
  /** The team answers on its phones: a tap here must not decide for it by mistake, least of all from a host on another team. */
  const phonesAnswer = !tv && !sharedMode && !hostVoting && decision.kind !== 'none' && answeringFor !== answerTurn;
  useTopOfTurn(!tv && state.phase === 'guessing' ? answerTurn : null);
  const embedHost = useRef<HTMLDivElement>(null);
  const [videosSetting, setVideosSetting] = useState(savedVideos);
  /** Songs with a music video show it. */
  const videoMode = showsVideos(videosSetting, tv);
  const sound = soundOf(mode, videoMode);
  /** The TV screen with music videos plays nothing else. */
  const videosOnly = tv && videoMode;
  /** How Spotify last played in this game: it may have had to change to the hidden player. */
  const lastSpotify = useRef<PlaybackKind | null>(null);
  if (mode === 'premium' || mode === 'embed') lastSpotify.current = mode;
  const songsLeft = [state.current, ...state.deck].filter((s): s is Song => !!s);
  const loggedIn = isLoggedIn();
  const pickSound = (to: Sound) => {
    const spotify = lastSpotify.current ?? spotifyMode;
    // With music videos, songs without one play from Spotify, unless the whole game is from YouTube.
    const fillsIn = to === 'video' && (!!lastSpotify.current || songsLeft.some((s) => !s.youtubeId));
    const song = state.phase === 'guessing' ? state.current : null;
    const plays = !song || playsFrom(to, song, loggedIn) || (fillsIn && !tv && playsFrom('spotify', song, loggedIn));
    // The song would be skipped, and with it what the teams have answered so far.
    if (!plays && !window.confirm(t.sound.confirmSkip)) return;
    const videos = to === 'video' ? 'on' : 'off';
    saveVideos(videos);
    setVideosSetting(videos);
    if (to === 'youtube') onModeChange('youtube');
    if (to === 'spotify' || fillsIn) onModeChange(spotify);
  };
  const [videoWhen, setVideoWhen] = useStored<VideoWhen>(VIDEO_WHEN_KEY, 'always', VIDEO_WHENS);
  const videoHost = useRef<HTMLDivElement>(null);
  /** Songs that can't be played are skipped: there is no Skip on the TV screen, and many songs have no video. */
  const skipsMissing = useRef(false);
  skipsMissing.current = tv || mode === 'youtube';
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [songStatus, setSongStatus] = useState<SongStatus>('loading');
  const [songError, setSongError] = useState<string | null>(null);
  /** The song isn't on Spotify: skipping it helps. */
  const [songMissing, setSongMissing] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  /** The answer picked here for the bonus question (extras 'bonus' and 'decades'). */
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  /** The Spotify embed is opened above the bar (it shows the title). */
  const [showPlayer, setShowPlayer] = useState(false);
  const [progress, setProgress] = useState<Clock>(() => ({ positionMs: 0, durationMs: 0, at: performance.now() }));
  /** Play was tapped and the player hasn't answered yet. */
  const [starting, setStarting] = useState(false);
  /** Bumped by "Try again" to load the song again. */
  const [attempt, setAttempt] = useState(0);
  /** Bumped to start the player again, when it didn't start. */
  const [playerTry, setPlayerTry] = useState(0);
  /** The loaded song's Spotify track or YouTube video, for phones that play the music themselves. */
  const [source, setSource] = useState<{ spotifyId?: string; youtubeId?: string } | null>(null);

  /** Spotify's browser player doesn't work here, so the hidden player took over: said until the game is left. */
  const [clipsNote, setClipsNote] = useState<string | null>(null);
  /** Carries on with the hidden player when Spotify's own can't play here. Says whether it did. */
  const switchPlayer = (e: unknown) => {
    if (!(e instanceof PremiumNeededError || e instanceof BrowserCantPlayError)) return false;
    if (e instanceof BrowserCantPlayError) setClipsNote(e.message);
    onModeChange('embed');
    return true;
  };

  /** The song can't be played: skipped where that is the only way on, if a later one can be. */
  const cannotPlay = (e: unknown) => {
    const now = latestState.current;
    const loggedIn = isLoggedIn();
    // Without a login, looking up a song fails in another way than a song Spotify doesn't have.
    const missing = e instanceof SongNotFoundError || (soundRef.current === 'spotify' && !!now.current && !playsFrom('spotify', now.current, loggedIn));
    if (missing && skipsMissing.current && now.phase === 'guessing' && now.deck.some((s) => playsFrom(soundRef.current, s, loggedIn))) {
      onChange(skipToPlayable(now, (s) => playsFrom(soundRef.current, s, loggedIn)));
      return;
    }
    setSongStatus('error');
    setSongError(errorMessage(e));
    setSongMissing(missing);
  };

  // Create the player for the chosen mode.
  useEffect(() => {
    let cancelled = false;
    let created: Playback | null = null;
    setPlayback(null);
    setPlaybackError(null);
    setPlaying(false);
    setSongError(null);
    const usual = () =>
      mode === 'premium'
        ? createPremiumPlayback()
        : mode === 'embed'
          ? createEmbedPlayback(embedHost.current!)
          : mode === 'youtube'
            ? createYouTubePlayback(embedHost.current!)
            : Promise.resolve(createSilentPlayback());
    // Music videos switched on: songs with a video play as the video, the rest as usual.
    const withVideos = async () => {
      const fallback = await usual();
      try {
        return videoFirst(await createYouTubePlayback(videoHost.current!, { video: true }), fallback);
      } catch {
        return fallback;
      }
    };
    // With music videos, the TV screen plays only those, with their own sound: no Spotify.
    const make = videosOnly ? createYouTubePlayback(videoHost.current!, { video: true }) : videoMode ? withVideos() : usual();
    make
      .then((p) => {
        if (cancelled) return p.destroy();
        created = p;
        p.onStateChange(setPlaying);
        p.onProgress((pr) => setProgress({ ...pr, at: performance.now() }));
        p.onUnavailable?.((e) => {
          if (latestState.current.phase === 'guessing') cannotPlay(e);
          else if (latestState.current.phase === 'finished') setReplay((r) => r && { ...r, loading: false, error: errorMessage(e) });
        });
        setPlayback(p);
      })
      .catch((e) => {
        if (cancelled) return;
        // No Premium after all (Spotify only says so here), or a browser Spotify can't play in.
        if (!switchPlayer(e)) setPlaybackError(errorMessage(e));
      });
    return () => {
      cancelled = true;
      created?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, videosOnly, videoMode, playerTry]);

  // Load each new song as it is drawn.
  const songId = state.phase === 'guessing' ? state.current?.id : undefined;

  /** The player that has a song loaded. */
  const loadedIn = useRef<Playback | null>(null);

  useEffect(() => {
    // At the answer the song plays on. It is loaded then only if it wasn't yet, as when the host just switched player.
    const song = songShown(state);
    if (!playback || !song || (!songId && loadedIn.current === playback)) return;
    loadedIn.current = null;
    let cancelled = false;
    setSongStatus('loading');
    setSongError(null);
    setSongMissing(false);
    setPlaying(false);
    setShowPlayer(false);
    setProgress({ positionMs: 0, durationMs: 0, at: performance.now() });
    setSource(null);
    // Where the song starts: the player starts it right there, so nothing of the beginning is heard.
    const songStart = startOf(state);
    const roll = Math.random();
    playback
      .prepare(song, songStart === 'beginning' ? undefined : (durationMs) => startPositionMs(songStart, durationMs, roll))
      .then(() => {
        if (cancelled) return;
        loadedIn.current = playback;
        setSongStatus('ready');
        void autoStart(playback, song.id);
        // Already looked up by prepare, so this costs no request.
        if (playback.kind === 'youtube') setSource(song.youtubeId ? { youtubeId: song.youtubeId } : null);
        else if (playback.kind !== 'none')
          void findTrackUri(song)
            .then((uri) => {
              const spotifyId = spotifyIdOf(uri);
              if (!cancelled && spotifyId) setSource({ spotifyId });
            })
            .catch(() => {});
      })
      .catch((e) => {
        if (!cancelled) cannotPlay(e);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, songId, attempt]);

  // Report "Mystery song" to lock screens and AirPlay/Bluetooth receivers while
  // the song is hidden; their play/pause buttons still control the real song.
  const playbackRef = useRef<Playback | null>(null);
  playbackRef.current = playback;
  /** No sound: the game was started without music (music videos still play). */
  const silent = playback ? playback.kind === 'none' : mode === 'none';
  const hidden = secret && !silent && !!playback && songStatus === 'ready';
  useEffect(() => {
    if (!hidden) return showNowPlaying();
    hideNowPlaying(playing, {
      play: () => void playbackRef.current?.play().catch(() => {}),
      pause: () => void playbackRef.current?.pause().catch(() => {}),
    });
  }, [hidden, playing, songId]);
  useEffect(() => () => showNowPlaying(), []);

  // Look up the fun fact and the picture while the song plays, so they're ready at the reveal.
  useEffect(() => {
    if (songId && state.current) {
      void loadFact(state.current);
      void loadArtwork(state.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songId]);

  // ---- The result page: any song on the timelines can be heard again.
  const [replay, setReplay] = useState<{ id: string; loading: boolean; error?: string } | null>(null);
  /** Counts what was asked for, so a song that loads slowly doesn't start over a later one. */
  const replayRun = useRef(0);
  /** False when the last tap was to stop. */
  const replayWanted = useRef(false);
  /** One song is loaded at a time: the players can't tell which of two loads was the last. */
  const replayLoad = useRef<Promise<void>>(Promise.resolve());
  const replaySong = state.phase === 'finished' && replay && !replay.error ? state.players.flatMap((p) => p.timeline).find((s) => s.id === replay.id) : undefined;
  /** Its music video shows in a corner while it plays. */
  const replayVideo = videoMode && !!replaySong?.youtubeId && (playing || !!replay?.loading);
  const canReplay = (s: Song) =>
    (videoMode && !!s.youtubeId) || (!videosOnly && mode !== 'none' && playsFrom(mode === 'youtube' ? 'youtube' : 'spotify', s, loggedIn));
  const toggleReplay = async (song: Song) => {
    if (!playback) return;
    const run = ++replayRun.current;
    const again = replay?.id === song.id && !replay.error;
    if (again && replay.loading) {
      // Changed their mind before it started.
      replayWanted.current = false;
      setReplay(null);
      void playback.stop();
      return;
    }
    try {
      if (again) return void (await (playing ? playback.pause() : playback.play()));
      replayWanted.current = true;
      setReplay({ id: song.id, loading: true });
      setPlaying(false);
      const load = replayLoad.current.catch(() => {}).then(() => (run === replayRun.current ? playback.prepare(song) : undefined));
      replayLoad.current = load;
      await load;
      if (run !== replayRun.current) return;
      // The song that won is still loaded, where it was stopped.
      if (playback.kind === 'youtube') await playback.seek(0);
      await playback.play();
      // The player says that it plays a moment later.
      await new Promise((r) => setTimeout(r, 400));
      if (run === replayRun.current) setReplay({ id: song.id, loading: false });
      // Left or given up while it was starting.
      else if (!replayWanted.current) void playback.stop();
    } catch (e) {
      if (run !== replayRun.current) return;
      setReplay(switchPlayer(e) ? null : { id: song.id, loading: false, error: errorMessage(e) });
    }
  };
  const replayView: Replay | undefined =
    state.phase === 'finished' && playback
      ? {
          songs: state.players.flatMap((p) => p.timeline).filter(canReplay).map((s) => s.id),
          id: replaySong?.id ?? null,
          playing,
          loading: !!replay?.loading,
          onToggle: (song: Song) => void toggleReplay(song),
        }
      : undefined;

  /** The song's music video is loaded, to show. */
  const video = videoMode && songStatus === 'ready' && !!playback?.video;
  /**
   * The TV screen's answer in mode 'buzz': the video was covered until now and there are no timelines
   * to compare, so it gets the room of the biggest layout, with the answer in the column beside it.
   */
  const bigVideo = tvAnswer && buzzMode && video;
  /** The music plays in an embedded player (Spotify's or YouTube's) that can be opened from the player bar. */
  const embedded = (mode === 'embed' || mode === 'youtube') && !videosOnly && !video;
  /** Songs left with a music video, for the TV screen. */
  const videosLeft = songsLeft.some((s) => s.youtubeId);
  /** Songs left that can be played from there. */
  const canPick = (from: Sound) => from === sound || songsLeft.some((s) => playsFrom(from, s, loggedIn));
  // The video gives the title away: in the modes that ask for it, it waits for the answer.
  const videoForced = buzzMode || hasExtra(state, 'bonus') || modeOf(state) === 'intro';
  const videoCover = coverReason({
    guessing: secret,
    always: videoWhen === 'always',
    atAnswer: videoWhen === 'answer' || videoForced,
    showsTitle: state.current?.youtubeShowsTitle,
    playing,
    positionMs: progress.positionMs,
    durationMs: progress.durationMs,
  });
  const videoHidden = videoCover !== null;
  /** Said on the cover while the teams guess, so a covered video doesn't look broken. */
  const coverNote =
    state.phase !== 'guessing' || songStatus !== 'ready'
      ? null
      : !video
        ? null
        : videoCover === 'answer'
          ? t.tv.coverAtAnswer
          : videoCover === 'title'
            ? t.tv.coverShowsTitle
            : videoCover === 'paused'
              ? t.tv.coverPaused
              : videoCover === 'opening'
                ? t.tv.coverOpening(secondsToVideo(progress.positionMs))
                : videoCover === 'closing'
                  ? t.tv.coverClosing
                  : null;
  /** This song shows its video, or will once it is loaded. */
  const videoComing = video || (songStatus === 'loading' && !!state.current?.youtubeId);
  /**
   * On the normal screen the video's place is taken only when there is something to see in it: not in
   * the modes where the video waits for the answer, nor for a song without one. The TV screen keeps it.
   */
  const stageHidden = state.phase === 'finished' || (!tv && (state.phase === 'revealed' ? !video : videoCover === 'answer' || !videoComing));
  /** Why this song has no video, in the modes where the others show theirs while the teams guess. */
  const noVideoNote = videoMode && !tv && !silent && !video && songStatus === 'ready' && !videoForced && videoWhen !== 'answer';
  const showLabel =
    mode === 'youtube' ? (showPlayer ? tg.hideYouTube : tg.showYouTube) : showPlayer ? tg.hideSpotify : tg.showSpotify;

  /**
   * Start each new song by itself once it is loaded. Not right after the page
   * was (re)loaded: browsers only allow sound once someone has tapped the page.
   * A refused start leaves the Play button, and says why.
   */
  const autoStart = async (p: Playback, id: string) => {
    if (p.kind === 'none') return;
    const tapped = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
    // Not over a team that is answering (the host switched players meanwhile).
    if (!tapped || latestState.current.buzzer) return;
    setStarting(true);
    try {
      await p.play();
      // The game was won while the song was starting.
      if (latestState.current.phase === 'finished') void p.stop();
    } catch (e) {
      // The host switched to another player meanwhile.
      if (playbackRef.current !== p) return;
      // The Play button is still there. Say why it didn't start, unless the song was skipped meanwhile.
      const now = latestState.current;
      if (now.phase === 'guessing' && now.current?.id === id && !switchPlayer(e)) setSongError(errorMessage(e));
    } finally {
      // A skipped song's start ends late: the next song has its own.
      if (songShown(latestState.current)?.id === id) setStarting(false);
    }
  };

  /** `fromPhone`: asked for by a phone, so not inside a tap on this screen. */
  const togglePlay = async (fromPhone = false) => {
    if (!playback) return;
    // Start the silent cover inside the click: Safari won't start it later.
    const priming = !playing && hidden && !fromPhone;
    if (priming) primeNowPlaying();
    setStarting(true);
    try {
      if (playing) await playback.pause();
      else {
        // The intro challenge always plays from the start.
        if (intro) await seek(0);
        await playback.play();
      }
      if (playback.kind === 'none') setPlaying(!playing);
      setSongError(null);
    } catch (e) {
      if (priming) unprimeNowPlaying();
      if (playbackRef.current === playback && !switchPlayer(e)) setSongError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  const seek = async (ms: number) => {
    if (!playback) return;
    // Show the new spot right away; the player's next report corrects it.
    setProgress((p) => ({ ...p, positionMs: ms, at: performance.now() }));
    try {
      await playback.seek(ms);
      setSyncTick((n) => n + 1);
    } catch (e) {
      setSongError(errorMessage(e));
    }
  };

  // ---- Speed round: the clock starts with the song, and the turn is lost when it runs out.
  const gameMode = modeOf(state);
  const latestState = useRef(state);
  latestState.current = state;
  useEffect(() => {
    if (gameMode === 'speed' && playing && state.phase === 'guessing' && state.deadline === undefined) onChange(startClock(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameMode, playing, state.phase, state.deadline]);
  useEffect(() => {
    if (gameMode !== 'speed' || state.phase !== 'guessing' || state.deadline === undefined) return;
    const timer = setTimeout(() => {
      const late = timeUp(latestState.current);
      if (late !== latestState.current) onChange(late);
    }, Math.max(0, state.deadline - Date.now()) + 50);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameMode, state.phase, state.deadline]);

  // ---- Name that song: the song pauses while the team that buzzed in answers, and the
  // answer shows on this screen only when asked for, so the team can't read it off, and only
  // for a host on another team: otherwise whoever buzzed may be the one using this screen.
  const buzzedBy = state.buzzer?.playerId;
  const [showAnswer, setShowAnswer] = useState(false);
  // The host on a team buzzes in only for that team, and judges only other teams' answers,
  // like a phone. "Show every team" brings back the buttons for all teams, when needed.
  const hostTeamId = buzzMode && host.room ? (hostMember?.teamId ?? null) : null;
  const [allTeams, setAllTeams] = useState(false);
  const ownTeamOnly = !!hostTeamId && !allTeams;
  const hostJudges = !ownTeamOnly || (!!state.buzzer && canJudge(host.room!.members, state, HOST_ID));
  const mayShowAnswer = hostJudges && !!hostTeamId && hostTeamId !== buzzedBy;
  /** The judges' votes on the answer, on their phones (and here, for a host on a team). */
  const verdicts = state.buzzer && host.room ? verdictVotes(host.room.members, state) : null;
  useEffect(() => {
    setShowAnswer(false);
    if (buzzedBy) void playback?.pause().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buzzedBy, songId]);

  // ---- Intro challenge: only the clip plays, then the song pauses.
  const intro = gameMode === 'intro' && state.phase === 'guessing';
  const clip = clipMs(state);
  useEffect(() => {
    if (!intro || !playing || !playback) return;
    const left = clip - progress.positionMs;
    if (left <= 0) {
      void playback.pause().catch(() => {});
      return;
    }
    const timer = setTimeout(() => void playback.pause().catch(() => {}), left);
    return () => clearTimeout(timer);
  }, [intro, playing, playback, clip, progress.positionMs]);
  const replayIntro = async (fromPhone = false) => {
    if (!playback) return;
    await seek(0);
    if (!playing) await togglePlay(fromPhone);
  };
  const playLonger = (fromPhone = false) => {
    onChange(longerClip(state));
    void replayIntro(fromPhone);
  };

  // At the answer the song goes on by itself: a buzz, the end of the intro clip or someone's tap had paused it.
  const resumes = useRef(false);
  useEffect(() => {
    resumes.current = state.phase === 'revealed';
  }, [state.phase]);
  useEffect(() => {
    const song = songShown(state);
    // A play or pause still under way is waited for.
    if (!resumes.current || !song || !playback || loadedIn.current !== playback || songStatus !== 'ready' || starting) return;
    // Only once: a pause after that stays.
    resumes.current = false;
    if (!playing) void autoStart(playback, song.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, playback, songStatus, starting]);

  // Tell the phones what happens here: the song playing, and the spot tapped.
  const { setLive } = host;
  /** As text, so the phones hear about it only when it changes. Left out where only the host runs the music. */
  const phonesReplay =
    replayView && host.room && nextRuleOf(host.room) !== 'host'
      ? JSON.stringify({ songs: replayView.songs, id: replayView.id, playing: replayView.playing, loading: replayView.loading })
      : null;
  useEffect(() => {
    setLive({ playing: state.phase === 'guessing' && playing, hostPick: state.phase === 'guessing' && !hostVoting && !sharedMode ? selectedSlot : null, ...(phonesReplay ? { replay: JSON.parse(phonesReplay) as Live['replay'] } : {}) });
  }, [setLive, playing, selectedSlot, hostVoting, sharedMode, state.phase, phonesReplay]);
  useEffect(() => () => setLive({ playing: false, hostPick: null }), [setLive]);

  // Phones that play the music themselves (on a video call) follow this player:
  // the song, play and pause, and where in the song it is. Sent again on a jump,
  // and now and then while it plays, so they stay in step.
  const { setAudio } = host;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [syncTick, setSyncTick] = useState(0);
  useEffect(() => {
    if (!playing || !source) return;
    const id = setInterval(() => setSyncTick((n) => n + 1), 10000);
    return () => clearInterval(id);
  }, [playing, source]);
  const audioSource = state.phase !== 'finished' && !silent ? source : null;
  useEffect(() => {
    if (!audioSource) return setAudio(null);
    const p = progressRef.current;
    const positionMs = Math.round(p.positionMs + (playing ? performance.now() - p.at : 0));
    setAudio({ ...audioSource, playing, positionMs });
  }, [setAudio, audioSource, playing, syncTick]);
  useEffect(() => () => setAudio(null), [setAudio]);

  // A new turn starts with nothing picked, and so does a timeline with a card more (power-up 'grab').
  const turn = `${state.round}:${state.currentPlayerIndex}:${state.current?.id ?? ''}:${state.stealing ? 's' : ''}:${state.powers?.missedSlot ?? ''}:${player.id}:${player.timeline.length}`;
  useEffect(() => {
    setSelectedSlot(null);
    setSelectedAnswer(null);
  }, [turn]);
  useEffect(() => setPlacingFor(null), [songId]);

  /** Everything the turn asks for is picked here: a spot, and an answer when there is a bonus question. */
  const picked = readyToLock({ vote: selectedSlot, answer: selectedAnswer }, !!question);
  const lockIn = () => {
    if (selectedSlot === null || !picked) return;
    if (sharedMode) onChange((g) => (g && g.current?.id === songId ? placeFor(g, player.id, selectedSlot, selectedAnswer) : g));
    else onChange(placeCurrent(state, selectedSlot, selectedAnswer));
    setPlacingFor(null);
    setSelectedSlot(null);
    setSelectedAnswer(null);
  };

  // The winning placement goes straight to the result, which has no player to stop the song with.
  const finished = state.phase === 'finished';
  useTopOfPage(finished ? 'finished' : 'game');
  useEffect(() => {
    if (!finished) return;
    void playback?.stop();
    setPlaying(false);
    // Another player has none of the songs loaded.
    replayRun.current++;
    setReplay(null);
    return () => {
      // A changed verdict can take the game back to the answer. By then the player may have
      // another song in it, played again from the result, so the answer's song is loaded anew.
      replayRun.current++;
      loadedIn.current = null;
      setAttempt((n) => n + 1);
    };
  }, [finished, playback]);

  // The deck ran out while more songs are being fetched: the next song comes as soon as they arrive.
  const [awaitingSongs, setAwaitingSongs] = useState(false);
  const next = () => {
    void playback?.stop();
    setPlaying(false);
    if (waitingForSongs(state)) return setAwaitingSongs(true);
    setAwaitingSongs(false);
    onChange(nextTurn(state));
  };
  useEffect(() => {
    if (awaitingSongs && state.phase === 'revealed' && !waitingForSongs(state)) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awaitingSongs, state.deck.length, state.refill]);

  // What the phones ask for: the next song after the reveal, play and pause.
  const commands = useRef({ state, playing, silent, ready: false, next, togglePlay, replayIntro, playLonger, toggleReplay, canReplay, replayOn: null as string | null });
  commands.current = { state, playing, silent, ready: !!playback && songStatus === 'ready' && !starting, next, togglePlay, replayIntro, playLonger, toggleReplay, canReplay, replayOn: replaySong && (playing || replay?.loading) ? replaySong.id : null };
  const { onCommand } = host;
  useEffect(
    () =>
      onCommand((cmd) => {
        const c = commands.current;
        if (cmd.type === 'next') {
          if (c.state.phase === 'revealed' && cmd.turn === turnOf(c.state)) c.next();
        } else if (cmd.type === 'replay') {
          const song = c.state.phase === 'finished' ? c.state.players.flatMap((p) => p.timeline).find((s) => s.id === cmd.songId) : undefined;
          // Two phones tapping the same song at once must not stop it again.
          if (song && c.canReplay(song) && (c.replayOn === song.id) !== cmd.playing) void c.toggleReplay(song);
        } else if (cmd.type === 'intro') {
          if (c.state.phase !== 'guessing' || c.silent || !c.ready || cmd.turn !== turnOf(c.state) || cmd.clipMs !== clipMs(c.state)) return;
          if (cmd.longer === true) c.playLonger(true);
          else void c.replayIntro(true);
        } else if (c.state.phase === 'guessing' && !c.silent && c.ready && cmd.playing !== c.playing) {
          void c.togglePlay(true);
        }
      }),
    [onCommand],
  );

  const skip = () => {
    // The next song is still being fetched: this one plays on.
    if (waitingForSongs(state)) return;
    void playback?.stop();
    setPlaying(false);
    setSelectedSlot(null);
    setSelectedAnswer(null);
    onChange(skipSong(state));
  };

  const quit = () => {
    if (state.phase === 'finished' || window.confirm(tg.confirmEnd)) {
      void playback?.stop();
      // Phones that joined are sent back to their start screen right away.
      if (host.room) host.stop('ended');
      onQuit();
    }
  };

  const nextPlayer = upNext(state);
  // With phones in the room: who else can move on.
  const phones = host.room?.members.filter((m) => m.id !== HOST_ID && m.connected).length ?? 0;
  /** On the TV screen: no phone can answer for the team whose turn it is. Any team can buzz in, and 'shared' has its own way on. */
  const teamAway = !!phones && !buzzMode && !sharedMode && !activeVoters(host.room!, state).some((m) => m.id !== HOST_ID);
  const rule = nextRuleOf(host.room);
  /** Phones that can start the next song. */
  const movers = nextVoters(host.room?.members ?? []).length;
  const nextStatus = !movers
    ? null
    : rule === 'majority'
      ? (({ yes, needed }) => tg.phonesWantNext(yes, needed))(nextVotes(host.room!.members, turnOf(state)))
      : rule === 'anyone'
        ? tg.anyoneMovesOn
        : null;

  /** The button at the picked spot: the host's own vote when on the team, else the guess itself. */
  const lock: Lock | undefined =
    !canPlace(state, player.id) || tv || phonesAnswer
      ? undefined
      : hostVoting
        ? {
            locked: hostMember.locked,
            disabled: !hostMember.locked && !readyToLock(hostMember, !!question),
            label: hostMember.locked ? tg.lockedTapToChange : readyToLock(hostMember, !!question) ? tg.lockMyVote : t.modes.answerToo,
            onPress: () => host.act({ type: 'lock', locked: !hostMember.locked }),
          }
        : { disabled: !picked, label: picked ? tg.lockGuess : t.modes.answerToo, onPress: lockIn };

  const pickSlot = (slot: number) => {
    setSelectedSlot(slot);
    // Stay with this team until it is locked in, whoever comes and goes meanwhile.
    if (sharedMode) setPlacingFor(player.id);
  };
  const pickAnswer = (choice: number | null) => {
    setSelectedAnswer(choice);
    if (sharedMode) setPlacingFor(player.id);
  };
  const placeBet = (amount: number) => {
    if (sharedMode && !hostVoting) setPlacingFor(player.id);
    onChange((g) => (g && g.current?.id === songId ? setBet(g, amount, player.id) : g));
  };
  /** Mode 'shared': stops waiting for a team, which then misses this song. */
  const giveUpOn = (p: Player) => {
    if (window.confirm(t.modes.sharedConfirmPass(p.name))) onChange((g) => (g && g.current?.id === songId ? placeFor(g, p.id, -1) : g));
  };
  /** Mode 'shared': the host's own locked-in vote becomes the team's guess, without waiting for the rest of the team. */
  const decideForTeam = () => {
    const slot = hostMember?.vote ?? null;
    if (slot !== null) onChange((g) => (g && g.current?.id === songId ? placeFor(g, player.id, slot, hostMember?.answer ?? null) : g));
  };
  /** This screen can place the song on the timeline it shows. */
  const placing = !tv && !phonesAnswer && canPlace(state, player.id) && (!sharedMode || !!focus);
  /** The host's own team is up, and others play on their phones: said as on theirs. */
  const ownTurn = !tv && hostVoting && state.phase === 'guessing' && !buzzMode && !!host.room?.members.some((m) => m.id !== HOST_ID && m.connected);
  // One screen for several teams: once one has locked in, the next one's name and timeline come into view.
  const board = useRef<HTMLElement>(null);
  const placed = useRef({ team: player.id, song: songId });
  useEffect(() => {
    const before = placed.current;
    placed.current = { team: player.id, song: songId };
    if (sharedMode && placing && before.song === songId && before.team !== player.id) board.current?.scrollIntoView?.({ block: 'start' });
  }, [sharedMode, placing, player.id, songId]);
  /** The team had the song right. */
  const wasRight = (id: string) => !!(state.lastGuess?.shared ? state.lastGuess.shared.find((r) => r.playerId === id)?.correct : state.lastGuess?.correct);
  /** What the reveal shows on a team's timeline: the new card, or where it belonged. */
  const outcome = (id: string) => {
    // A team that is out had no go at it.
    const played = !state.lastGuess?.shared || !!resultFor(state.lastGuess, id);
    const song = state.phase === 'revealed' && !secret && played ? state.lastGuess?.song : undefined;
    return song ? (wasRight(id) ? { highlightId: song.id } : { wrongCard: song }) : {};
  };
  const activeTimeline = (
    <Timeline
      cards={player.timeline}
      selectable={placing}
      selectedSlot={hostVoting ? hostMember.vote : selectedSlot}
      onSelect={(slot) =>
        hostVoting
          ? host.act({ type: 'vote', slot: slot === hostMember.vote ? null : slot })
          : pickSlot(slot)
      }
      {...outcome(player.id)}
      votes={votes}
      lock={lock}
    />
  );
  /** Mode 'shared': the timelines of the teams that don't place on this screen right now. */
  const sharedBoards = sharedMode && !tv && (
    <div className="tv-boards">
      {state.players
        .filter((p) => p.id !== focus?.id)
        .map((p) => (
          <div key={p.id} className="tv-team">
            <h2>
              {p.name}{' '}
              <Score player={p} target={state.targetCards} />
            </h2>
            {state.phase === 'guessing' && (
              <p className={`hint team-status ${lockedTeams(state).includes(p.id) && !passedTeams(state).includes(p.id) ? 'locked' : ''}`}>
                {p.out ? `💀 ${t.modes.outTag}` : canPlace(state, p.id) ? t.modes.sharedThinking : passedTeams(state).includes(p.id) ? t.modes.sharedPassed : lockedTeams(state).includes(p.id) ? t.modes.sharedLocked : t.modes.sharedWaiting}
                {(p.id === hostMember?.teamId ? canPlace(state, p.id) : placesHere(state, host.room, p.id)) && (
                  <button className="link" onClick={() => setPlacingFor(p.id)}>
                    {t.modes.sharedPlaceFor(p.name)}
                  </button>
                )}
                {/* The others are waiting for a team that can't be placed for here: a phone that stopped answering. */}
                {(turnTeam || lockedTeams(state).length > 0) && canPlace(state, p.id) && p.id !== hostMember?.teamId && !placesHere(state, host.room, p.id) && (
                  <button className="link" onClick={() => giveUpOn(p)}>
                    {t.modes.sharedPass(p.name)}
                  </button>
                )}
              </p>
            )}
            <Timeline cards={p.timeline} {...outcome(p.id)} compact />
          </div>
        ))}
    </div>
  );

  const toggleTv = () => {
    // Opened, the hidden player shows the title, and only the player bar can close it.
    setShowPlayer(false);
    setTvSetting(tv ? 'off' : 'on');
  };
  const pickAnswerSeconds = (answerSeconds: number) => {
    writeJson(ANSWER_SECONDS_KEY, answerSeconds);
    onChange((g) => g && { ...g, answerSeconds });
  };
  const pickWrongCosts = (wrongCosts: boolean) => {
    writeJson(WRONG_COSTS_KEY, wrongCosts);
    onChange((g) => g && { ...g, wrongCosts });
  };
  /** Mode 'buzz': the verdict on the answer shown now, which can be changed right there. */
  const shownVerdict = state.phase === 'revealed' ? state.lastGuess?.buzz?.verdict : undefined;
  const verdictList = buzzMode && !!state.verdicts?.length && (
    <VerdictList verdicts={state.verdicts} players={state.players} onChange={(index, right) => onChange((g) => g && changeVerdict(g, index, right))} />
  );
  /** What the host can change during the game, behind the gear in the header. */
  const settings = (
    <SettingsGear>
      <div className="setting" role="group" aria-label={t.sound.title}>
        <h3>{t.sound.title}</h3>
        <div className="setting-chips">
          {SOUNDS.map((s) => (
            <button key={s} className={`chip ${sound === s ? 'selected' : ''}`} aria-pressed={sound === s} disabled={!canPick(s)} title={canPick(s) ? undefined : t.sound.noSongs} onClick={() => sound !== s && pickSound(s)}>
              {t.sound[s]}
            </button>
          ))}
        </div>
        {videosOnly && <p className="hint">{t.tv.onlyVideos}</p>}
      </div>
      {buzzMode && (
        <div className="setting" role="group" aria-label={t.modes.answerTimeTitle}>
          <h3>{t.modes.answerTimeTitle}</h3>
          <div className="setting-chips">
            {ANSWER_SECONDS.map((s) => {
              const on = (state.answerSeconds ?? 0) === s;
              return (
                <button key={s} className={`chip ${on ? 'selected' : ''}`} aria-pressed={on} onClick={() => pickAnswerSeconds(s)}>
                  {t.modes.answerTime(s)}
                </button>
              );
            })}
          </div>
          <p className="hint">{t.modes.answerTimeFromNext}</p>
        </div>
      )}
      {buzzMode && (
        <div className="setting" role="group" aria-label={t.modes.wrongTitle}>
          <h3>{t.modes.wrongTitle}</h3>
          <div className="setting-chips">
            {[false, true].map((costs) => (
              <button key={String(costs)} className={`chip ${!!state.wrongCosts === costs ? 'selected' : ''}`} aria-pressed={!!state.wrongCosts === costs} onClick={() => pickWrongCosts(costs)}>
                {t.modes.wrongName(costs)}
              </button>
            ))}
          </div>
          <p className="hint">{t.modes.wrongFromNext}</p>
        </div>
      )}
      {verdictList && (
        <div className="setting" role="group" aria-label={t.modes.fixTitle}>
          <h3>{t.modes.fixTitle}</h3>
          {verdictList}
        </div>
      )}
      {videoMode && (
        <div className="setting" role="group" aria-label={t.tv.videoWhen}>
          <h3>{t.tv.videoWhen}</h3>
          <div className="setting-chips">
            {VIDEO_WHENS.map((when) => {
              // Some game modes always wait for the answer.
              const on = (videoForced ? 'answer' : videoWhen) === when;
              return (
                <button key={when} className={`chip ${on ? 'selected' : ''}`} disabled={videoForced} aria-pressed={on} onClick={() => setVideoWhen(when)}>
                  {when === 'always' ? t.tv.videoAlways : when === 'countdown' ? t.tv.videoCountdown : t.tv.videoAtAnswer}
                </button>
              );
            })}
          </div>
          <p className="hint">{videoForced ? t.tv.videoForced : videoWhen === 'always' ? t.tv.whenAlways : videoWhen === 'countdown' ? t.tv.whenCountdown : t.tv.whenAnswer}</p>
        </div>
      )}
      {tv && (
        <div className="setting" role="group" aria-label={t.tv.layout}>
          <h3>{t.tv.layout}</h3>
          <div className="setting-chips">
            {TV_LAYOUTS.map((l) => (
              <button key={l} className={`chip ${tvLayout === l ? 'selected' : ''}`} aria-pressed={tvLayout === l} onClick={() => setTvLayout(l)}>
                {l === 'side' ? t.tv.layoutSide : l === 'under' ? t.tv.layoutUnder : t.tv.layoutHidden}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="setting">
        <h3>{t.backdrop.title}</h3>
        <BackdropChips />
      </div>
      {tv && host.room && !codeHidden && (
        <div className="setting">
          <h3>{t.tv.inviteTitle}</h3>
          <div className="tv-join">
            <JoinQr code={host.room.code} />
            <p className="hint">{t.share.howToJoin}</p>
          </div>
        </div>
      )}
      {tv && <p className="hint">{t.tv.hint}</p>}
    </SettingsGear>
  );
  /** Mode 'buzz': who answers now, and the time left. */
  const buzzedFirst = state.buzzer && (
    <BuzzedFirst
      team={state.players.find((p) => p.id === buzzedBy)?.name ?? ''}
      by={state.buzzer.by}
      solo={!!state.solo}
      deadline={state.deadline ?? null}
      own={!tv && buzzedBy === hostTeamId}
    />
  );
  const skips = buzzMode && !state.buzzer ? skipVotes(host.room?.members ?? [], turnOf(state)) : null;
  /** Mode 'buzz': how many phones want to skip the song, once someone does. */
  const skipStatus = !!skips?.yes && <p className="steal-banner">{t.modes.skipCount(skips.yes, skips.total)}</p>;
  const introInfo = gameMode === 'intro' && (
    <IntroInfo
      clipMs={clip}
      onReplay={songStatus === 'ready' ? () => void replayIntro() : undefined}
      onLonger={
        songStatus === 'ready'
          ? () => playLonger()
          : undefined
      }
    />
  );
  /** Why the music doesn't play, and what helps. */
  const trouble = (
    <>
      {playbackError && (
        <div className="warn">
          <p>{playbackError}</p>
          <button className="link" onClick={() => setPlayerTry((n) => n + 1)}>
            {tg.tryAgain}
          </button>
          {mode === 'premium' && !videosOnly && (
            <>
              {' · '}
              <button className="link" onClick={() => onModeChange('embed')}>
                {tg.useHiddenPlayer}
              </button>
            </>
          )}
        </div>
      )}
      {clipsNote && mode === 'embed' && <p className="warn">{clipsNote}</p>}
      {songError && (
        <div className="warn">
          <p>{songError}</p>
          {mode === 'premium' && !videosOnly && !playbackError && !songMissing && !video && (
            <button className="link" onClick={() => onModeChange('embed')}>
              {tg.useHiddenPlayer}
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <main
      ref={main}
      className={tv ? (bigVideo ? 'game tv tv-hidden tv-big-video' : `game tv tv-${tvLayout} ${tvAnswer ? 'tv-answer' : ''}`) : videoMode ? 'game videos' : 'game'}
      style={tv ? ({ '--lines': Math.ceil(state.players.length / stripColumns(state.players.length, state.targetCards)), '--teams': state.players.length } as CSSProperties) : undefined}
    >
      {settingsPlace && state.phase !== 'finished' && createPortal(settings, settingsPlace)}
      <Scoreboard state={state} />

      {/* Tucked away it isn't gone: the player in it may be playing the song. */}
      {(videoMode || tv) && (
        <section className={`tv-stage ${replayVideo ? 'replaying' : ''} ${stageHidden ? 'hidden' : ''} ${stageHidden && state.phase !== 'finished' ? 'tucked' : ''} ${!video && (songStatus === 'ready' || !state.current?.youtubeId) ? 'no-video' : ''}`}>
          <div className="tv-screen">
            {/* YouTube's player goes in here; nothing else may, since it replaces the contents. */}
            <div ref={videoHost} className={`tv-video ${video || replayVideo ? '' : 'off'}`} />
            {(!video || videoHidden) && !replayVideo && (
              <div className="tv-cover">
                {state.phase === 'revealed' && !secret && state.lastGuess ? (
                  <>
                    <SongArt song={state.lastGuess.song} className="tv-art" />
                    {!video && videoMode && !state.lastGuess.song.youtubeId && <p className="hint">{t.tv.noVideo}</p>}
                  </>
                ) : tv && buzzMode ? (
                  <TvStandings players={state.players} targetCards={state.targetCards} playing={playing} />
                ) : (
                  <>
                    {/* Counting down to the video on the record. */}
                    <div className={`vinyl ${playing ? 'spinning' : ''} ${videoCover === 'opening' ? 'countdown' : ''}`} aria-hidden>
                      {video && videoCover === 'opening' ? secondsToVideo(progress.positionMs) : '?'}
                    </div>
                    {coverNote && <p className="hint tv-cover-note">{coverNote}</p>}
                  </>
                )}
              </div>
            )}
            {/* YouTube shows the video's title at the top now and then: covered until the answer. */}
            {video && !videoHidden && secret && <div className="tv-title-cover" />}
          </div>
        </section>
      )}

      {/* On the TV screen it covers everything under the scores, for the whole room to see. */}
      {tv && buzzedFirst && (
        <div className="buzz-fill tv-buzzed">
          {buzzedFirst}
          <p className="tv-buzzed-hint">{phones ? t.modes.buzzTvHint : t.modes.buzzSayIt}</p>
          {verdicts && verdicts.total > 1 && <VerdictStatus votes={verdicts} />}
          {!phones && (
            <button className="link" onClick={toggleTv}>
              {t.tv.placeHere}
            </button>
          )}
        </div>
      )}

      {state.phase === 'finished' ? (
        <>
          <Finished state={state} onPlayAgain={onPlayAgain} replay={replayView} replayError={replay?.error} />
          {verdictList && (
            <details className="panel fix-verdicts">
              <summary>{t.modes.fixAtEnd}</summary>
              <p className="hint">{t.modes.fixAtEndHint}</p>
              {verdictList}
            </details>
          )}
        </>
      ) : (
        <div className="board">
          <div className="board-main">
            <section className={`panel turn ${ownTurn ? 'mine' : ''}`}>
              {buzzMode || (sharedMode && !turnTeam) ? (
                <h1>{state.phase === 'revealed' ? tg.answerHeading : buzzMode ? t.modes.buzzHeading : t.modes.sharedHeading}</h1>
              ) : ownTurn ? (
                <h1>{t.remote.yourTurn}</h1>
              ) : (
                <h1>
                  {(turnTeam ?? player).name}
                  <span className="muted">{tg.turnSuffix((turnTeam ?? player).name)}</span>
                </h1>
              )}
              <StillOpen game={state} />

              {state.phase === 'guessing' && tv ? (
                // The TV screen only shows the game: everyone answers on their phones.
                <div className="mystery">
                  {state.stealing && <p className="steal-banner">{t.modes.stealBanner}</p>}
                  {gameMode === 'shared' && (
                    <p className="steal-banner">{t.modes.sharedBanner(lockedTeams(state).length, teamsIn(state.players).length)}</p>
                  )}
                  {skipStatus}
                  {/* The phones have a vote for it, which takes everyone. */}
                  {buzzMode && !state.buzzer && (
                    <p className="give-up">
                      <button className="link" onClick={() => onChange((g) => (g && g.current?.id === songId && !g.buzzer ? nobodyKnows(g) : g))}>
                        {t.modes.nobodyKnows}
                      </button>
                    </p>
                  )}
                  {/* The others are waiting for a team whose phones stopped answering. */}
                  {sharedMode && (turnTeam || lockedTeams(state).length > 0) && (
                    <p className="give-up">
                      {state.players
                        .filter((p) => canPlace(state, p.id))
                        .map((p) => (
                          <button key={p.id} className="link" onClick={() => giveUpOn(p)}>
                            {t.modes.sharedPass(p.name)}
                          </button>
                        ))}
                    </p>
                  )}
                  {gameMode === 'speed' && <SpeedClock deadline={state.deadline ?? null} />}
                  {/* What the turn asks for, for the whole room to follow. It is answered on the phones. */}
                  {introInfo}
                  {/* In mode 'shared' every team has a bet of its own, on its phones. */}
                  {hasExtra(state, 'betting') && !sharedMode && <BetPicker bet={state.bet ?? 0} />}
                  {hasExtra(state, 'powerups') && <PowerUps game={gameView(state)!} />}
                  {question && <BonusQuestion kind={question.kind} choices={question.choices} selected={null} votes={answerVotes} />}
                  {videoMode && !videosLeft ? (
                    <p className="warn">
                      <Rich text={t.tv.noVideos} />
                    </p>
                  ) : (
                    <div className="tv-join">
                      {(!phones || teamAway) && host.room && <JoinQr code={host.room.code} />}
                      {!host.room ? (
                        <button className="ghost" onClick={host.share}>
                          {t.share.shareCode}
                        </button>
                      ) : (
                      <p className="hint">
                        {teamAway && <><Rich text={t.tv.teamWithoutPhone(player.name)} />{' '}</>}
                        <Rich text={phones && !teamAway ? t.tv.answerOnPhones : codeHidden ? t.tv.joinHidden : t.tv.joinWithCode(host.room.code)} />
                      </p>
                      )}
                    </div>
                  )}
                  {(!phones || teamAway) && (
                    <p>
                      <button className="link" onClick={toggleTv}>
                        {t.tv.placeHere}
                      </button>
                    </p>
                  )}
                  {!phones && host.status?.kind === 'error' && <p className="warn">{host.status.message}</p>}
                  {(!videoMode || videosLeft) && trouble}
                  {songStatus === 'error' ? (
                    <button className="link" onClick={() => setAttempt((n) => n + 1)}>
                      {tg.tryAgain}
                    </button>
                  ) : (
                    songError &&
                    !playing && (
                      <button className="link" disabled={starting} onClick={() => void togglePlay()}>
                        {t.game.play}
                      </button>
                    )
                  )}
                </div>
              ) : state.phase === 'guessing' ? (
                <div className="mystery">
                  {trouble}
                  {noVideoNote && <p className="hint">{t.tv.noVideoPlaysAsUsual}</p>}
                  {state.stealing && <p className="steal-banner">{t.modes.stealBanner}</p>}
                  {buzzMode &&
                    (state.buzzer && state.current ? (
                      <>
                        {buzzedFirst}
                        <p>{!hostJudges ? t.modes.buzzYouBuzzed : mayShowAnswer ? t.modes.buzzSayIt : t.modes.buzzSayFirst}</p>
                        {!mayShowAnswer ? null : showAnswer ? (
                          <AnswerCard song={state.current} />
                        ) : (
                          <button className="ghost" onClick={() => setShowAnswer(true)}>
                            {t.modes.showAnswer}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {skipStatus}
                        <p className="buzz-rules">{t.modes.buzzHint}</p>
                        {!ownTeamOnly && <p className="buzz-rules">{t.modes.buzzHostHint}</p>}
                      </>
                    ))}
                  {hostTeamId && (
                    <p className="hint">
                      <button className="link" onClick={() => setAllTeams((v) => !v)}>
                        {allTeams ? t.modes.buzzOnlyMine : t.modes.buzzShowAll}
                      </button>
                    </p>
                  )}
                  {gameMode === 'shared' && (
                    <p className="steal-banner">{t.modes.sharedBanner(lockedTeams(state).length, teamsIn(state.players).length)}</p>
                  )}
                  {sharedMode && placing && (question || hasExtra(state, 'betting')) && <p className="hint">{t.modes.sharedAnswerFor(player.name)}</p>}
                  {hasExtra(state, 'betting') && (!sharedMode || placing) && <BetPicker bet={(sharedMode ? state.bets?.[player.id] : state.bet) ?? 0} onSet={phonesAnswer ? undefined : placeBet} />}
                  {gameMode === 'speed' && <SpeedClock deadline={state.deadline ?? null} />}
                  {introInfo}
                  {hasExtra(state, 'powerups') && (
                    <PowerUps game={gameView(state)!} onUse={phonesAnswer ? undefined : (power, target) => onChange(applyPower(state, power, target))} />
                  )}
                  {question && (
                    <BonusQuestion
                      kind={question.kind}
                      choices={question.choices}
                      selected={hostVoting ? (hostMember.answer ?? null) : selectedAnswer}
                      onSelect={!placing ? undefined : (choice) => (hostVoting ? host.act({ type: 'answer', choice }) : pickAnswer(choice))}
                      votes={answerVotes}
                    />
                  )}
                  {songStatus === 'error' && !songMissing && (
                    <p>
                      <button className="link" onClick={() => setAttempt((n) => n + 1)}>
                        {tg.tryAgain}
                      </button>
                    </p>
                  )}
                </div>
              ) : (
                state.lastGuess && <Reveal guess={state.lastGuess} players={state.players} ownTeamId={tv ? null : hostMember?.teamId} />
              )}
            </section>

            {/* No button there: the phones move on, and the room sees who it waits for. */}
            {tv && state.phase === 'revealed' && nextStatus && <p className="tv-next">{nextStatus}</p>}

            {/* Locking in a spot happens on the timeline, at the spot (see lock below). */}
            {(tv ? state.phase === 'revealed' && (rule === 'host' || !movers) : buzzMode || state.phase === 'revealed') && (
            <div className="action-bar">
              {state.phase === 'guessing' && buzzMode ? (
                state.buzzer ? (
                  hostJudges && (
                    <div className="buzz-buttons">
                      {/* On a team the host votes like a phone. Otherwise whoever runs the game decides here at once. */}
                      {ownTeamOnly ? (
                        <VerdictButtons onJudge={(right) => host.act({ type: 'judge', right })} votes={verdicts!} mine={hostMember?.verdict} />
                      ) : (
                        <VerdictButtons onJudge={(right) => onChange(judgeBuzz(state, right))} />
                      )}
                    </div>
                  )
                ) : (
                  <>
                    <div className="buzz-buttons buzz-pad">
                      {ownTeamOnly ? (
                        <button className="primary big" onClick={() => onChange(buzzIn(state, hostTeamId!, label(hostMember!)))}>
                          {t.modes.buzzButton}
                        </button>
                      ) : (
                        state.players.map((p) => (
                          <button key={p.id} className="primary big" onClick={() => onChange(buzzIn(state, p.id))}>
                            {t.modes.buzzFor(p.name)}
                          </button>
                        ))
                      )}
                    </div>
                    <button className="ghost buzz-nobody" onClick={() => onChange(nobodyKnows(state))}>
                      {t.modes.nobodyKnows}
                    </button>
                  </>
                )
              ) : (
                <>
                  <button className="primary big" onClick={next}>
                    {nextLabel(t, state, nextPlayer.name, tg.next)}
                  </button>
                  {nextStatus && <p className="hint center vote-status">{nextStatus}</p>}
                </>
              )}
            </div>
            )}
            {shownVerdict !== undefined && (
              <p className="fix-verdict">
                <button className="link" onClick={() => onChange((g) => g && changeVerdict(g, shownVerdict, !state.lastGuess!.correct))}>
                  {state.lastGuess!.correct ? t.modes.fixToWrong : t.modes.fixToRight}
                </button>
              </p>
            )}
            {!tv && <MissedSongs misses={state.misses} players={state.players} />}
          </div>

          {tv ? (
            !bigVideo && (tvAnswer || tvLayout !== 'hidden') && (
              <TvBoards
                layout={tvAnswer || tvLayout === 'hidden' ? 'recap' : tvLayout}
                targetCards={state.targetCards}
                teams={state.players.map((p, i) => {
                  const active = sharedMode ? p.id === turnTeam?.id : !buzzMode && i === state.currentPlayerIndex;
                  return {
                    player: p,
                    active,
                    locked: sharedMode && state.phase === 'guessing' && lockedTeams(state).includes(p.id) && !passedTeams(state).includes(p.id),
                    votes: active ? votes : undefined,
                    ...(buzzMode ? { highlightId: outcome(p.id).highlightId } : active || sharedMode ? outcome(p.id) : {}),
                  };
                })}
              />
            )
          ) : buzzMode ? (
            <BuzzBoard
              players={state.players}
              targetCards={state.targetCards}
              highlightId={state.phase === 'revealed' && state.lastGuess?.correct ? state.lastGuess.song.id : undefined}
            />
          ) : sharedMode && !focus ? (
            <section className="panel board-timeline shared-boards">{sharedBoards}</section>
          ) : (
            <section ref={board} className={`panel board-timeline ${sharedMode ? 'shared-boards' : ''}`}>
              <h2>
                {ownTurn ? tg.yourTimeline : tg.timeline(player.name)}{' '}
                <Score player={player} target={state.targetCards} />
              </h2>
              {placing ? (
                hostVoting ? (
                  <p className="hint">{tg.hintVote}</p>
                ) : (
                  // Phones dropping off and coming back switch between these two hints.
                  // Both are laid out on top of each other, so the space is that of the
                  // longer one and the timeline below never jumps.
                  <p className="hint hint-stack">
                    <span className={decision.kind === 'none' ? undefined : 'off'}>{tg.hintTap}</span>
                    <span className={decision.kind === 'none' ? 'off' : undefined}>{tg.hintPhones}</span>
                  </p>
                )
              ) : phonesAnswer ? (
                <p className="hint">
                  {tg.hintTheirPhones}{' '}
                  <button className="link" onClick={() => setAnsweringFor(answerTurn)}>
                    {tg.answerForThem}
                  </button>
                </p>
              ) : null}
              {state.phase === 'guessing' && decision.kind === 'waiting' && (
                <p className="hint vote-status">
                  {(hostVoting ? tg.teamLocked : tg.phonesLocked)(decision.locked, decision.total)}
                  {/* A teammate's phone may have stopped answering, and every other team is waiting. */}
                  {sharedMode && hostVoting && hostMember.locked && (
                    <>
                      {' '}
                      <button className="link" onClick={decideForTeam}>
                        {t.modes.sharedDecide}
                      </button>
                    </>
                  )}
                </p>
              )}
              {state.phase === 'guessing' && decision.kind === 'split' && (
                <p className="warn vote-status">{question ? t.modes.split : tg.split}</p>
              )}
              {sharedMode && state.phase === 'guessing' && !placing && (
                <p className="hint">{turnTeam && !lockedTeams(state).includes(player.id) ? t.modes.sharedWaitTurn(turnTeam.name) : t.modes.sharedWaitOthers}</p>
              )}
              {activeTimeline}
              {sharedBoards}
            </section>
          )}
        </div>
      )}

      {/* During the game the code stays in the header; players, teams and sharing open on a tap. */}
      {state.phase !== 'finished' && !tv && (
        <details className="share-more" onToggle={(e) => e.target === e.currentTarget && e.currentTarget.open && e.currentTarget.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
          <summary>{host.room ? t.share.playersAndTeams(phones) : t.share.playTogether}</summary>
          <SharePanel host={host} />
        </details>
      )}

      {/* The Spotify or YouTube embed lives here, invisible above the player bar unless opened: it shows the title. */}
      <section
        className={`embed-wrap ${embedded && (state.phase !== 'finished' || replaySong) ? 'pop' : 'hidden'} ${showPlayer ? 'open' : ''}`}
        aria-hidden={!showPlayer}
      >
        {secret && <p className="hint embed-note">{mode === 'youtube' ? tg.youtubeShowsTitle : tg.spotifyShowsTitle}</p>}
        <div ref={embedHost} className="embed-host" />
      </section>

      {state.phase !== 'finished' && !tv && (!silent || state.phase === 'guessing') && (
        <PlayerBar
          silent={silent}
          note={tg.noAudio}
          playing={playing}
          canPlay={!!playback && songStatus === 'ready' && !starting}
          status={
            playbackError
              ? tg.playerUnavailable
              : !playback
                ? tg.startingPlayer
                : songStatus === 'loading'
                  ? tg.findingSong
                  : starting
                    ? tg.oneMoment
                    : null
          }
          progress={progress}
          onToggle={() => void togglePlay()}
          onSeek={songStatus === 'ready' && !intro ? (ms) => void seek(ms) : undefined}
          onSkip={state.phase === 'guessing' ? skip : undefined}
          extra={
            embedded && (
              <button
                className={`ghost player-icon ${showPlayer ? 'selected' : ''}`}
                onClick={() => setShowPlayer((v) => !v)}
                aria-pressed={showPlayer}
                aria-label={showLabel}
                title={showLabel}
              >
                {showPlayer ? '⌄' : '⌃'}
              </button>
            )
          }
        />
      )}

      {refillNote && <p className="hint center">{refillNote}</p>}
      {state.phase === 'revealed' && awaitingSongs && <p className="hint center">{tg.waitingForSongs}</p>}
      <footer className="game-footer">
        <span className="muted">
          {state.phase !== 'finished' && (
            <>
              {tg.round(state.round)} · {state.refill ? tg.moreOnTheWay : tg.songsLeft(state.deck.length)}
            </>
          )}
        </span>
        <span className="footer-actions">
          {tv && <FullscreenButton />}
          <button className="link" onClick={toggleTv}>
            {tv ? t.tv.leave : t.tv.enter}
          </button>
          <button className="link" onClick={quit}>
            {tg.endGame}
          </button>
        </span>
      </footer>
    </main>
  );
}

/** Mode 'shared': a team can place on the host's screen only when nobody on it has a phone connected. */
const placesHere = (state: GameState, room: HostRoom['room'], id: string) =>
  canPlace(state, id) && !(room && activeVoters(room, state, id).length);

/**
 * Mode 'shared': the team that places on the host's screen now. The team picked there, until it
 * has locked in; otherwise the host's own team, then the teams nobody has joined with a phone (not those
 * whose phones have only dropped off: they may come back). Null when no team needs this screen.
 * A host on a team keeps seeing its own timeline when there is nothing to place.
 */
function sharedFocus(state: GameState, room: HostRoom['room'], pickedId: string | null): Player | null {
  const own = room?.members.find((m) => m.id === HOST_ID)?.teamId;
  const byId = (id: string | null | undefined) => state.players.find((p) => p.id === id) ?? null;
  for (const id of [pickedId, own]) if (canPlace(state, id)) return byId(id);
  return state.players.find((p) => canPlace(state, p.id) && !room?.members.some((m) => m.teamId === p.id)) ?? byId(own);
}

/** Why the game goes on although someone has enough to win: the round isn't over, or it's a tie. */
export function StillOpen({ game }: { game: Pick<GameState, 'players' | 'targetCards'> }) {
  const t = useT().game;
  const names = leadersAtTarget(game).map((p) => p.name);
  if (!names.length) return null;
  return <p className="steal-banner">{names.length > 1 ? t.tiedAtTop(names) : t.lastChance(names[0])}</p>;
}

/** Marks a team that wins with one more point. */
export function OneAway() {
  const t = useT().game;
  return (
    <span className="one-away-tag" title={t.oneAwayTitle}>
      🔥 {t.oneAway}
    </span>
  );
}

export function Scoreboard({ state, ownTeamId }: { ownTeamId?: string; state: Pick<GameState, 'players' | 'currentPlayerIndex' | 'phase' | 'targetCards' | 'mode'> & { picks?: GameState['picks']; picked?: string[]; passed?: string[]; round: number; takeTurns?: boolean; sharedTurn?: string } }) {
  const t = useT();
  // Mode 'buzz' has no turns, and 'shared' only when the host chose it: otherwise nobody is highlighted.
  const turnId = modeOf(state) === 'buzz' || modeOf(state) === 'duel' ? null : modeOf(state) === 'shared' ? (state.sharedTurn ?? sharedTurn(state)) : state.players[state.currentPlayerIndex]?.id;
  // Phones get only who has locked in, not where.
  const passed = state.passed ?? passedTeams(state);
  const locked = (state.picked ?? lockedTeams(state)).filter((id) => !passed.includes(id));
  const close = state.phase === 'finished' ? [] : onePointAway(state);
  return (
    <ol className="scoreboard">
      {state.players.map((p) => (
        <li key={p.id} style={{ '--done': `${Math.min(100, Math.max(0, (scoreOf(p) / state.targetCards) * 100))}%` } as CSSProperties} className={`${p.id === turnId && state.phase !== 'finished' ? 'active' : ''} ${p.out ? 'out' : ''} ${locked.includes(p.id) ? 'locked' : ''} ${close.includes(p.id) ? 'one-away' : ''}`}>
          <span className="name">
            <span className="team">{p.name}</span>
            {p.out && <span className="badge">💀 {t.modes.outTag}</span>}
            {locked.includes(p.id) && (
              <span className="badge" title={t.modes.sharedLocked} aria-label={t.modes.sharedLocked}>
                ✓
              </span>
            )}
            {p.frozen && <span className="badge">🧊 {t.modes.frozenTag}</span>}
          </span>
          <span className="count">
            {scoreOf(p)}
            <span className="muted">/{state.targetCards}</span>
            {close.includes(p.id) && <OneAway />}
            {p.id === ownTeamId && <span className="badge own">{t.remote.yourTeamTag}</span>}
            {!!p.stars && modeOf(state) !== 'duel' && (
              <span className="stars" title={t.modes.stars(p.stars)} aria-label={t.modes.stars(p.stars)}>
                {' '}⭐{p.stars}
              </span>
            )}
            {p.coins !== undefined && (
              <span className="stars" title={t.modes.coins(p.coins)} aria-label={t.modes.coins(p.coins)}>
                {' '}🪙{p.coins}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The answer, and how it went. With `ownTeamId` (a phone, or a host who is on a team)
 * it opens with a big banner on whether that team was right or wrong.
 */
export function Reveal({ guess, players, ownTeamId }: { guess: LastGuess; players: readonly Player[]; ownTeamId?: string | null }) {
  const t = useT();
  const tm = t.modes;
  const { correct, song, bonus, shared, buzz } = guess;
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '';
  const right = shared?.filter((r) => r.correct).map((r) => nameOf(r.playerId)) ?? [];
  const wrong = shared?.filter((r) => !r.correct).map((r) => nameOf(r.playerId)) ?? [];
  /** Mode 'shared' with bets: what each team that bet won or lost. */
  const bets = shared?.filter((r) => r.bet).map((r) => `${nameOf(r.playerId)} ${r.correct ? '+' : '−'}${r.bet} ⭐`) ?? [];
  const own = resultFor(guess, ownTeamId);
  /** Not this device's own result (another team's turn, or a screen for the whole room): say whose it is. */
  const who = !own && !shared && !buzz ? nameOf(guess.playerId) : null;
  const spanOf = (id: string, slot: number) => guessedSpan(players.find((p) => p.id === id)?.timeline ?? [], slot, t.game);
  const ownSpan = own && !own.correct ? spanOf(ownTeamId!, own.slot) : null;
  // Where each (other) wrong team thought the song belonged, as a span of years on its timeline.
  const misses = (shared ?? [{ playerId: guess.playerId, slot: guess.slot, correct }])
    .filter((r) => !r.correct && !(own && r.playerId === ownTeamId))
    .map((r) => ({ playerId: r.playerId, span: spanOf(r.playerId, r.slot) }))
    .filter((m): m is { playerId: string; span: string } => m.span !== null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => scrollToReveal(box.current), [song.id]);
  return (
    <div ref={box} className={`reveal ${(shared ? right.length > 0 : correct) ? 'right' : 'wrong'} ${own ? 'personal' : ''}`}>
      {own && (
        <div className={`own-result ${own.correct ? 'right' : 'wrong'}`} role="status">
          <span className="own-mark" aria-hidden>
            {own.correct ? '✓' : '✗'}
          </span>
          <span className="own-text">
            <span className="own-team">{nameOf(ownTeamId!)}</span>
            <strong>{own.correct ? tm.ownRight : own.slot < 0 && !buzz ? tm.ownNoAnswer : tm.ownWrong}</strong>
            {own.correct ? <span>{buzz ? tm.ownPoint : guess.steal ? tm.stolen : tm.ownCard}</span> : buzz?.minus ? <span>{tm.ownMinus}</span> : ownSpan && <span>{tm.ownGuessed(ownSpan)}</span>}
          </span>
        </div>
      )}
      {own && guess.steal && !correct && <p className="mode-note out">{tm.stealMissed}</p>}
      {/* The banner already says it, unless there are other teams' results to tell. */}
      {(!own || shared) && <p className="verdict">
        {buzz
          ? buzz.playerId === null
            ? tm.buzzVerdictNobody
            : buzz.right
              ? tm.buzzVerdictRight(nameOf(buzz.playerId))
              : (buzz.minus ? tm.buzzVerdictMinus : tm.buzzVerdictWrong)(nameOf(buzz.playerId))
          : shared
          ? !right.length
            ? tm.sharedNobody
            : !wrong.length
              ? tm.sharedAllRight
              : tm.sharedSomeRight(right.length, shared.length)
          : (guess.steal ? (correct ? tm.otherStole : tm.otherStealMissed) : correct ? tm.otherRight : tm.otherWrong)(nameOf(guess.playerId))}
      </p>}
      {shared && right.length > 0 && wrong.length > 0 && (
        <>
          <p className="mode-note">{tm.sharedRight(right)}</p>
          <p className="mode-note out">{tm.sharedWrong(wrong)}</p>
        </>
      )}
      {misses.map((m) => (
        <p key={m.playerId} className="mode-note out guessed">
          {t.game.guessed(nameOf(m.playerId), m.span)}
        </p>
      ))}
      {bonus && <BonusOutcome result={bonus} team={guess.bonusBy && guess.bonusBy !== ownTeamId ? nameOf(guess.bonusBy) : undefined} />}
      {shared?.[0]?.bonus && (
        <SharedBonusOutcome question={shared[0].bonus.question} teams={shared.filter((r) => r.bonus?.correct).map((r) => nameOf(r.playerId))} />
      )}
      {bets.length > 0 && <p className="mode-note">{tm.sharedBets(bets)}</p>}
      {shared?.filter((r) => r.eliminated).map((r) => (
        <p key={r.playerId} className="mode-note out">
          {tm.eliminated(nameOf(r.playerId))}
        </p>
      ))}
      {guess.spared && <p className="mode-note">{tm.sharedSpared}</p>}
      {guess.coin && <p className="mode-note">{tm.coinEarned(who)}</p>}
      {guess.timeout && <p className="mode-note out">{tm.timeout}</p>}
      {guess.fast && <p className="mode-note">{tm.fast}</p>}
      {!!guess.bet && (
        <p className={`mode-note ${correct ? '' : 'out'}`}>{correct ? tm.starsWon(guess.bet, who) : tm.starsLost(guess.bet, who)}</p>
      )}
      {guess.bet === undefined && !guess.fast && !!guess.stars && guess.stars > 0 && <p className="mode-note">{tm.introStars(guess.stars)}</p>}
      {guess.stealNext && <p className="mode-note">{tm.stealNext(nameOf(guess.stealNext))}</p>}
      {guess.eliminated && <p className="mode-note out">{tm.eliminated(nameOf(guess.playerId))}</p>}
      {isSecret(guess) ? (
        <p className="mode-note">{tm.stealSecret}</p>
      ) : (
        <>
          <SongArt song={song} className="reveal-art" />
          <AnswerCard song={song} />
          <FunFact song={song} />
        </>
      )}
    </div>
  );
}

/** The button after the reveal: what comes next. `songFor` is the usual text, the next team's song. */
export function nextLabel(t: Messages, game: Pick<GameState, 'mode' | 'lastGuess'>, nextTeam: string, songFor: (team: string) => string): string {
  if (game.mode === 'duel') return t.duel.next;
  if (game.mode === 'buzz' || game.mode === 'shared') return t.modes.buzzNext;
  return game.lastGuess?.stealNext ? t.modes.nextSteal(nextTeam) : songFor(nextTeam);
}

/** The song's title and artist (and where it's from), for judging an answer in mode 'buzz'. */
export function AnswerCard({ song }: { song: Song }) {
  const t = useT();
  return (
    <div className="song-card big-card">
      <span className="year">{song.year}</span>
      <span className="title">{song.title}</span>
      <span className="artist">
        {song.artist}
        {song.from && <span className="from">{t.game.fromWork(song.from)}</span>}
      </span>
    </div>
  );
}

/** Mode 'buzz': every team's songs it knew, in place of a timeline to place on. */
export function BuzzBoard({ players, targetCards, highlightId }: { players: readonly Player[]; targetCards: number; highlightId?: string }) {
  const t = useT();
  return (
    <section className="panel board-timeline buzz-list">
      <h2>{t.modes.buzzKnown}</h2>
      {players.map((p) => (
        <div key={p.id} className="final-timeline">
          <h3>
            {p.name}{' '}
            <Score player={p} target={targetCards} />
          </h3>
          <Timeline cards={p.timeline} highlightId={highlightId} compact />
        </div>
      ))}
    </section>
  );
}

/**
 * The years around a spot on a timeline, as "between 1964 and 1990". Null when there is
 * nothing to show: an empty timeline, or no spot picked (the time ran out).
 */
export function guessedSpan(
  cards: readonly Song[],
  slot: number,
  t: Pick<Messages['game'], 'guessedBefore' | 'guessedAfter' | 'guessedBetween'>,
): string | null {
  if (!cards.length || slot < 0 || slot > cards.length) return null;
  if (slot === 0) return t.guessedBefore(cards[0].year);
  if (slot === cards.length) return t.guessedAfter(cards[cards.length - 1].year);
  return t.guessedBetween(cards[slot - 1].year, cards[slot].year);
}

/**
 * Once a song is placed, bring everyone up to the answer and the fun fact: the host's screen
 * and every phone, wherever they had scrolled to (often down at the timeline). Scrolls to the
 * panel the reveal sits in, so its heading shows too, and leaves the page alone when that is
 * already near the top of the screen.
 */
function scrollToReveal(reveal: HTMLElement | null) {
  // The TV screen stays put: the video is at the top.
  if (reveal?.closest('.game.tv')) return;
  const target = reveal?.closest<HTMLElement>('.panel') ?? reveal;
  if (!target || typeof target.scrollIntoView !== 'function') return;
  const top = target.getBoundingClientRect().top;
  if (top >= 0 && top < window.innerHeight * 0.25) return;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
}

/** A fun fact about the song (written for its deck, or from Wikipedia). Shows nothing until found, or if none is. */
function FunFact({ song }: { song: GameState['deck'][number] }) {
  const t = useT();
  const lang = useLang();
  const [fact, setFact] = useState<{ id: string; lang: string; fact: SongFact | null } | null>(null);
  useEffect(() => {
    let live = true;
    loadFact(song).then((f) => live && setFact({ id: song.id, lang, fact: f }));
    return () => {
      live = false;
    };
  }, [song, lang]);
  if (!fact || fact.id !== song.id || fact.lang !== lang || !fact.fact) return null;
  const { text, about, title, url } = fact.fact;
  return (
    <aside className="fun-fact">
      <p className="fun-fact-label">{!url ? t.game.didYouKnow : about === 'song' ? t.game.aboutSong : t.game.aboutArtist}</p>
      <p>{text}</p>
      {url && (
        <a href={url} target="_blank" rel="noreferrer">
          {t.game.onWikipedia(title ?? '')}
        </a>
      )}
    </aside>
  );
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function Finished({
  state,
  onPlayAgain,
  ownTeamId,
  replay,
  replayError,
}: {
  state: Pick<GameState, 'players' | 'winnerIds' | 'mode' | 'extras' | 'lastGuess'>;
  onPlayAgain?: () => void;
  /** On a phone: the team it plays for, told how it went. */
  ownTeamId?: string | null;
  /** The songs can be played again. */
  replay?: Replay;
  /** Why the last one asked for didn't play. */
  replayError?: string | null;
}) {
  const t = useT();
  const winners = state.players.filter((p) => state.winnerIds.includes(p.id));
  const placed = standings(state.players, state.winnerIds);
  const own = placed.find((s) => s.player.id === ownTeamId);
  const last = state.lastGuess?.song;
  /** The points there aren't songs on a timeline. */
  const duel = modeOf(state) === 'duel';
  return (
    <section className="panel finished" style={{ '--teams': state.players.length, '--cards': Math.max(...state.players.map((p) => p.timeline.length)) } as CSSProperties}>
      {own && (
        <div className={`own-result ${own.place === 1 ? 'right' : 'placed'}`} role="status">
          <span className="own-mark" aria-hidden>
            {MEDALS[own.place - 1] ?? '♪'}
          </span>
          <span className="own-text">
            <span className="own-team">{own.player.name}</span>
            <strong>{own.place === 1 ? t.remote.you1st : t.remote.youPlaced(own.place, state.players.length)}</strong>
          </span>
        </div>
      )}
      <h1>{winners.length > 1 && winners.length === state.players.length ? t.game.allWin : t.game.wins(winners.map((w) => w.name))}</h1>
      {/* The winning placement goes straight here, so its answer is told here too. */}
      {last && (
        <p className="last-song">
          <span className="muted">{t.game.lastSong}</span> <strong>{last.year}</strong> {last.title} · {last.artist}
        </p>
      )}
      {replayError && <p className="warn center replay-error">{replayError}</p>}
      {onPlayAgain && (
        <div className="again">
          <button className="primary big" onClick={onPlayAgain}>
            {t.game.playAgain}
          </button>
          <p className="hint">{t.game.playAgainHint}</p>
        </div>
      )}
      {placed.map(({ player: p, place }) => (
        <div key={p.id} className={`final-timeline ${place === 1 ? 'first' : ''}`}>
          <h2>
            {MEDALS[place - 1] ?? `${place}.`} {p.name}{' '}
            <span className="muted">
              {duel ? t.duel.points(scoreOf(p)) : usesStars(state) ? t.modes.points(p.timeline.length, p.stars ?? 0) : p.minus ? t.modes.lessMinus(p.timeline.length, p.minus) : t.game.cards(p.timeline.length)}
            </span>
          </h2>
          {!duel && <Timeline cards={p.timeline} compact replay={replay} />}
        </div>
      ))}
    </section>
  );
}
