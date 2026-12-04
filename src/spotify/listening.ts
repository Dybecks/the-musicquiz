/**
 * The host's own song lists. "By genre" picks from the game's own song
 * catalogue (no Spotify requests at all); "From my playlists" reads the
 * playlists the host picks (one request lists them all). The result is kept
 * in this browser only.
 */
import { shuffle, type Rng, type Song } from '../game/engine';
import { RateLimitError, spotifyGet, SpotifyError } from './api';
import { msg } from '../i18n';
import { SEARCH_GENRE_DEFS } from '../data/searchGenres';
import { catalogSong, catalogSongs } from '../data/catalog';
import {
  earliestYear,
  needsYearCheck,
  releaseYear,
  trackToSong,
  uniqueTracks,
  withContributor,
  type Contributor,
  type PersonalDeck,
  type SpotifyTrack,
} from './personalDeck';

const DECK_KEY = 'mq.personalDeck';
const CACHE_KEY = 'mq.spotifyCache';

/** How many genres can be picked at once. */
export const MAX_GENRES = 4;
/** Playlists listed per request (Spotify's maximum). */
const PLAYLIST_PAGE = 50;
/** Tracks per playlist request. */
const TRACK_PAGE = 50;
/** Songs fetched before the game starts; more are fetched while playing. */
export const FIRST_BATCH = 12;
/** Songs dealt per batch while playing. */
const BATCH = 20;
/**
 * Tracks read from the playlists and kept to draw from. Songs are drawn at
 * random from all of them, so a game mixes every part of the playlists
 * instead of playing one stretch of 50 songs in a row.
 */
const POOL_TARGET = 300;
/** At most this many playlist pages are read per batch. */
const READS_PER_BATCH = 6;
/** At most this many original-year searches per batch. */
const YEAR_CHECKS_PER_BATCH = 3;
/**
 * Requests are sent one after the other with a short pause, so a list never
 * comes as a burst; Spotify answers bursts with "too many requests".
 */
const PAUSE_MS = 250;
/** Remembered year lookups, so building again is quick. */
const CACHE_LIMIT = 8000;

/** Reading playlists needs these on top of the login's usual access. */
export const PLAYLIST_SCOPES = ['playlist-read-private', 'playlist-read-collaborative'];

/** The genres of "By genre"; the label is in the current language (searchGenres in src/i18n). */
export const SEARCH_GENRES: { id: string; readonly label: string }[] = SEARCH_GENRE_DEFS.map((g) => ({
  ...g,
  get label() {
    return msg().searchGenres[g.id] ?? g.id;
  },
}));

// ---- The saved list ----

export function loadPersonalDeck(): PersonalDeck | null {
  try {
    const deck = JSON.parse(localStorage.getItem(DECK_KEY) ?? 'null') as PersonalDeck | null;
    return deck?.version === 1 && Array.isArray(deck.contributors) && deck.contributors.length ? deck : null;
  } catch {
    return null;
  }
}

/** Saves the host's list, replacing the one built before. */
export function savePersonalDeck(contributor: Contributor): PersonalDeck {
  const deck = withContributor(null, contributor);
  try {
    localStorage.setItem(DECK_KEY, JSON.stringify(deck));
  } catch {
    /* storage full: the list still works for this game */
  }
  return deck;
}

// ---- Cache of original years, by track ----

function readYearCache(): Record<string, number | null> {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (c && typeof c.years === 'object') return c.years;
  } catch {
    /* ignore */
  }
  return {};
}

function writeYearCache(years: Record<string, number | null>): void {
  const entries = Object.entries(years);
  const kept = entries.length > CACHE_LIMIT ? Object.fromEntries(entries.slice(-CACHE_LIMIT)) : years;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ years: kept, genres: {} }));
  } catch {
    /* the cache is only a speed-up */
  }
}

// ---- Helpers ----

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function searchOriginalYear(track: SpotifyTrack & { id: string }): Promise<number | null> {
  const title = track.name.replace(/["]/g, '').replace(/\s+-\s+.*$/, '');
  const q = `track:"${title}" artist:"${track.artists[0].name.replace(/["]/g, '')}"`;
  try {
    const body = await spotifyGet<{ tracks?: { items: SpotifyTrack[] } }>(
      `/search?${new URLSearchParams({ q, type: 'track', limit: '10' })}`,
    );
    return earliestYear(track, body.tracks?.items ?? []);
  } catch (e) {
    if (e instanceof RateLimitError) throw e;
    // The album year is still a reasonable answer.
    return releaseYear(track.album.release_date);
  }
}

export interface BuildProgress {
  /** What is happening, for the person to read. */
  label: string;
  done: number;
  total: number;
}

// ---- Fetching a few songs at a time ----

/**
 * Where a playlist list's songs come from. The game fetches one batch to
 * start with and another whenever its deck runs low. Pages of the playlists
 * are read in random order into `pool` until it holds a few hundred tracks
 * (for most playlists: all of them), and each batch draws its songs at
 * random from the whole pool. Pages already read are remembered and not
 * read again. Plain JSON, so it is saved with the game; games saved before
 * there was a pool have none.
 */
export type RefillPlan = {
  kind: 'playlists';
  playlists: Pick<PlaylistSummary, 'id' | 'name' | 'tracks'>[];
  asked: Record<string, number[]>;
  /** Tracks read but not dealt yet. */
  pool?: PoolTrack[];
};

/** A track waiting in the pool: only what making a song card needs. */
export type PoolTrack = SpotifyTrack & { id: string };

export interface Batch {
  songs: Song[];
  /** The plan for the next batch; null when everything has been fetched. */
  plan: RefillPlan | null;
}

/** Offsets (multiples of `page`) below `end` that haven't been fetched yet. */
function freeOffsets(end: number, page: number, asked: readonly number[] = []): number[] {
  const out: number[] = [];
  for (let o = 0; o < end; o += page) if (!asked.includes(o)) out.push(o);
  return out;
}

const pageOptions = (plan: RefillPlan) =>
  plan.playlists.flatMap((p) => freeOffsets(Math.max(p.tracks, 1), TRACK_PAGE, plan.asked[p.id]).map((offset) => ({ p, offset })));

/** The parts of a track the pool keeps. */
const slim = (t: PoolTrack): PoolTrack => ({
  id: t.id,
  name: t.name,
  artists: t.artists.map(({ id, name }) => ({ id, name })),
  album: { name: t.album.name, album_type: t.album.album_type, release_date: t.album.release_date },
});

/**
 * Draws up to `want` songs from `pool` in a uniformly random order. A track
 * whose original year is unknown (a reissue) needs a search: `yearOf` gets
 * at most `yearChecks` of those, the rest stay in the pool for a later batch.
 * Tracks with no year at all are dropped.
 */
export async function dealFromPool(
  pool: readonly PoolTrack[],
  want: number,
  yearCache: Record<string, number | null>,
  yearOf: (t: PoolTrack) => Promise<number | null>,
  yearChecks = YEAR_CHECKS_PER_BATCH,
  rng: Rng = Math.random,
): Promise<{ songs: Song[]; rest: PoolTrack[] }> {
  const songs: Song[] = [];
  const rest: PoolTrack[] = [];
  let checks = 0;
  for (const t of shuffle(pool, rng)) {
    if (songs.length >= want) {
      rest.push(t);
      continue;
    }
    let year: number | null;
    if (t.id in yearCache) year = yearCache[t.id];
    else if (!needsYearCheck(t)) year = releaseYear(t.album.release_date);
    else if (checks < yearChecks) {
      checks++;
      year = await yearOf(t);
      yearCache[t.id] = year;
    } else {
      rest.push(t);
      continue;
    }
    if (year != null) songs.push(trackToSong(t, year));
  }
  return { songs, rest };
}

/**
 * Reads random unread pages of the chosen playlists (bigger playlists have
 * more pages, so they come up more often) until the pool is big enough, then
 * draws `want` songs at random from the whole pool.
 */
async function playlistBatch(plan: RefillPlan, want: number, rng: Rng = Math.random): Promise<Batch> {
  let next: RefillPlan = { ...plan, pool: plan.pool ?? [] };
  const known = new Set(next.pool!.map((t) => t.id));
  for (let reads = 0; next.pool!.length < POOL_TARGET && reads < READS_PER_BATCH; reads++) {
    const options = pageOptions(next);
    if (options.length === 0) break;
    const { p, offset } = options[Math.floor(rng() * options.length)];
    if (reads > 0) await pause(PAUSE_MS);
    let tracks: PoolTrack[];
    try {
      tracks = uniqueTracks(await playlistPage(p.id, offset));
    } catch (e) {
      if (e instanceof RateLimitError) {
        // Play what has been read so far; the rest can wait.
        if (next.pool!.length) break;
        throw e;
      }
      // Spotify refuses some playlists (for example its own editorial ones): skip it.
      next = { ...next, playlists: next.playlists.filter((x) => x.id !== p.id) };
      continue;
    }
    const fresh = tracks.filter((t) => !known.has(t.id)).map(slim);
    fresh.forEach((t) => known.add(t.id));
    next = { ...next, pool: [...next.pool!, ...fresh], asked: { ...next.asked, [p.id]: [...(next.asked[p.id] ?? []), offset] } };
  }
  const yearCache = readYearCache();
  const { songs, rest } = await dealFromPool(next.pool!, want, yearCache, searchOriginalYear, YEAR_CHECKS_PER_BATCH, rng);
  writeYearCache(yearCache);
  next = { ...next, pool: rest };
  const done = rest.length === 0 && pageOptions(next).length === 0;
  return { songs, plan: done ? null : next };
}

// ---- By genre ----

/**
 * A genre list: every song in the game's catalogue (src/data/catalog) tagged
 * with one of the genres, from those years. They all have a Spotify id, so
 * building the list and playing it costs no Spotify requests.
 */
export function genreSongs(genreIds: readonly string[], from: number, to: number): Song[] {
  return mergeById(catalogSongs(genreIds, Math.min(from, to), Math.max(from, to)));
}

// ---- From playlists ----

export function newPlaylistPlan(playlists: readonly PlaylistSummary[]): RefillPlan {
  return { kind: 'playlists', playlists: playlists.map(({ id, name, tracks }) => ({ id, name, tracks })), asked: {} };
}

// ---- Pasted song links ----

/** At most this many songs from one paste are looked up on Spotify (one request each). */
export const MAX_LOOKUPS = 50;

export interface LinkedSongs {
  songs: Song[];
  /** Links that gave no song: not in the catalogue and not looked up, or unknown to Spotify. */
  skipped: number;
}

/**
 * Songs for pasted track ids (see songLinks.ts). Songs in the game's
 * catalogue cost nothing. The rest are looked up one by one with
 * GET /tracks/{id}, which needs someone's login (`canAsk`); without one they
 * are skipped. A reissue may cost one more search for its original year.
 */
export async function songsFromLinks(
  ids: readonly string[],
  canAsk: boolean,
  onProgress: (p: BuildProgress) => void = () => {},
): Promise<LinkedSongs> {
  const songs: Song[] = [];
  const unknown: string[] = [];
  for (const id of ids) {
    const known = catalogSong(id);
    if (known) songs.push(known);
    else unknown.push(id);
  }
  if (!canAsk || unknown.length === 0) return { songs: mergeById(songs), skipped: unknown.length };

  const toAsk = unknown.slice(0, MAX_LOOKUPS);
  let skipped = unknown.length - toAsk.length;
  const yearCache = readYearCache();
  let yearChecks = 0;
  const label = msg().errors.readingSongs;
  for (let i = 0; i < toAsk.length; i++) {
    onProgress({ label, done: i, total: toAsk.length });
    let track: SpotifyTrack;
    try {
      track = await spotifyGet<SpotifyTrack>(`/tracks/${encodeURIComponent(toAsk[i])}`);
    } catch (e) {
      // Out of requests: the rest can't be looked up now.
      if (e instanceof RateLimitError) {
        skipped += toAsk.length - i;
        break;
      }
      skipped++;
      continue;
    }
    const [t] = uniqueTracks([track]);
    let year: number | null = null;
    if (t && t.id in yearCache) year = yearCache[t.id];
    else if (t && needsYearCheck(t) && yearChecks < YEAR_CHECKS_PER_BATCH) {
      yearChecks++;
      year = await searchOriginalYear(t).catch(() => releaseYear(t.album.release_date));
      yearCache[t.id] = year;
    } else if (t) year = releaseYear(t.album.release_date);
    if (t && year != null) songs.push(trackToSong(t, year));
    else skipped++;
    if (i < toAsk.length - 1) await pause(PAUSE_MS);
  }
  writeYearCache(yearCache);
  onProgress({ label, done: toAsk.length, total: toAsk.length });
  return { songs: mergeById(songs), skipped };
}

// ---- Both ----

/**
 * Fetches the next batch of songs for a list. A game saved by an earlier
 * version may still hold a genre plan: it gets no more songs.
 */
export function fetchBatch(plan: RefillPlan, want = BATCH): Promise<Batch> {
  return plan.kind === 'playlists' ? playlistBatch(plan, want) : Promise.resolve({ songs: [], plan: null });
}

/** Fetches the first few songs, one batch (request) after another, until there are enough to start. */
export async function startList(
  plan: RefillPlan,
  onProgress: (p: BuildProgress) => void = () => {},
  want = FIRST_BATCH,
): Promise<{ songs: Song[]; plan: RefillPlan | null; note: string | null }> {
  let songs: Song[] = [];
  let next: RefillPlan | null = plan;
  let tries = 0;
  const label = msg().errors.readingPlaylists;
  while (next && (tries === 0 || songs.length < want) && tries < 5) {
    onProgress({ label, done: Math.min(songs.length, want), total: want });
    try {
      const batch = await fetchBatch(next, want - songs.length);
      songs = mergeById([...songs, ...batch.songs]);
      next = batch.plan;
    } catch (e) {
      if (songs.length) break;
      throw e;
    }
    tries++;
    if (next && songs.length < want) await pause(PAUSE_MS);
  }
  onProgress({ label, done: want, total: want });
  return { songs, plan: next, note: null };
}

function mergeById(songs: Song[]): Song[] {
  const seen = new Set<string>();
  return songs.filter((s) => {
    const key = `${s.title.toLowerCase()}|${s.artist.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---- Listing playlists ----

export interface PlaylistSummary {
  id: string;
  name: string;
  owner: string;
  image: string | null;
  tracks: number;
}

interface RawPlaylist {
  id: string;
  name: string;
  owner?: { display_name?: string | null; id?: string };
  images?: { url: string; width?: number | null }[] | null;
  tracks?: { total?: number };
  items?: { total?: number };
}

/** Lists the host's playlists with ONE request (50 at a time; `offset` for the next 50). */
export async function fetchPlaylists(offset = 0): Promise<{ playlists: PlaylistSummary[]; total: number }> {
  const page = await spotifyGet<{ items: (RawPlaylist | null)[]; total: number }>(`/me/playlists?limit=${PLAYLIST_PAGE}&offset=${offset}`);
  const playlists = page.items
    .filter((p): p is RawPlaylist => !!p?.id)
    .map((p) => ({
      id: p.id,
      name: p.name || msg().errors.untitledPlaylist,
      owner: p.owner?.display_name || p.owner?.id || '',
      // The smallest cover that still looks sharp.
      image: [...(p.images ?? [])].sort((a, b) => (a.width ?? 999) - (b.width ?? 999)).find((i) => (i.width ?? 999) >= 60)?.url ?? p.images?.[0]?.url ?? null,
      tracks: p.tracks?.total ?? p.items?.total ?? 0,
    }));
  return { playlists, total: page.total };
}

const TRACK_FIELDS = 'items(track(id,name,is_local,type,artists(id,name),album(name,album_type,release_date)))';

async function playlistPage(id: string, offset: number): Promise<SpotifyTrack[]> {
  const query = `limit=${TRACK_PAGE}&offset=${offset}&fields=${encodeURIComponent(TRACK_FIELDS)}`;
  type Page = { items: { track?: (SpotifyTrack & { type?: string }) | null; item?: (SpotifyTrack & { type?: string }) | null }[] };
  let page: Page;
  try {
    page = await spotifyGet<Page>(`/playlists/${encodeURIComponent(id)}/tracks?${query}`);
  } catch (e) {
    // Newer apps read playlist contents from /items instead.
    if (!(e instanceof SpotifyError) || (e.status !== 403 && e.status !== 404 && e.status !== 410)) throw e;
    page = await spotifyGet<Page>(`/playlists/${encodeURIComponent(id)}/items?limit=${TRACK_PAGE}&offset=${offset}`);
  }
  return page.items
    .map((it) => it.track ?? it.item)
    .filter((t): t is SpotifyTrack & { type?: string } => !!t && (t.type ?? 'track') === 'track');
}

