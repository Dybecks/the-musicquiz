/**
 * Finds the year each song from a YouTube playlist first came out. YouTube
 * only knows when a video was uploaded, so the year comes from, in order:
 *
 *  1. the game's own catalogue (checked years, no requests);
 *  2. MusicBrainz, the open music database: the earliest release of a
 *     recording with the same title by the same artist (free, no key, about
 *     one request a second);
 *  3. Spotify, when the host happens to be logged in: the earliest release of
 *     the same song by the same artist.
 *
 * Songs no source dates are kept without a year, so the host can fill it in
 * on the review screen.
 */
import { CATALOG_ROWS } from '../data/catalog';
import type { Song } from '../game/engine';
import { spotifyGet } from '../spotify/api';
import { isLoggedIn } from '../spotify/auth';
import { cleanTitle, normalizeKey, releaseYear, songKey, withoutNewMix, type SpotifyTrack } from '../spotify/personalDeck';
import { parseVideoTitle } from './titles';
import type { PlaylistVideo } from './api';

export type YearSource = 'catalogue' | 'musicbrainz' | 'spotify';

/** One video from the playlist, as a song the host can check before playing. */
export interface YouTubeCandidate {
  videoId: string;
  title: string;
  artist: string;
  year: number | null;
  source: YearSource | null;
  spotifyId?: string;
  from?: string;
  /** Left out by the host (or a duplicate). */
  skip?: boolean;
}

// ---- Catalogue ----

let byKey: Map<string, (typeof CATALOG_ROWS)[number]> | null = null;

export function catalogueMatch(title: string, artist: string) {
  if (!byKey) {
    byKey = new Map();
    for (const row of CATALOG_ROWS) {
      const key = songKey(row.title, row.artist);
      if (!byKey.has(key)) byKey.set(key, row);
    }
  }
  return byKey.get(songKey(title, artist));
}

// ---- Matching artists ----

const artistParts = (artist: string) =>
  [artist, ...artist.split(/\s*(?:,|&|\band\b|\bx\b|feat\.|ft\.|featuring|\/)\s*/i)].map(normalizeKey).filter((a) => a.length > 1);

/** Whether one of `names` is the wanted artist: the whole name, or any of the names in it. */
export function sameArtist(names: readonly string[], artist: string): boolean {
  // Without spaces too: channels are often called "ImagineDragons".
  const wanted = artistParts(artist).map((w) => w.replace(/ /g, ''));
  return names.some((n) => {
    const name = normalizeKey(n).replace(/ /g, '');
    return !!name && wanted.some((w) => name === w || (w.length > 3 && (name.includes(w) || w.includes(name))));
  });
}

const sameTitle = (a: string, b: string) => normalizeKey(cleanTitle(a)) === normalizeKey(cleanTitle(b));

// ---- MusicBrainz ----

export interface MbRecording {
  title: string;
  score?: number;
  'first-release-date'?: string;
  'artist-credit'?: { name: string; artist?: { name: string } }[];
  releases?: { date?: string }[];
}

const lucene = (text: string) => `"${text.replace(/["\\]/g, ' ')}"`;

export function musicBrainzUrl(title: string, artist: string): string {
  const firstArtist = artist.split(/\s*(?:,|&|feat\.|ft\.)\s*/i)[0];
  const query = `recording:${lucene(withoutNewMix(title))} AND artist:${lucene(firstArtist)}`;
  return `https://musicbrainz.org/ws/2/recording?${new URLSearchParams({ query, fmt: 'json', limit: '25' })}`;
}

/**
 * The earliest year among recordings with the same title by the same artist,
 * and the artist's name as MusicBrainz writes it (channel names often aren't).
 */
export function earliestRecordingYear(recordings: readonly MbRecording[], title: string, artist: string): { year: number; artist: string } | null {
  let best: { year: number; artist: string } | null = null;
  for (const r of recordings) {
    if ((r.score ?? 100) < 80 || !sameTitle(r.title, title)) continue;
    // A live recording (sometimes dated wrongly) is never the song's first release.
    if (/\blive\b/i.test(r.title) && !/\blive\b/i.test(title)) continue;
    const credited = (r['artist-credit'] ?? []).map((a) => a.artist?.name ?? a.name);
    if (!sameArtist(credited, artist)) continue;
    const dates = [r['first-release-date'], ...(r.releases ?? []).map((rel) => rel.date)];
    for (const d of dates) {
      const y = releaseYear(d);
      if (y !== null && (best === null || y < best.year)) best = { year: y, artist: credited.slice(0, 2).join(', ') };
    }
  }
  return best;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** MusicBrainz allows about one request a second. */
const MB_GAP = 1100;
let lastMb = 0;

async function musicBrainzYear(title: string, artist: string): Promise<{ year: number; artist: string } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const gap = lastMb + MB_GAP * (attempt + 1) - Date.now();
    if (gap > 0) await wait(gap);
    lastMb = Date.now();
    const res = await fetch(musicBrainzUrl(title, artist), { headers: { Accept: 'application/json' } }).catch(() => null);
    if (!res) continue;
    if (res.status === 503 || res.status === 429) continue; // busy: wait longer and try again
    if (!res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { recordings?: MbRecording[] };
    return earliestRecordingYear(body.recordings ?? [], title, artist);
  }
  return null;
}

// ---- Spotify ----

/** The earliest year among Spotify tracks with the same title by the same artist. */
export function earliestTrackYear(tracks: readonly SpotifyTrack[], title: string, artist: string): { year: number; id: string; artist: string } | null {
  let best: { year: number; id: string; artist: string } | null = null;
  for (const t of tracks) {
    if (!t.id || !sameTitle(t.name, title) || !sameArtist(t.artists.map((a) => a.name), artist)) continue;
    if (/\b(live|karaoke|instrumental|cover)\b/i.test(t.name)) continue;
    const year = releaseYear(t.album?.release_date);
    if (year !== null && (best === null || year < best.year)) best = { year, id: t.id, artist: t.artists.slice(0, 2).map((a) => a.name).join(', ') };
  }
  return best;
}

async function spotifyYear(title: string, artist: string) {
  const firstArtist = artist.split(/\s*(?:,|&|feat\.|ft\.)\s*/i)[0];
  const params = new URLSearchParams({ q: `track:"${withoutNewMix(title)}" artist:"${firstArtist}"`, type: 'track', limit: '20' });
  const body = await spotifyGet<{ tracks?: { items?: SpotifyTrack[] } }>(`/search?${params}`);
  return earliestTrackYear(body.tracks?.items ?? [], title, artist);
}

// ---- Putting it together ----

/** The playlist's videos as songs, without years yet. Videos that aren't songs, and repeats, are left out. */
export function toCandidates(videos: readonly PlaylistVideo[]): YouTubeCandidate[] {
  const seen = new Set<string>();
  const out: YouTubeCandidate[] = [];
  for (const v of videos) {
    const parsed = parseVideoTitle(v.title, v.channel);
    if (!parsed) continue;
    const key = songKey(parsed.title, parsed.artist);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ videoId: v.videoId, ...parsed, year: null, source: null });
  }
  return out;
}

/**
 * Finds the year of every song, one at a time. `onProgress` gets the songs
 * as they are now after each one, so the screen can show how far it got.
 * Stops early (keeping what it has) when `cancelled` turns true.
 */
export async function findYears(
  songs: readonly YouTubeCandidate[],
  onProgress: (songs: YouTubeCandidate[], done: number) => void,
  cancelled: () => boolean = () => false,
): Promise<YouTubeCandidate[]> {
  const out = songs.map((s) => ({ ...s }));
  let spotifyOk = isLoggedIn();
  for (let i = 0; i < out.length; i++) {
    if (cancelled()) break;
    const s = out[i];
    if (s.year === null) {
      const row = catalogueMatch(s.title, s.artist);
      if (row) {
        Object.assign(s, { title: row.title, artist: row.artist, year: row.year, source: 'catalogue' as const });
        if (row.id) s.spotifyId = row.id;
        if (row.from) s.from = row.from;
      }
    }
    if (s.year === null) {
      const hit = await musicBrainzYear(s.title, s.artist).catch(() => null);
      if (hit) Object.assign(s, { year: hit.year, artist: hit.artist || s.artist, source: 'musicbrainz' as const });
    }
    if (s.year === null && spotifyOk) {
      try {
        const hit = await spotifyYear(s.title, s.artist);
        if (hit) Object.assign(s, { year: hit.year, artist: hit.artist || s.artist, spotifyId: hit.id, source: 'spotify' as const });
      } catch {
        spotifyOk = false; // logged out or out of requests: don't ask again for this list
      }
    }
    onProgress(out.map((x) => ({ ...x })), i + 1);
  }
  return out;
}

/** The songs to play: the ones the host kept that have a year. */
export function candidateSongs(candidates: readonly YouTubeCandidate[]): Song[] {
  return candidates
    .filter((c) => !c.skip && c.year !== null && c.title.trim() && c.artist.trim())
    .map((c) => ({
      id: `yt:${c.videoId}`,
      title: c.title.trim(),
      artist: c.artist.trim(),
      year: c.year!,
      youtubeId: c.videoId,
      ...(c.spotifyId ? { spotifyId: c.spotifyId } : {}),
      ...(c.from ? { from: c.from } : {}),
    }));
}
