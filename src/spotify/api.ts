import type { Song } from '../game/engine';
import { getAccessToken, getClientId, logout } from './auth';
import { locale, msg } from '../i18n';

export class SpotifyError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** How many times one request is refused before the game gives up on it. */
const MAX_ATTEMPTS = 6;
/** Pauses up to this long are waited out on the loading screen; longer ones are not. */
const MAX_AUTO_WAIT_SECONDS = 120;
/** Quotas belong to the Spotify app's developer account, so a block is kept per Client ID. */
const blockedKey = () => `mq.spotifyBlockedUntil:${getClientId()}`;

/**
 * Spotify won't answer for a long while: the game's request quota is used
 * up (Development Mode apps share one quota per developer account), or it
 * asked for a pause too long to sit through.
 */
export class RateLimitError extends SpotifyError {
  constructor(public until: number) {
    super(msg().errors.rateLimit(formatTime(until)), 429);
  }
}

/**
 * The account logged in fine, but the game's Spotify app is in Development
 * Mode and the account isn't on its user list in the developer dashboard.
 * Spotify then refuses every request with a 403.
 */
export class NotRegisteredError extends SpotifyError {
  constructor() {
    super(msg().errors.notRegistered, 403);
  }
}

/** Spotify's wording, e.g. "User not registered in the Developer Dashboard" or "…the user may not be registered." */
export function isNotRegistered(status: number, message: string): boolean {
  return status === 403 && /not (be )?registered/i.test(message);
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return sameDay ? msg().errors.today(time) : `${d.toLocaleDateString(locale(), { weekday: 'long' })} ${time}`;
}

/**
 * When Spotify says "too many requests", every request waits until then,
 * not just the one that was refused: firing the others anyway only makes
 * Spotify wait longer. A long block is remembered across page loads, so a
 * reload doesn't knock on Spotify's door again. Screens can listen to show
 * a short wait.
 */
let blockedUntil = (() => {
  try {
    return Number(localStorage.getItem(blockedKey())) || 0;
  } catch {
    return 0;
  }
})();
const waitListeners = new Set<(until: number) => void>();

/** Calls `fn` with the time (ms since epoch) requests are paused until; returns an unsubscribe function. */
export function onSpotifyWait(fn: (until: number) => void): () => void {
  waitListeners.add(fn);
  if (blockedUntil > Date.now()) fn(blockedUntil);
  return () => void waitListeners.delete(fn);
}

/** When Spotify can be asked again, if it has asked the game to stop for a long while. */
export function spotifyBlockedUntil(): number | null {
  return blockedUntil - Date.now() > MAX_AUTO_WAIT_SECONDS * 1000 ? blockedUntil : null;
}

function block(until: number): void {
  if (until <= blockedUntil) return;
  blockedUntil = until;
  if (until - Date.now() > MAX_AUTO_WAIT_SECONDS * 1000) {
    try {
      localStorage.setItem(blockedKey(), String(until));
    } catch {
      /* ignore */
    }
  } else {
    for (const fn of waitListeners) fn(until);
  }
}

async function waitForGate(): Promise<void> {
  const long = spotifyBlockedUntil();
  if (long) throw new RateLimitError(long);
  while (blockedUntil > Date.now()) await wait(blockedUntil - Date.now());
}

async function spotifyFetch(path: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  await waitForGate();
  const token = await getAccessToken();
  if (!token) throw new SpotifyError(msg().errors.notLoggedIn, 401);
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (res.status === 429) {
    let reason = '';
    try {
      reason = (await res.clone().json())?.error?.reason ?? '';
    } catch {
      /* no body */
    }
    // Retry-After may be missing (or hidden from the browser): then back
    // off 5, 10, 20… seconds. A used-up quota is not worth retrying soon.
    const header = Number(res.headers.get('Retry-After'));
    const fallback = reason === 'QUOTA_EXCEEDED' ? 3600 : 5 * 2 ** attempt;
    const seconds = header > 0 ? header : fallback;
    block(Date.now() + seconds * 1000);
    if (reason === 'QUOTA_EXCEEDED' || seconds > MAX_AUTO_WAIT_SECONDS || attempt + 1 >= MAX_ATTEMPTS) {
      throw new RateLimitError(Math.max(blockedUntil, Date.now() + seconds * 1000));
    }
    return spotifyFetch(path, init, attempt + 1);
  }
  if (!res.ok) {
    let message = msg().errors.requestFailed(res.status);
    try {
      const body = await res.json();
      const reason: string = body?.error?.message ?? '';
      if (isNotRegistered(res.status, reason)) {
        // The login is of no use: drop it so the game offers to log in again.
        logout();
        throw new NotRegisteredError();
      }
      if (reason) message = `Spotify: ${reason}`;
    } catch (e) {
      if (e instanceof NotRegisteredError) throw e;
      /* empty body */
    }
    throw new SpotifyError(message, res.status);
  }
  return res;
}

/** GET a Web API path (starting with '/') and return the parsed JSON. */
export async function spotifyGet<T>(path: string): Promise<T> {
  return (await spotifyFetch(path)).json() as Promise<T>;
}

export interface SpotifyProfile {
  id: string;
  display_name: string;
  /** Missing since February 2026: Spotify no longer tells Development Mode apps. */
  product?: 'premium' | 'free' | 'open' | string;
}

/**
 * Whether the account can play whole songs in the browser: 'unknown' when
 * Spotify doesn't say. Then Spotify's player is tried, and it refuses an
 * account without Premium (PremiumNeededError in playback.ts).
 */
export function premiumStatus(profile: SpotifyProfile | null): 'yes' | 'no' | 'unknown' {
  if (!profile) return 'no';
  if (!profile.product) return 'unknown';
  return profile.product === 'premium' ? 'yes' : 'no';
}

export async function getProfile(): Promise<SpotifyProfile> {
  return (await spotifyFetch('/me')).json();
}

const trackCache = new Map<string, string | null>();

/** Finds the Spotify URI for a song, or null if nothing matches. */
export async function findTrackUri(song: Song): Promise<string | null> {
  if (song.spotifyId) return `spotify:track:${song.spotifyId}`;
  if (trackCache.has(song.id)) return trackCache.get(song.id)!;

  const firstArtist = song.artist.split(/\s*(?:&|,|feat\.|ft\.)\s*/i)[0];
  const queries = [`track:"${song.title}" artist:"${firstArtist}"`, `${song.title} ${firstArtist}`];
  let uri: string | null = null;
  for (const q of queries) {
    const params = new URLSearchParams({ q, type: 'track', limit: '5' });
    const body = await (await spotifyFetch(`/search?${params}`)).json();
    const items: { uri: string; name: string; duration_ms?: number }[] = body?.tracks?.items ?? [];
    // Prefer the plain recording over live/karaoke/remix versions.
    const clean = items.find((t) => !/\b(live|karaoke|remix|instrumental|cover|acoustic)\b/i.test(t.name));
    const pick = clean ?? items[0];
    uri = pick?.uri ?? null;
    if (uri && pick!.duration_ms) durationCache.set(uri, pick!.duration_ms);
    if (uri) break;
  }
  trackCache.set(song.id, uri);
  return uri;
}

const durationCache = new Map<string, number>();

/**
 * How long the track is, in ms: known from the search that found it, else
 * asked for (one request, only when a song shouldn't start at the beginning).
 */
export async function trackDurationMs(uri: string): Promise<number> {
  const known = durationCache.get(uri);
  if (known) return known;
  const id = uri.split(':').pop()!;
  const track = await spotifyGet<{ duration_ms?: number }>(`/tracks/${encodeURIComponent(id)}`);
  const ms = track?.duration_ms ?? 0;
  if (ms > 0) durationCache.set(uri, ms);
  return ms;
}

/** `?device_id=…`, or nothing for the device Spotify is playing on right now. */
const onDevice = (deviceId: string) => (deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '');

/** Starts `uri` on the device, `positionMs` into the song. */
export async function playOnDevice(deviceId: string, uri: string, positionMs = 0): Promise<void> {
  await spotifyFetch(`/me/player/play${onDevice(deviceId)}`, {
    method: 'PUT',
    body: JSON.stringify({ uris: [uri], ...(positionMs > 0 ? { position_ms: Math.round(positionMs) } : {}) }),
  });
}

/* ---------------- Controlling the in-browser player, and wherever Spotify moved it ---------------- */

export interface SpotifyDevice {
  id: string | null;
  name: string;
  type: string;
  is_active: boolean;
  /** True: Spotify accepts no commands from apps for this device (often a Sonos). */
  is_restricted: boolean;
}

export interface PlaybackState {
  device: SpotifyDevice | null;
  is_playing: boolean;
  /** How far into the song, in ms. */
  progress_ms?: number | null;
  item: { uri: string; duration_ms?: number; linked_from?: { uri: string } | null } | null;
}

/** What plays where right now, or null when Spotify plays nowhere (one request). */
export async function getPlaybackState(): Promise<PlaybackState | null> {
  const res = await spotifyFetch('/me/player');
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? (JSON.parse(text) as PlaybackState) : null;
}

/** Moves playback to the device and makes it the active one. `play: false` keeps it paused if it was. */
export async function transferPlayback(deviceId: string, play: boolean): Promise<void> {
  await spotifyFetch('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play }) });
}

export async function pauseDevice(deviceId: string): Promise<void> {
  await spotifyFetch(`/me/player/pause${onDevice(deviceId)}`, { method: 'PUT' });
}

/** Jumps `positionMs` into the song playing on the device. */
export async function seekDevice(deviceId: string, positionMs: number): Promise<void> {
  const query = new URLSearchParams({ position_ms: String(Math.max(0, Math.round(positionMs))) });
  if (deviceId) query.set('device_id', deviceId);
  await spotifyFetch(`/me/player/seek?${query}`, { method: 'PUT' });
}

export async function resumeDevice(deviceId: string): Promise<void> {
  await spotifyFetch(`/me/player/play${onDevice(deviceId)}`, { method: 'PUT' });
}
