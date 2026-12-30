/**
 * Plays the ready-made lists' videos and songs from a YouTube playlist with YouTube's own embedded player
 * (the IFrame Player API), kept behind the same cover as the hidden Spotify
 * player so nobody sees the video or its title. The host can open it from
 * the player bar if the Play button doesn't work (some phones only let
 * YouTube start after a tap on its own player).
 */
import { msg } from '../i18n';
import { loadScript, SongNotFoundError, type Playback, type Progress, type StartAt } from '../spotify/playback';

interface YTPlayer {
  cueVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** YouTube's player states. */
const ENDED = 0;
const PLAYING = 1;
const BUFFERING = 3;
const CUED = 5;
/** Silent while getting to where a song starts: never longer than this. */
const LANDING_MAX_MS = 4000;
/** This close to the spot counts as there. */
const LANDING_SLACK_MS = 1500;

/** Error codes for a video that is gone, private, or not allowed in other sites' players. */
const UNAVAILABLE = new Set([100, 101, 150]);

let api: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  api ??= new Promise<YTNamespace>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      before?.();
      resolve(window.YT!);
    };
    loadScript('https://www.youtube.com/iframe_api').catch((e) => {
      api = null;
      reject(e);
    });
  });
  return api;
}

/**
 * `video`: the player is shown as a music video (the TV screen), so YouTube's
 * own buttons are left out; the game's player bar controls it.
 */
export async function createYouTubePlayback(host: HTMLElement, { video = false } = {}): Promise<Playback> {
  const YT = await loadApi();
  const mount = document.createElement('div');
  // Added, not replacing: a player being closed may still be in there, and removes only itself.
  host.append(mount);
  let listener: (playing: boolean) => void = () => {};
  let progress: (p: Progress) => void = () => {};
  let unavailable: (error: SongNotFoundError) => void = () => {};
  /** Called once with the result of cueing a video. */
  let cued: ((error: number | null) => void) | null = null;
  let videoId: string | null = null;
  let ticker: ReturnType<typeof setInterval> | undefined;

  /** Where the loaded video starts (see StartAt), until it has started. */
  let startAt: StartAt | undefined;
  /** Started, but where it starts isn't known until YouTube says how long it is. */
  let pickWhenPlaying: StartAt | undefined;
  /**
   * Muted on the way to where the song starts, so the beginning isn't heard:
   * the spot, in ms, and the timer that turns the sound back on regardless.
   */
  let landing: { at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  const land = () => {
    if (!landing) return;
    clearTimeout(landing.timer);
    landing = null;
    player.unMute();
  };
  const goTo = (at: number) => {
    if (landing) landing.at = at;
    player.seekTo(at / 1000, true);
  };

  const report = () => {
    const pos = player.getCurrentTime?.() ?? 0;
    const dur = player.getDuration?.() ?? 0;
    if (landing && pos * 1000 >= landing.at - LANDING_SLACK_MS) land();
    // Not the beginning while it is on its way to the spot.
    if (landing) return;
    progress({ positionMs: Math.round(pos * 1000), durationMs: dur > 0 ? Math.round(dur * 1000) : 0 });
  };

  let player!: YTPlayer;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg().errors.youtubePlayerTimeout)), 15000);
    player = new YT.Player(mount, {
      width: '100%',
      height: 200,
      playerVars: { playsinline: 1, controls: video ? 0 : 1, rel: 0, modestbranding: 1, disablekb: 1, fs: 0, iv_load_policy: 3 },
      events: {
        onReady: () => {
          clearTimeout(timer);
          resolve();
        },
        onStateChange: ({ data }) => {
          if (data === CUED) {
            cued?.(null);
            cued = null;
          }
          if (data === PLAYING && pickWhenPlaying) {
            const dur = player.getDuration?.() ?? 0;
            const at = dur > 0 ? pickWhenPlaying(Math.round(dur * 1000)) : 0;
            pickWhenPlaying = undefined;
            if (at > 0) goTo(at);
            else land();
          }
          const playing = data === PLAYING || data === BUFFERING;
          listener(playing);
          clearInterval(ticker);
          if (playing) ticker = setInterval(report, 500);
          if (data !== CUED) report();
          if (data === ENDED) listener(false);
        },
        onError: ({ data }) => {
          listener(false);
          if (cued) {
            cued(data);
            cued = null;
          } else if (UNAVAILABLE.has(data)) {
            // Loaded, but not allowed to play here: loading it again would fail the same way.
            videoId = null;
            unavailable(new SongNotFoundError(msg().errors.videoUnavailable));
          }
        },
      },
    });
  }).catch((e) => {
    // Not left behind: "Try again" makes a new one.
    try {
      player?.destroy();
    } catch {
      /* it never got going */
    }
    mount.remove();
    throw e;
  });

  return {
    kind: 'youtube',
    video,
    async prepare(song, at) {
      player.pauseVideo();
      land();
      pickWhenPlaying = undefined;
      startAt = at;
      if (!song.youtubeId) throw new SongNotFoundError(msg().errors.videoMissing);
      if (song.youtubeId === videoId) return;
      videoId = song.youtubeId;
      const error = await new Promise<number | null>((resolve) => {
        cued = resolve;
        player.cueVideoById(song.youtubeId!);
        // Some browsers don't report "cued": carry on after a while; a broken video still reports its error on Play.
        setTimeout(() => resolve(null), 5000);
      });
      cued = null;
      if (error !== null) {
        videoId = null;
        throw UNAVAILABLE.has(error) ? new SongNotFoundError(msg().errors.videoUnavailable) : new Error(msg().errors.youtubeError(error));
      }
      progress({ positionMs: 0, durationMs: 0 });
    },
    async play() {
      const pick = startAt;
      startAt = undefined;
      if (pick) {
        // Silent until it is at the spot: YouTube may play a moment of the beginning first.
        player.mute();
        landing = { at: Number.POSITIVE_INFINITY, timer: setTimeout(land, LANDING_MAX_MS) };
        const dur = player.getDuration?.() ?? 0;
        if (dur > 0) {
          const at = pick(Math.round(dur * 1000));
          if (at > 0) goTo(at);
          else land();
        } else pickWhenPlaying = pick;
      }
      player.playVideo();
    },
    async pause() {
      player.pauseVideo();
    },
    async seek(ms) {
      land();
      pickWhenPlaying = undefined;
      player.seekTo(ms / 1000, true);
      report();
    },
    async stop() {
      land();
      pickWhenPlaying = undefined;
      startAt = undefined;
      player.pauseVideo();
      listener(false);
    },
    onStateChange(cb) {
      listener = cb;
    },
    onProgress(cb) {
      progress = cb;
    },
    onUnavailable(cb) {
      unavailable = cb;
    },
    setVolume(volume) {
      player.setVolume(Math.round(Math.max(0, Math.min(1, volume)) * 100));
    },
    destroy() {
      clearInterval(ticker);
      if (landing) clearTimeout(landing.timer);
      // YouTube's destroy() removes its own frame (which took the place of `mount`).
      player.destroy();
      mount.remove();
    },
  };
}
