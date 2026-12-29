/**
 * Two ways to play a song without showing its title:
 *
 *  - "premium": the Spotify Web Playback SDK turns this browser tab into a
 *    Spotify Connect device and plays the full track. Needs Spotify Premium.
 *  - "embed": the Spotify Embed (iFrame API) player, kept hidden behind a
 *    cover. Needs no login for songs with a known Spotify id; it plays the
 *    full track if the browser is signed in to Spotify, otherwise a preview.
 *
 * Songs without a known id are found via search, which needs the login.
 */
import type { Song } from '../game/engine';
import { findTrackUri, trackDurationMs, getPlaybackState, pauseDevice, playOnDevice, RateLimitError, resumeDevice, seekDevice, SpotifyError, transferPlayback, type PlaybackState } from './api';
import { getAccessToken } from './auth';
import { msg } from '../i18n';

export type PlaybackKind = 'premium' | 'embed' | 'youtube' | 'none';

/** Where in the song playback is, as last reported by the player. `durationMs` is 0 while unknown. */
export interface Progress {
  positionMs: number;
  durationMs: number;
}

/**
 * Where to start a song that was just loaded, in ms, worked out from its
 * length (0 when the player doesn't know it). Asked once, when the song first
 * plays, so the song starts right there instead of jumping after it began.
 */
export type StartAt = (durationMs: number) => number;

export interface Playback {
  kind: PlaybackKind;
  /**
   * Look up and load the song. Rejects with a readable message if it can't be played.
   * `startAt`: where it starts when first played; missing, at the beginning.
   */
  prepare(song: Song, startAt?: StartAt): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  stop(): Promise<void>;
  /** Jumps `ms` into the song. */
  seek(ms: number): Promise<void>;
  onStateChange(cb: (playing: boolean) => void): void;
  /** Called whenever the player says where in the song it is. */
  onProgress(cb: (p: Progress) => void): void;
  /** Called when a song that loaded turns out not to be playable (YouTube only says so for some videos on Play). */
  onUnavailable?(cb: (error: SongNotFoundError) => void): void;
  /** Sets the volume here, 0 to 1. Missing where the player can't (Spotify's embed). */
  setVolume?(volume: number): void;
  /** The loaded song shows as a music video (src/youtube/videoFirst.ts and the TV screen). */
  readonly video?: boolean;
  destroy(): void;
}

/** Pauses between the tries to start a song in the browser. */
const RETRY_WAITS_MS = [1000, 2000];
/** How long a song may take to be heard after Spotify said yes. */
const START_WAIT_MS = 3000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      // Out of the way, so that trying again loads it again.
      s.remove();
      reject(new Error(msg().errors.couldNotLoad(/youtube/.test(src) ? 'YouTube' : 'Spotify')));
    };
    document.body.appendChild(s);
  });
}

/** The song isn't on Spotify: skipping it helps. */
export class SongNotFoundError extends Error {
  constructor(message = msg().errors.songNotFound) {
    super(message);
  }
}

/** The logged-in account has no Premium, so Spotify won't play in the browser: the hidden player can. */
export class PremiumNeededError extends Error {
  constructor() {
    super(msg().errors.premiumNeeded);
  }
}

/** Spotify's browser player doesn't work in this browser: the hidden player can still play. */
export class BrowserCantPlayError extends Error {
  constructor() {
    super(msg().errors.browserCantPlay);
  }
}

/**
 * Whether the browser has the copy protection (DRM) Spotify's browser player
 * needs: Widevine, or Apple's in Safari. Some browsers, such as Zen, have none.
 * Unsure counts as yes: the player is then tried.
 */
export async function hasSpotifyDrm(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.requestMediaKeySystemAccess || 'WebKitMediaKeys' in window) return true;
  const config = [{ initDataTypes: ['cenc', 'sinf'], audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"' }] }];
  const supported = (system: string) => navigator.requestMediaKeySystemAccess(system, config).then(() => true);
  // Firefox may be fetching its Widevine part, which can take long.
  const unsure = wait(3000).then(() => true);
  return Promise.race([unsure, Promise.any(['com.widevine.alpha', 'com.apple.fps'].map(supported)).catch(() => false)]);
}

export async function uriFor(song: Song): Promise<string> {
  const uri = await findTrackUri(song);
  if (!uri) throw new SongNotFoundError();
  return uri;
}

/* ---------------- Web Playback SDK (Premium) ---------------- */

interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  activateElement(): Promise<void>;
  /** null when this player isn't the one Spotify plays on. */
  getCurrentState(): Promise<unknown | null>;
  addListener(event: string, cb: (arg: any) => void): void;
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: { Player: new (opts: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume?: number }) => SdkPlayer };
    onSpotifyIframeApiReady?: (api: IFrameApi) => void;
  }
}

let sdkReady: Promise<void> | null = null;
function loadSdk(): Promise<void> {
  sdkReady ??= new Promise<void>((resolve, reject) => {
    if (window.Spotify) return resolve();
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    loadScript('https://sdk.scdn.co/spotify-player.js').catch((e) => {
      // Asked for again by "Try again".
      sdkReady = null;
      reject(e);
    });
  });
  return sdkReady;
}

/**
 * Only the first Spotify player on a page works: a later one says it is ready,
 * but Spotify answers "Device not found" to everything sent to it, for good
 * (seen in Chrome, December 2026). So there is one player, kept until the page
 * is left and handed to each new game or screen that needs it.
 */
let shared: Promise<Playback> | null = null;
/** Counts who has the player, so one that lets go of it late doesn't stop the next. */
let holder = 0;

export async function createPremiumPlayback(): Promise<Playback> {
  shared ??= connectPlayer().catch((e) => {
    shared = null;
    throw e;
  });
  const player = await shared;
  const mine = ++holder;
  return {
    ...player,
    destroy() {
      if (mine === holder) player.destroy();
    },
  };
}

async function connectPlayer(): Promise<Playback> {
  if (!(await hasSpotifyDrm())) throw new BrowserCantPlayError();
  await loadSdk();
  const player = new window.Spotify!.Player({
    name: 'The Music Quiz',
    volume: 0.8,
    getOAuthToken: (cb) => {
      void getAccessToken()
        .then((t) => t && cb(t))
        .catch(() => {});
    },
  });
  let listener: (playing: boolean) => void = () => {};
  let progress: (p: Progress) => void = () => {};
  let uri: string | null = null;
  let started = false;
  let durationMs = 0;
  const report = (positionMs: number, duration: number) => {
    if (duration > 0) durationMs = duration;
    progress({ positionMs, durationMs });
  };
  /** Progress from Spotify's report, if it is about this song. */
  const reportFrom = (s: PlaybackState | null) => {
    const item = s?.item;
    if (!item || !uri || (item.uri !== uri && item.linked_from?.uri !== uri)) return;
    report(s!.progress_ms ?? 0, item.duration_ms ?? 0);
  };

  const deviceId = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg().errors.playerTimeout)), 15000);
    player.addListener('ready', ({ device_id }) => {
      clearTimeout(timer);
      resolve(device_id);
    });
    player.addListener('initialization_error', () => reject(new BrowserCantPlayError()));
    player.addListener('authentication_error', ({ message }) => reject(new Error(message)));
    player.addListener('account_error', () => reject(new PremiumNeededError()));
    void player.connect();
  }).catch((e) => {
    // Not left behind: "Try again" makes a new one.
    player.disconnect();
    throw e;
  });
  // The SDK drops its device when the connection is lost (a sleeping computer,
  // a tab left in the background): connect again so Spotify lists it again.
  player.addListener('not_ready', () => void player.connect());
  /**
   * The first song is started here, in the browser. After that every command
   * goes to wherever Spotify plays now (no device id), so a speaker or phone
   * picked in the Spotify app keeps the music, even one Spotify hides from
   * apps (often a Sonos). Only when nothing is active any more does the song
   * come back here.
   *
   * Spotify's report of where it plays isn't trusted for this: after a move it
   * can name no device, or still name this one, for a while.
   */
  let startedHere = false;
  /** A song has played here at some time, so this browser can. */
  let everPlayed = false;
  /** Where the next command goes: '' is the device Spotify plays on now. */
  const target = () => (startedHere ? '' : deviceId);

  /** Spotify won't let the game control the device the music is on now. */
  const refused = (e: unknown) => e instanceof SpotifyError && !(e instanceof RateLimitError) && e.status === 403;
  /** No device is active any more. */
  const noDevice = (e: unknown) => e instanceof SpotifyError && !(e instanceof RateLimitError) && e.status === 404;
  const cantControl = () => new Error(msg().errors.connectCantControl);
  const playingHere = async () => {
    const st = (await player.getCurrentState().catch(() => null)) as { paused?: boolean } | null;
    return !!st && !st.paused;
  };

  player.addListener('player_state_changed', (state) => {
    // Only progress of this song: right after a new song is asked for, Spotify still reports the last one.
    const track = state?.track_window?.current_track;
    const thisSong = !track || (!!uri && (track.uri === uri || track.linked_from?.uri === uri));
    if (state && thisSong && typeof state.position === 'number') report(state.position, state.duration ?? 0);
    if (state && !state.paused) return listener(true);
    // Paused or gone here: paused, or moved to another device in the app.
    void getPlaybackState()
      .then(async (s) => {
        if (!s) return; // Spotify says nothing (a hidden device): leave the button as it is.
        if (await playingHere()) return; // Started here while Spotify was asked.
        reportFrom(s);
        listener(s.device?.id !== deviceId && s.is_playing);
      })
      .catch(() => {});
  });

  /**
   * Music on another device reports no progress by itself: ask Spotify once,
   * a moment after a command, so the bar shows where the song is.
   */
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  const syncSoon = async () => {
    if (await playingHere()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => void getPlaybackState().then(reportFrom).catch(() => {}), 1200);
  };

  /** The browser refused to play sound without a tap. */
  let soundBlocked = false;
  player.addListener('autoplay_failed', () => (soundBlocked = true));

  /** The browser failed to load or decode the song. */
  let songFailed = false;
  player.addListener('playback_error', () => (songFailed = true));
  /** A song that never got going: if none ever did, this browser can't. */
  const didNotStart = () => (everPlayed ? new Error(msg().errors.songDidNotStart) : new BrowserCantPlayError());

  /** Whether the song really plays here, a moment after Spotify was asked to. */
  const startsHere = async (song: string) => {
    for (let waited = 0; waited < START_WAIT_MS; waited += 250) {
      if (soundBlocked || songFailed || uri !== song) return false;
      if (await playingHere()) return true;
      await wait(250);
    }
    return false;
  };

  /** The song was let go of while it was starting (the host switched to YouTube, say): stop it once it is heard. */
  const hushLate = async () => {
    for (let waited = 0; !uri && waited < START_WAIT_MS; waited += 250) {
      if (await playingHere()) return void player.pause().catch(() => {});
      await wait(250);
    }
  };

  /**
   * Plays the song in this browser. Just after the player started, Spotify can
   * answer "Device not found" for some seconds, or say yes and play nothing.
   * So connect again, make this player the active one and ask again, a few
   * times. Stops by itself when another song was loaded meanwhile.
   */
  const playHere = async (song: string, positionMs = 0) => {
    soundBlocked = false;
    for (let attempt = 0; uri === song; attempt++) {
      const last = attempt >= RETRY_WAITS_MS.length;
      songFailed = false;
      try {
        await playOnDevice(deviceId, song, positionMs);
        if (await startsHere(song)) {
          everPlayed = true;
          return;
        }
        if (uri !== song) return void hushLate();
        if (soundBlocked) throw new Error(msg().errors.soundBlocked);
        if (last) throw didNotStart();
      } catch (e) {
        if (!noDevice(e)) throw e;
        if (last) throw didNotStart();
        await player.connect().catch(() => false);
      }
      await transferPlayback(deviceId, false).catch((err) => {
        if (err instanceof RateLimitError) throw err;
      });
      await wait(RETRY_WAITS_MS[attempt]);
    }
  };

  /** Starts the song: where Spotify plays now, or here if nothing is active. */
  const start = async (song: string, positionMs: number) => {
    await player.activateElement().catch(() => {});
    // A state here means the music wasn't moved away: this player is still the one in use.
    if (!startedHere || (await player.getCurrentState().catch(() => null))) await playHere(song, positionMs);
    else {
      try {
        await playOnDevice('', song, positionMs);
      } catch (e) {
        if (refused(e)) throw cantControl();
        if (!noDevice(e)) throw e;
        await playHere(song, positionMs);
      }
    }
    // Not when the song was skipped (or the game left) before it started.
    if (uri === song) startedHere = true;
  };

  const pauseNow = async () => {
    const device = target();
    if (await playingHere()) return player.pause();
    try {
      await pauseDevice(device);
    } catch (e) {
      // Spotify answers 403 or 404 to pausing what already stopped; only a song still playing means it failed.
      const s = await getPlaybackState().catch(() => null);
      if (s?.is_playing) throw refused(e) ? cantControl() : e;
      if (!s && refused(e)) throw cantControl();
    }
  };

  /** Where the loaded song starts (see StartAt). */
  let startAt: StartAt | undefined;
  /** Spotify starts the song right at the spot, so nothing of the beginning is heard. */
  const firstSpot = async (song: string) => {
    const pick = startAt;
    if (!pick) return 0;
    const length = await trackDurationMs(song).catch(() => 0);
    if (length > 0) durationMs = length;
    return Math.max(0, Math.round(pick(length)));
  };

  return {
    kind: 'premium',
    async prepare(song, at) {
      // No song while the last one is paused, so its last report is left out.
      uri = null;
      await pauseNow().catch(() => {});
      uri = await uriFor(song);
      started = false;
      durationMs = 0;
      startAt = at;
    },
    async play() {
      if (!uri) return;
      if (!started) {
        const song = uri;
        const spot = await firstSpot(song);
        if (uri !== song) return;
        if (spot > 0) report(spot, durationMs);
        await start(song, spot);
        // Another song was loaded while this one was starting.
        if (uri !== song) return;
        started = true;
      } else {
        await player.activateElement().catch(() => {});
        try {
          await resumeDevice(target());
        } catch (e) {
          if (refused(e)) throw cantControl();
          if (!noDevice(e)) throw e;
          // Nothing is active any more: carry on here, where the browser left off if it can.
          if (await player.getCurrentState().catch(() => null)) await player.resume();
          else await playHere(uri);
        }
      }
      listener(true);
      void syncSoon();
    },
    async seek(ms) {
      if (!uri || !started) return;
      if (await playingHere()) await player.seek(Math.round(ms));
      else {
        try {
          await seekDevice(target(), ms);
        } catch (e) {
          throw refused(e) ? cantControl() : e;
        }
        void syncSoon();
      }
      report(ms, durationMs);
    },
    async pause() {
      await pauseNow();
      listener(false);
    },
    async stop() {
      await pauseNow().catch(() => {});
      listener(false);
      uri = null;
      started = false;
    },
    onStateChange(cb) {
      listener = cb;
    },
    onProgress(cb) {
      progress = cb;
    },
    destroy() {
      clearTimeout(syncTimer);
      if (startedHere) void pauseNow().catch(() => {});
      // The player itself stays connected, for the next one who needs it.
      listener = () => {};
      progress = () => {};
      uri = null;
      started = false;
      startedHere = false;
    },
  };
}

/* ---------------- Embed (iFrame API) ---------------- */

interface EmbedController {
  /** `startAt`: seconds into the song where the next play() starts. */
  loadUri(uri: string, preferVideo?: boolean, startAt?: number): void;
  play(): void;
  resume(): void;
  pause(): void;
  /** Seconds into the song. */
  seek(seconds: number): void;
  togglePlay(): void;
  addListener(event: string, cb: (e: any) => void): void;
  destroy(): void;
}
interface IFrameApi {
  createController(el: HTMLElement, opts: { uri: string; width?: string | number; height?: string | number }, cb: (c: EmbedController) => void): void;
}

/** How long the hidden player may take to get ready. */
const READY_TIMEOUT_MS = 15_000;

let iframeApi: Promise<IFrameApi> | null = null;
function loadIframeApi(): Promise<IFrameApi> {
  iframeApi ??= new Promise<IFrameApi>((resolve, reject) => {
    window.onSpotifyIframeApiReady = (api) => resolve(api);
    loadScript('https://open.spotify.com/embed/iframe-api/v1').catch((e) => {
      // Asked for again by "Try again".
      iframeApi = null;
      reject(e);
    });
  });
  return iframeApi;
}

/** How long to wait for the hidden player to say how long a loaded song is. */
const LENGTH_WAIT_MS = 1500;

export async function createEmbedPlayback(host: HTMLElement): Promise<Playback> {
  const api = await loadIframeApi();
  // Its own place: another player may be in the host already when this one is closed.
  const place = document.createElement('div');
  host.append(place);
  let mount: HTMLElement | null = null;
  let controller: EmbedController | null = null;
  let listener: (playing: boolean) => void = () => {};
  let progress: (p: Progress) => void = () => {};
  let ready: Promise<void> = Promise.resolve();
  let loadedUri: string | null = null;
  let started = false;
  /** The loaded song's length as the player last said, 0 while unknown. */
  let lengthMs = 0;
  /** Where the loaded song starts (see StartAt), until it has started. */
  let startAt: StartAt | undefined;
  /** Where the song was last loaded to start, in whole seconds. */
  let loadedAt = 0;
  /** Not known before the song played: jump once the player says how long it is. */
  let jumpWhenKnown: StartAt | undefined;
  /** Called when the player is ready after a load. */
  let onLoaded: (() => void) | null = null;

  const ensureController = (uri: string) =>
    new Promise<void>((resolve, reject) => {
      // Never ready: say so (with "Try again"), instead of looking for the song forever.
      const timer = setTimeout(() => {
        if (el === mount) {
          controller?.destroy();
          controller = null;
          mount = null;
        }
        reject(new Error(msg().errors.playerTimeout));
      }, READY_TIMEOUT_MS);
      // Each try gets its own place, so a slow one can't end up in the next one's.
      const el = document.createElement('div');
      mount = el;
      place.replaceChildren(el);
      api.createController(el, { uri, width: '100%', height: 152 }, (c) => {
        // Too late: a new try has its own player.
        if (el !== mount) return c.destroy();
        controller = c;
        // A 30-second preview may end without reporting a pause: treat the end as stopped.
        c.addListener('playback_update', (e) => {
          const { isPaused, position, duration } = e.data;
          if (duration > 0) lengthMs = duration;
          listener(!isPaused && !(duration > 0 && position >= duration));
          if (typeof position === 'number') progress({ positionMs: position, durationMs: duration > 0 ? duration : 0 });
          if (jumpWhenKnown && started && !isPaused && duration > 0) {
            const at = jumpWhenKnown(duration);
            jumpWhenKnown = undefined;
            if (at >= 1000) c.seek(Math.floor(at / 1000));
          }
        });
        c.addListener('ready', () => {
          clearTimeout(timer);
          onLoaded?.();
          resolve();
        });
      });
    });

  /** Loads the song again (or another), to start `startSec` into it on play(). */
  const load = (uri: string, startSec: number) => {
    if (uri !== loadedUri) lengthMs = 0;
    loadedAt = startSec;
    ready = new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        onLoaded = null;
        resolve();
      };
      const timer = setTimeout(done, 3000);
      onLoaded = done;
      controller!.loadUri(uri, false, startSec);
    });
  };
  /** Waits a moment for the player to say how long the song is. */
  const lengthKnown = async () => {
    for (let waited = 0; lengthMs <= 0 && waited < LENGTH_WAIT_MS; waited += 100) await wait(100);
  };

  return {
    kind: 'embed',
    async prepare(song, at) {
      controller?.pause();
      const uri = await uriFor(song);
      started = false;
      startAt = at;
      jumpWhenKnown = undefined;
      if (!controller) {
        lengthMs = 0;
        loadedAt = 0;
        ready = ensureController(uri);
      } else if (uri !== loadedUri) load(uri, 0);
      loadedUri = uri;
      await ready;
      // Load it to start at its spot now, so Play doesn't wait for that.
      if (at) await lengthKnown();
      const spot = at ? Math.floor(Math.max(0, at(lengthMs)) / 1000) : 0;
      if (spot !== loadedAt && loadedUri === uri) {
        load(uri, spot);
        await ready;
      }
    },
    async play() {
      await ready;
      if (!started) {
        const pick = startAt;
        startAt = undefined;
        if (pick && loadedUri) {
          // Where to start may have changed since the song was loaded (a phone following the host).
          const spot = lengthMs > 0 ? Math.floor(Math.max(0, pick(lengthMs)) / 1000) : 0;
          if (lengthMs > 0 && Math.abs(spot - loadedAt) > 2) {
            load(loadedUri, spot);
            await ready;
          } else if (lengthMs <= 0 && loadedAt === 0) jumpWhenKnown = pick;
        }
        controller?.play();
        started = true;
      } else controller?.resume();
    },
    async pause() {
      controller?.pause();
    },
    async seek(ms) {
      await ready;
      if (started) controller?.seek(ms / 1000);
    },
    async stop() {
      controller?.pause();
      started = false;
    },
    onStateChange(cb) {
      listener = cb;
    },
    onProgress(cb) {
      progress = cb;
    },
    destroy() {
      controller?.destroy();
      // A player still on its way is closed when it arrives.
      mount = null;
      controller = null;
      place.remove();
    },
  };
}

/* ---------------- No audio (rules demo / play the music yourself) ---------------- */

export function createSilentPlayback(): Playback {
  return {
    kind: 'none',
    async prepare() {},
    async play() {},
    async pause() {},
    async stop() {},
    async seek() {},
    onStateChange() {},
    onProgress() {},
    destroy() {},
  };
}
