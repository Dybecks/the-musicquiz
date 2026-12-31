import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Song } from '../../game/engine';
import { spotifyIdOf, type Audio } from '../../multiplayer/protocol';
import { findTrackUri } from '../../spotify/api';
import {
  BrowserCantPlayError,
  PremiumNeededError,
  createEmbedPlayback,
  createPremiumPlayback,
  createSilentPlayback,
  type Playback,
  type PlaybackKind,
} from '../../spotify/playback';
import { createYouTubePlayback } from '../../youtube/playback';
import { videoFirst } from '../../youtube/videoFirst';

/** A bit into the song, near the first chorus, with at least 30 seconds left to hear. */
export const hitStartMs = (durationMs: number) => Math.round(Math.max(0, Math.min(durationMs * 0.22, durationMs - 30_000)));

/** Sent to phones that play the music themselves this often, so they stay in step. */
const SYNC_MS = 10_000;

interface Options {
  mode: PlaybackKind;
  onModeChange: (mode: PlaybackKind) => void;
  /** Songs with a music video play as the video. */
  videos: boolean;
  song: Song | null;
  /** The song may start now: it loads before that, while the month is presented. */
  go: boolean;
  /** Where the hidden player and the video go. */
  hiddenHost: RefObject<HTMLDivElement | null>;
  videoHost: RefObject<HTMLDivElement | null>;
  /** For the phones that play the music themselves. */
  setAudio: (audio: Audio | null) => void;
}

/**
 * Plays the New Year quiz's songs, one after another. The quiz knows its songs beforehand and
 * shows their names, so this is a good deal simpler than the player in Game.tsx: nothing to
 * hide, and a song that can't be played is said so, and answered by its title.
 */
export function useSongPlayer({ mode, onModeChange, videos, song, go, hiddenHost, videoHost, setAudio }: Options) {
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [playing, setPlaying] = useState(false);
  /** The id of the song that is loaded. */
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<Pick<Audio, 'spotifyId' | 'youtubeId'> | null>(null);
  const progress = useRef({ positionMs: 0, at: 0 });
  /** The song that has been started by itself. */
  const started = useRef<string | null>(null);

  /** Spotify's own player can't play here: the hidden one can. */
  const otherPlayer = useCallback(
    (e: unknown) => {
      if (!(e instanceof PremiumNeededError || e instanceof BrowserCantPlayError)) return false;
      onModeChange('embed');
      return true;
    },
    [onModeChange],
  );

  useEffect(() => {
    let gone = false;
    let mine: Playback | null = null;
    setPlayback(null);
    setLoaded(null);
    setPlaying(false);
    setFailed(false);
    const make = async () => {
      const usual =
        mode === 'premium'
          ? await createPremiumPlayback()
          : mode === 'embed'
            ? await createEmbedPlayback(hiddenHost.current!)
            : mode === 'youtube'
              ? await createYouTubePlayback(hiddenHost.current!)
              : createSilentPlayback();
      if (!videos) return usual;
      try {
        return videoFirst(await createYouTubePlayback(videoHost.current!, { video: true }), usual);
      } catch {
        return usual;
      }
    };
    make().then(
      (p) => {
        if (gone) return p.destroy();
        mine = p;
        p.onStateChange(setPlaying);
        p.onProgress((pr) => {
          progress.current = { positionMs: pr.positionMs, at: performance.now() };
        });
        p.onUnavailable?.(() => setFailed(true));
        setPlayback(p);
      },
      (e) => {
        if (!gone && !otherPlayer(e)) setFailed(true);
      },
    );
    return () => {
      gone = true;
      mine?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, videos, attempt]);

  const id = song?.id ?? null;
  useEffect(() => {
    if (!playback) return;
    setLoaded(null);
    setSource(null);
    setPlaying(false);
    started.current = null;
    if (!song) return void playback.stop().catch(() => {});
    setFailed(false);
    let gone = false;
    playback.prepare(song, hitStartMs).then(
      () => {
        if (gone) return;
        progress.current = { positionMs: 0, at: performance.now() };
        setLoaded(song.id);
        if (playback.kind === 'youtube') setSource(song.youtubeId ? { youtubeId: song.youtubeId } : null);
        else if (playback.kind !== 'none')
          void findTrackUri(song)
            .then((uri) => {
              const spotifyId = spotifyIdOf(uri);
              if (!gone && spotifyId) setSource({ spotifyId });
            })
            .catch(() => {});
      },
      (e) => {
        if (!gone && !otherPlayer(e)) setFailed(true);
      },
    );
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playback, id]);

  const play = async () => {
    if (!playback) return;
    try {
      await playback.play();
      setFailed(false);
    } catch (e) {
      if (!otherPlayer(e)) setFailed(true);
    }
  };

  // Browsers allow sound only once someone has tapped the page: after a reload the Play button is left.
  const ready = !!id && loaded === id;
  useEffect(() => {
    if (!ready || !go || started.current === id) return;
    const tapped = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
    if (!tapped) return;
    started.current = id;
    void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, go, id]);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!playing || !source) return;
    const timer = setInterval(() => setTick((n) => n + 1), SYNC_MS);
    return () => clearInterval(timer);
  }, [playing, source]);
  useEffect(() => {
    if (!source) return setAudio(null);
    const { positionMs, at } = progress.current;
    setAudio({ ...source, playing, positionMs: Math.round(positionMs + (playing ? performance.now() - at : 0)) });
  }, [setAudio, source, playing, tick]);
  useEffect(() => () => setAudio(null), [setAudio]);

  return {
    playing,
    ready: ready && go,
    failed,
    /** The song's music video is on. */
    video: ready && !!playback?.video,
    silent: playback?.kind === 'none',
    toggle: () => void (playing ? playback?.pause().catch(() => {}) : play()),
    again: () => setAttempt((n) => n + 1),
  };
}
