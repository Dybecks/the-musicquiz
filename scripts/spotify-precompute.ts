/**
 * Fills in the Spotify track ids in the song catalogue
 * (src/data/catalog/songs.json), so the game can play every song without
 * asking Spotify anything at game time. Rows with "id": null are looked up:
 * first on Wikidata (free, checked with Spotify's oEmbed), then on ListenBrainz
 * (free, checked on Spotify's embed page), then with at most two Spotify
 * searches each. Songs Spotify doesn't have are taken out of the
 * catalogue and listed in src/data/catalog/REVIEW.md, never guessed.
 *
 * Run locally with the app's Client ID and Secret (Client Credentials flow,
 * no user login). Spotify's request quota is shared by every app on the
 * developer account, so the script is slow on purpose, stops after
 * MAX_REQUESTS, and stops early if Spotify asks for a long pause. Everything
 * it learns is saved as it goes, and the next run carries on where this one
 * stopped.
 *
 * It also gives every song its genres from MusicBrainz (no key needed) and,
 * when LASTFM_API_KEY is set, Last.fm: the tags people gave that recording,
 * mapped to the catalogue's genres (src/data/genreTags.ts). This costs no
 * Spotify requests. Tags only add genres to the hand-set ones; songs the sources know nothing about keep their hand-set
 * genres, as do film, TV, game and stage songs, and a song whose genres were changed by hand in songs.json is left
 * alone from then on.
 *
 * Put SPOTIFY_CLIENT_ID=… and SPOTIFY_CLIENT_SECRET=… in .env.local (never
 * committed), then `npm run spotify-data`. Environment variables work too.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BuiltInDeckId, CatalogRow } from '../src/data/catalog';
import { SEARCH_GENRE_DEFS as SEARCH_GENRES } from '../src/data/searchGenres';
import { autoGenres, genresFromTags, mergeGenres, wikidataTags, type Tags } from '../src/data/genreTags';
import {
  cleanTitle,
  needsYearCheck,
  normalizeKey,
  releaseYear,
  songKey,
  type SpotifyTrack,
} from '../src/spotify/personalDeck';
import { trackFromEmbed, type EmbedTrack } from '../src/spotify/embedPage';
import { spotifyArtist } from './artist-names';

const file = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Values from .env.local (KEY=value lines), unless already set.
try {
  for (const line of readFileSync(file('../.env.local'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {
  /* no .env.local */
}
const SONGS_FILE = file('../src/data/catalog/songs.json');
/** Songs to add: looked up here, and moved into songs.json only once they have a Spotify id. */
const CANDIDATES_FILE = file('./candidates.json');
const DECKS_FILE = file('../src/data/catalog/decks.json');
const REVIEW_FILE = file('../src/data/catalog/REVIEW.md');
const PROGRESS_FILE = file('./spotify-progress.json');
const GENRES_FILE = file('./genre-progress.json');

/** Requests per run. The next run carries on. */
const MAX_REQUESTS = Number(process.env.MAX_REQUESTS || 300);
/**
 * GENRE=schlager looks up only that genre's songs (ids and genre tags), so one
 * genre can be filled and checked at a time. REVIEW.md then lists all its songs.
 */
const GENRE = process.env.GENRE || null;
if (GENRE && !SEARCH_GENRES.some((g) => g.id === GENRE)) {
  console.error(`Unknown GENRE "${GENRE}". Use one of: ${SEARCH_GENRES.map((g) => g.id).join(', ')}`);
  process.exit(1);
}
/** Whether a song is part of this run (every song, unless GENRE is set). */
const inFocus = (row: { genres: string[] }) => !GENRE || row.genres.includes(GENRE);
/** Time between requests. */
const PAUSE_MS = Number(process.env.PAUSE_MS || 1500);
/** A pause Spotify asks for that is longer than this ends the run instead. */
const LONGEST_WAIT_S = 120;
/** Songs are tied to this market, so they play in Sweden. */
const MARKET = process.env.SPOTIFY_MARKET || 'SE';
/** Decades shown in the review's genre table. */
const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

// Versions of a song that aren't the song as people know it.
const NOT_ORIGINAL = /\b(karaoke|instrumental|tribute|cover|remix|re-?mix|acoustic|sped up|slowed|8-?bit|lullaby|piano version|made famous|in the style of)\b|\(live\b|\s-\s.*\blive\b|\blive (at|from|in)\b/i;

// ---- Until done: the run's own branch ----

const today = () => new Date().toISOString().slice(0, 10);

/**
 * UNTIL_DONE=1 (`npm run fill-songs`) keeps going until every song is looked
 * up: when Spotify stops a run (the request cap, or a quota pause of hours)
 * the script saves, commits and pushes what it has, looks up genres (free)
 * while it waits, and carries on by itself. Meant to run overnight on the Mac.
 */
const UNTIL_DONE = process.env.UNTIL_DONE === '1' || process.argv.includes('--until-done');
/** Wait after a batch of MAX_REQUESTS when Spotify didn't say how long (minutes). */
const BATCH_PAUSE_MIN = Number(process.env.BATCH_PAUSE_MIN || 60);
/** A quota pause longer than this ends even an --until-done run. */
const LONGEST_QUOTA_WAIT_S = 26 * 3600;
/** PUSH=0 commits but doesn't push. */
const PUSH = process.env.PUSH !== '0';
/** The files a run changes; only these are committed. */
const DATA_FILES = ['src/data/catalog', 'scripts/candidates.json', 'scripts/spotify-progress.json', 'scripts/genre-progress.json'];
const REPO = file('..');

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Puts the run on its own branch (songs/fill-<date>), never main. Returns the branch. */
function startBranch(): string {
  const current = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (current.startsWith('songs/')) return current;
  if (current === 'main') {
    try {
      git('pull', '--ff-only', 'origin', 'main');
    } catch (e) {
      console.log(`Couldn't update main first (${(e as Error).message.split('\n')[0]}); going on from here.`);
    }
  }
  const branch = `songs/fill-${today()}`;
  try {
    git('switch', '-c', branch);
  } catch {
    git('switch', branch);
  }
  console.log(`Working on the branch ${branch}.`);
  return branch;
}

/** Commits the data files (if they changed) and pushes what isn't pushed yet. */
function commitAndPush(branch: string, message: string): void {
  try {
    git('add', '--', ...DATA_FILES);
    if (git('diff', '--cached', '--name-only', '--', ...DATA_FILES)) {
      git('commit', '-m', message, '--', ...DATA_FILES);
      console.log(`Committed: ${message}`);
    }
    // Also commits an earlier push failed on, even when nothing changed since.
    if (!PUSH || git('rev-list', '--count', 'HEAD', '--not', '--remotes=origin') === '0') return;
    git('push', '-u', 'origin', branch);
    console.log(`Pushed to ${branch}. Open a pull request: https://github.com/Dybecks/the-musicquiz/compare/main...${branch}?expand=1`);
  } catch (e) {
    // A failed push (no network for a moment) is tried again next time.
    console.log(`Git: ${(e as Error).message.split('\n')[0]}`);
  }
}

if (UNTIL_DONE && MAX_REQUESTS <= 0) throw new Error('UNTIL_DONE needs MAX_REQUESTS above 0.');
/**
 * The run's own branch. Set up before the song files are read below: it pulls main or switches
 * branch, and songs read before that would be saved over the newer ones.
 */
const branch = UNTIL_DONE ? startBranch() : '';

// ---- Files ----

interface Progress {
  /** Songs already searched for on Spotify (title|artist → when). */
  tried: Record<string, string>;
  /** Songs searched again with the closest-year rule (title|artist → when). */
  rechecked?: Record<string, string>;
  /** Songs already looked up on Wikidata (title|artist → when). */
  wikidata?: Record<string, string>;
  /** Songs already looked up on ListenBrainz (title|artist → when). */
  listenbrainz?: Record<string, string>;
  /** Songs that matched nothing and were taken out of the catalogue, with why. */
  unmatched?: Record<string, string>;
  /** Deck songs whose Spotify page names another artist (title|artist → id), for a look by hand. */
  suspect?: Record<string, string>;
  /** Wikidata ids checked against their Spotify page (title|artist → when). */
  audited?: Record<string, string>;
  /** Songs whose Spotify year differs from the catalogue's year. */
  yearNotes?: Record<string, string>;
}

/** Only a missing file gives the fallback: a broken one (say, with merge conflicts) stops the run, or it would be saved over as empty. */
const readJson = <T,>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback);

/** A catalogue row, or a candidate (id null) that hasn't been found yet. */
type Row = Omit<CatalogRow, 'id'> & { id: string | null };
const catalogue = readJson<CatalogRow[]>(SONGS_FILE, []);
const known = new Set(catalogue.map((r) => songKey(r.title, r.artist)));
const rows: Row[] = [
  ...catalogue,
  // Candidates already in the catalogue are dropped.
  ...readJson<Row[]>(CANDIDATES_FILE, [])
    .map((r) => ({ ...r, artist: spotifyArtist(r.artist), id: null }))
    .filter((r) => !known.has(songKey(r.title, r.artist))),
];
const decks = readJson<Record<BuiltInDeckId, string[]>>(DECKS_FILE, {} as Record<BuiltInDeckId, string[]>);
const progress = readJson<Progress>(PROGRESS_FILE, { tried: {} });
progress.unmatched ??= {};
progress.yearNotes ??= {};
progress.wikidata ??= {};
progress.listenbrainz ??= {};
progress.rechecked ??= {};

/** What MusicBrainz and Last.fm said about a song, and the genres it had before. */
interface GenreEntry {
  /** The song's genres before any tags were used. */
  handSet: string[];
  /** The genres last written to songs.json; a different value there means someone changed them by hand. */
  applied?: string[];
  /** Changed by hand: left alone. */
  manual?: boolean;
  mb?: Tags;
  mbAt?: string;
  lastfm?: Tags;
  lastfmAt?: string;
  /** For songs with no hand-set genres (from the charts): the song's and the artist's genres on Wikidata. */
  wdSong?: string[];
  wdArtist?: string[];
  /** The artist is from Sweden, by Wikidata. */
  swedish?: boolean;
  wdAt?: string;
}
const genreData = readJson<Record<string, GenreEntry>>(GENRES_FILE, {});

const keyOf = (r: Pick<Row, 'title' | 'artist'>) => `${r.title}|${r.artist}`;

// RETRY=1 searches songs that weren't found again (only GENRE's, when it is set), for example after
// the title matching got looser. Their title, artist, year and genres are kept in the "not found" note.
// RETRY=names only retries the ones a later fix could help: an artist in scripts/artist-names.ts, or a ß.
if (process.env.RETRY === '1' || process.env.RETRY === 'names') {
  let again = 0;
  for (const [key, note] of Object.entries(progress.unmatched!)) {
    const m = note.match(/^(\d{4}), (.*?): /);
    const [title, credited] = key.split('|');
    if (!m || !credited) continue;
    if (process.env.RETRY === 'names' && spotifyArtist(credited) === credited && !title.includes('ß')) continue;
    const artist = spotifyArtist(credited);
    const genres = m[2] === 'no genre' ? [] : m[2].split(', ');
    if (GENRE && !genres.includes(GENRE)) continue;
    // Not when the song is already there under another spelling ("Se på mej" / "Se på mig").
    const artistKey = songKey('', artist);
    if (!rows.some((r) => songKey('', r.artist) === artistKey && looseTitle(r.title) === looseTitle(title))) rows.push({ title, artist, year: Number(m[1]), genres, id: null });
    delete progress.unmatched![key];
    delete progress.tried[key];
    again++;
  }
  console.log(`Searching ${again} songs that weren't found before again.`);
}
const sortKeys = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

/** Which ready-made deck a song is in, for messages. */
function deckOf(row: Row): string {
  const deck = row.id ? Object.entries(decks).find(([, ids]) => ids.includes(row.id!)) : undefined;
  return deck ? deck[0] : 'catalogue';
}

/** Gives a song a new id, also in the decks that list it. */
function setId(row: Row, id: string): void {
  for (const list of Object.values(decks)) {
    const i = row.id ? list.indexOf(row.id) : -1;
    if (i >= 0) list[i] = id;
  }
  row.id = id;
  delete progress.unmatched![keyOf(row)];
}

function save(): void {
  rows.sort((a, b) => a.year - b.year || a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
  // One song per line keeps the diffs readable.
  // Only songs with a Spotify id go in the catalogue; the rest wait in candidates.json.
  const lines = (list: Row[]) => '[\n' + list.map((r) => ' ' + JSON.stringify(r)).join(',\n') + '\n]\n';
  writeFileSync(SONGS_FILE, lines(rows.filter((r) => r.id)));
  writeFileSync(CANDIDATES_FILE, lines(rows.filter((r) => !r.id).map(({ id: _id, ...r }) => r as Row)));
  writeFileSync(
    DECKS_FILE,
    '{\n' +
      Object.entries(decks)
        .map(([d, ids]) => ` ${JSON.stringify(d)}: [\n${ids.map((id) => '  ' + JSON.stringify(id)).join(',\n')}\n ]`)
        .join(',\n') +
      '\n}\n',
  );
  writeFileSync(
    GENRES_FILE,
    '{\n' + Object.entries(sortKeys(genreData)).map(([k, e]) => ` ${JSON.stringify(k)}: ${JSON.stringify(e)}`).join(',\n') + '\n}\n',
  );
  writeFileSync(PROGRESS_FILE, JSON.stringify({ ...progress, tried: sortKeys(progress.tried) }, null, 1) + '\n');
  writeFileSync(REVIEW_FILE, review());
}

// ---- Spotify ----

/** Ends the Spotify part of a run. waitS: how long Spotify asked to be left alone, when it said. */
class StopRun extends Error {
  constructor(
    message: string,
    readonly waitS?: number,
  ) {
    super(message);
  }
}

let token = '';
let tokenExpires = 0;
let requests = 0;
let searchLimit = 50;

async function getToken(): Promise<string> {
  if (token && Date.now() < tokenExpires - 60_000) return token;
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) throw new Error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`Spotify refused the Client ID or Secret (${res.status}): ${await res.text()}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = body.access_token;
  tokenExpires = Date.now() + body.expires_in * 1000;
  return token;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class BadRequest extends Error {}

async function spotify<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (requests >= MAX_REQUESTS) throw new StopRun(`Reached ${MAX_REQUESTS} requests for this run.`);
    if (requests > 0) await sleep(PAUSE_MS);
    requests++;
    let res: Response;
    try {
      // A request that hangs is given up after 30 s and tried again, instead of stopping the run.
      res = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${await getToken()}` }, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      if (attempt < 3) {
        console.log(`Spotify didn't answer (${(e as Error).name}); trying again.`);
        await sleep(5000);
        continue;
      }
      throw new StopRun(`Spotify didn't answer ${attempt + 1} times in a row.`);
    }
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after')) || 30;
      const text = await res.text();
      if (wait > LONGEST_WAIT_S || attempt >= 3) throw new StopRun(`Spotify asked for a pause of ${wait} s (${text.slice(0, 200)}).`, wait);
      console.log(`Spotify asked for a pause of ${wait} s; waiting.`);
      await sleep(wait * 1000);
      continue;
    }
    if (res.status === 401) {
      token = '';
      if (attempt < 2) continue;
    }
    if (res.status === 400) throw new BadRequest(await res.text());
    if (res.status >= 500 && attempt < 3) {
      await sleep(5000);
      continue;
    }
    throw new Error(`Spotify answered ${res.status} for ${path}: ${(await res.text()).slice(0, 300)}`);
  }
}

async function search(q: string, offset = 0): Promise<{ items: SpotifyTrack[]; total: number }> {
  const run = async () => {
    const params = new URLSearchParams({ q, type: 'track', market: MARKET, limit: String(searchLimit), offset: String(offset) });
    const body = await spotify<{ tracks?: { items: (SpotifyTrack | null)[]; total?: number } }>(`/search?${params}`);
    return { items: (body.tracks?.items ?? []).filter((t): t is SpotifyTrack => !!t), total: body.tracks?.total ?? 0 };
  };
  try {
    return await run();
  } catch (e) {
    // Development Mode apps may get fewer results per search.
    if (e instanceof BadRequest && searchLimit > 10) {
      searchLimit = 10;
      console.log('Search results are capped at 10 for this app.');
      return run();
    }
    throw e;
  }
}

// ---- Matching ----

const quoteless = (s: string) => s.replace(/["]/g, '');
const artistParts = (artist: string) =>
  [artist, ...artist.split(/\s*(?:,|&|\band\b|feat\.|ft\.|featuring|\/)\s*/i)].map(normalizeKey).filter((a) => a.length > 1);

/** Whether a track is by the song's artist: the whole name, or any of the names in it. */
function sameArtist(track: SpotifyTrack, artist: string): boolean {
  const wanted = artistParts(artist);
  return track.artists.some((a) => {
    const name = normalizeKey(a.name);
    return wanted.some((w) => name === w || (w.length > 3 && (name.includes(w) || w.includes(name))));
  });
}

/**
 * A title with spelling differences taken out: spaces ("Imorgon" / "I morgon")
 * and old Swedish spellings ("Se på mej" / "Se på mig"). Punctuation is
 * already gone ("Mr. Hit" / "Mr Hit").
 */
export function looseTitle(title: string): string {
  return normalizeKey(cleanTitle(title).replace(/ß/g, 'ss'))
    .replace(/\b(m|d|s)ej\b/g, '$1ig')
    .replace(/ /g, '');
}

function sameTitle(track: SpotifyTrack, title: string): boolean {
  const t = normalizeKey(cleanTitle(track.name));
  const want = normalizeKey(cleanTitle(title));
  return t === want || normalizeKey(track.name) === normalizeKey(title) || looseTitle(track.name) === looseTitle(title);
}

/**
 * The best match among search results: same title and artist, not a karaoke
 * or live version, preferring the original album or single over reissues,
 * then the earliest release.
 */
export function bestMatch(song: Pick<Row, 'title' | 'artist' | 'year'>, items: SpotifyTrack[]): { track: SpotifyTrack & { id: string }; earliest: number | null } | null {
  const ok = uniqueTracksKeepAll(items).filter(
    (t) => sameTitle(t, song.title) && sameArtist(t, song.artist) && (NOT_ORIGINAL.test(song.title) || !NOT_ORIGINAL.test(`${t.name} ${t.album.name ?? ''}`)),
  );
  if (ok.length === 0) return null;
  const years = ok.map((t) => releaseYear(t.album.release_date)).filter((y): y is number => y !== null);
  const earliest = years.length ? Math.min(...years) : null;
  // The original album or single first; then the release closest to the
  // song's known year. A release dated before the song is broken metadata
  // (Spotify has "1932" compilations of 1970s musicals), so it counts as far.
  const rank = (t: SpotifyTrack) => (needsYearCheck(t) ? 1 : 0);
  const distance = (t: SpotifyTrack) => {
    const y = releaseYear(t.album.release_date);
    if (y === null) return 500;
    return y < song.year - 1 ? 200 + (song.year - y) : Math.abs(y - song.year);
  };
  const sorted = ok
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a.t) - rank(b.t) || distance(a.t) - distance(b.t) || a.i - b.i);
  return { track: sorted[0].t, earliest };
}

/** Like uniqueTracks, but keeps every release of a song (only drops local files and repeats of an id). */
function uniqueTracksKeepAll(items: SpotifyTrack[]): (SpotifyTrack & { id: string })[] {
  const seen = new Set<string>();
  return items.filter((t): t is SpotifyTrack & { id: string } => {
    if (!t.id || t.is_local || !t.artists?.length || seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });
}

/** Turns HTML entities such as &#x27; and &amp; back into characters. */
export function decodeEntities(html: string): string {
  const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return html.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return named[code.toLowerCase()] ?? all;
  });
}

/**
 * Whether normalized page text names the artist. Spaces are ignored for longer
 * names, so "Run–D.M.C." matches "Run-DMC"; short names must match whole words.
 */
export function pageNames(text: string, artist: string): boolean {
  const squashed = text.replace(/ /g, '');
  return artistParts(artist).some((a) => {
    const flat = a.replace(/ /g, '');
    return flat.length > 3 ? squashed.includes(flat) : ` ${text} `.includes(` ${a} `);
  });
}

/**
 * Whether the track's public Spotify page (not part of the API quota) names
 * the song's artist; null when the page can't tell.
 */
async function pageArtist(id: string, row: Row): Promise<boolean | null> {
  try {
    if (!process.env.NO_SLEEP) await sleep(300);
    const res = await fetch(`https://open.spotify.com/track/${id}`, { headers: { 'User-Agent': 'the-musicquiz-precompute/1.0 (https://github.com/Dybecks/the-musicquiz)' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return null;
    const html = await res.text();
    const meta = (p: string) => html.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]*)"`))?.[1] ?? '';
    const text = normalizeKey(decodeEntities(`${meta('og:description')} ${meta('og:title')} ${(html.match(/<title>([^<]*)<\/title>/) ?? [])[1] ?? ''}`));
    if (!text) return null;
    return pageNames(text, row.artist);
  } catch {
    return null;
  }
}

/** Takes an id away from a song (and from the decks): it goes back to the candidates to be searched. */
function dropId(row: Row, why: string): void {
  console.log(`✗ ${row.title} – ${row.artist}: ${row.id} dropped (${why})`);
  for (const [deck, list] of Object.entries(decks)) {
    const i = row.id ? list.indexOf(row.id) : -1;
    if (i >= 0) {
      list.splice(i, 1);
      console.log(`  also taken out of the ${deck} deck`);
    }
  }
  row.id = null;
}

/**
 * Ids taken from Wikidata were only checked by title, so some belong to
 * another artist's song of the same name. Each one is checked once against
 * its Spotify page (free); a wrong one, or one two songs share, is dropped and
 * the song is searched again.
 */
async function auditIds(): Promise<void> {
  progress.audited ??= {};
  progress.suspect ??= {};
  const byId = new Map<string, Row[]>();
  for (const r of rows) if (r.id) byId.set(r.id, [...(byId.get(r.id) ?? []), r]);
  for (const r of rows) {
    const key = keyOf(r);
    if (!r.id) continue;
    const shared = (byId.get(r.id) ?? []).length > 1;
    const fromWikidata = progress.wikidata![key] && !progress.tried[key];
    if (!shared && (!fromWikidata || progress.audited[key])) continue;
    const ok = await pageArtist(r.id, r);
    progress.audited[key] = today();
    if (ok !== false) continue;
    // A deck song is only flagged (in REVIEW.md), never dropped by this check alone.
    if (!shared && Object.values(decks).some((ids) => ids.includes(r.id!))) progress.suspect![key] = r.id;
    else dropId(r, "its Spotify page names another artist");
  }
  // Still shared (the page couldn't tell): keep the first, search the others.
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.id) continue;
    if (seen.has(r.id)) dropId(r, 'another song has this id');
    else seen.add(r.id);
  }
  save();
}

/**
 * Free of Spotify API requests: Wikidata lists Spotify track ids for many
 * songs (property P2207). Each one is checked against Spotify's public oEmbed
 * endpoint (not part of the API quota): the id must exist and have the
 * song's title. Only songs left over after this are searched on Spotify.
 */
async function fromWikidata(): Promise<void> {
  const todo = rows.filter((r) => inFocus(r) && !r.id && !progress.tried[keyOf(r)] && !progress.wikidata![keyOf(r)]);
  if (todo.length === 0) return;
  const agent = { 'User-Agent': 'the-musicquiz-precompute/1.0 (https://github.com/Dybecks/the-musicquiz)' };
  const literal = (t: string) => JSON.stringify(t) + '@en';
  for (let i = 0; i < todo.length; i += 40) {
    const chunk = todo.slice(i, i + 40);
    const titles = [...new Set(chunk.map((s) => s.title))];
    const query = `SELECT ?label ?sp ?performerLabel WHERE {
      VALUES ?label { ${titles.map(literal).join(' ')} }
      ?item rdfs:label ?label; wdt:P2207 ?sp.
      OPTIONAL { ?item wdt:P175 ?performer. ?performer rdfs:label ?performerLabel. FILTER(LANG(?performerLabel) = "en") }
    }`;
    let bindings: { label: { value: string }; sp: { value: string }; performerLabel?: { value: string } }[] = [];
    try {
      const res = await fetch(`https://query.wikidata.org/sparql?${new URLSearchParams({ query, format: 'json' })}`, {
        headers: { ...agent, Accept: 'application/sparql-results+json' },
      });
      if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
      bindings = ((await res.json()) as { results: { bindings: typeof bindings } }).results.bindings;
    } catch (e) {
      console.log(`Wikidata not available (${(e as Error).message}); searching Spotify instead.`);
      return;
    }
    for (const song of chunk) {
      const key = keyOf(song);
      const candidates = [
        ...new Set(
          bindings
            .filter((r) => r.label.value === song.title)
            // The performer must be known and match: a title alone matched other songs (Creep by TLC got Radiohead's).
            .filter((r) => r.performerLabel && sameArtist({ artists: [{ id: '', name: r.performerLabel.value }] } as SpotifyTrack, song.artist))
            .map((r) => r.sp.value)
            .filter((id) => /^[0-9A-Za-z]{22}$/.test(id) && !rows.some((o) => o !== song && o.id === id)),
        ),
      ];
      for (const id of candidates) {
        if (!process.env.NO_SLEEP) await sleep(300);
        try {
          const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${id}`)}`, { headers: agent });
          if (!res.ok) continue;
          const { title } = (await res.json()) as { title?: string };
          if (title && normalizeKey(cleanTitle(title)) === normalizeKey(cleanTitle(song.title)) && (await pageArtist(id, song)) !== false) {
            setId(song, id);
            console.log(`✓ ${song.title} – ${song.artist}: ${id} (Wikidata)`);
            break;
          }
        } catch {
          /* try the next id, or search later */
        }
      }
      progress.wikidata![key] = today();
    }
    save();
  }
}

/** A song's first credited artist ("Stan Getz & Charlie Byrd" → "Stan Getz"). */
const firstArtistOf = (artist: string) => artist.split(/\s*(?:,|&|\band\b|\boch\b|feat\.|ft\.)\s*/i)[0];

/** The track on Spotify's public embed page (not part of the API quota), or null when the page can't tell. */
async function embedTrack(id: string): Promise<EmbedTrack | null> {
  try {
    if (!process.env.NO_SLEEP) await sleep(300);
    const res = await fetch(`https://open.spotify.com/embed/track/${id}`, { headers: AGENT, signal: AbortSignal.timeout(30_000) });
    return res.ok ? trackFromEmbed(await res.text()) : null;
  } catch {
    return null;
  }
}

/** At most this many of ListenBrainz's ids are checked per song (each is one free page load). */
const LISTENBRAINZ_IDS = 15;
/** Embed pages loaded at the same time. */
const EMBED_AT_ONCE = 5;

/**
 * Free of Spotify API requests: ListenBrainz (the MusicBrainz people) keeps a
 * copy of Spotify's catalogue and answers "which Spotify tracks are this title
 * by this artist?" for many songs at once. Each id it gives is read on
 * Spotify's public embed page, which has the title, the artists and the
 * release date, and the same rules as a search pick the best one: right title
 * and artist, not a live or karaoke version, the release closest to the song's
 * year. Songs it can't place are searched on Spotify afterwards.
 */
async function fromListenBrainz(): Promise<void> {
  const todo = rows.filter((r) => inFocus(r) && !r.id && !progress.tried[keyOf(r)] && !progress.listenbrainz![keyOf(r)]);
  if (todo.length === 0) return;
  console.log(`Looking up ${todo.length} songs on ListenBrainz (free).`);
  let embedFailures = 0;
  for (let i = 0; i < todo.length; i += 25) {
    const chunk = todo.slice(i, i + 25);
    // Asked by the whole artist credit and, when there are several, by the first name alone.
    const asks = chunk.flatMap((song) =>
      [...new Set([song.artist, firstArtistOf(song.artist)])].map((artist) => ({ song, body: { artist_name: artist, track_name: song.title, release_name: '' } })),
    );
    let answers: { spotify_track_ids?: string[] }[];
    try {
      const body = await postJson<{ spotify_track_ids?: string[] }[]>('https://labs.api.listenbrainz.org/spotify-id-from-metadata/json', asks.map((a) => a.body));
      if (!Array.isArray(body) || body.length !== asks.length) throw new Error('an answer of the wrong shape');
      answers = body;
    } catch (e) {
      console.log(`ListenBrainz not available (${(e as Error).message}); searching Spotify instead.`);
      return;
    }
    for (const song of chunk) {
      const ids = [...new Set(asks.flatMap((a, j) => (a.song === song ? (answers[j].spotify_track_ids ?? []) : [])))]
        .filter((id) => /^[0-9A-Za-z]{22}$/.test(id) && !rows.some((o) => o !== song && o.id === id))
        .slice(0, LISTENBRAINZ_IDS);
      // A few pages at a time: one by one, a thousand songs took hours.
      const pages: (EmbedTrack | null)[] = [];
      for (let k = 0; k < ids.length; k += EMBED_AT_ONCE) pages.push(...(await Promise.all(ids.slice(k, k + EMBED_AT_ONCE).map(embedTrack))));
      for (const t of pages) embedFailures = t ? 0 : embedFailures + 1;
      if (embedFailures >= 10) {
        console.log("Spotify's embed pages can't be read right now; searching Spotify instead.");
        save();
        return;
      }
      const tracks = pages.filter((t): t is EmbedTrack => !!t?.playable);
      const found = bestMatch(song, tracks);
      if (found) {
        setId(song, found.track.id);
        // The embed page already named the artist, so the Wikidata check in auditIds isn't needed.
        progress.audited ??= {};
        progress.audited[keyOf(song)] = today();
        const year = releaseYear(found.track.album.release_date);
        if (year !== null && Math.abs(year - song.year) > 1) {
          progress.yearNotes![keyOf(song)] = `the catalogue says ${song.year}; the recording used is from ${year} (found via ListenBrainz).`;
        }
        console.log(`✓ ${song.title} – ${song.artist}: ${found.track.id} (ListenBrainz)`);
      }
      progress.listenbrainz![keyOf(song)] = today();
    }
    save();
  }
}

/**
 * Deck songs whose Spotify page names another artist are searched once on
 * Spotify; a match by the right artist replaces the id, in the decks too.
 */
async function fixSuspects(): Promise<void> {
  for (const [key, id] of Object.entries(progress.suspect ?? {})) {
    const song = rows.find((r) => keyOf(r) === key);
    if (!song || song.id !== id) {
      delete progress.suspect![key];
      continue;
    }
    const firstArtist = song.artist.split(/\s*(?:,|&|\band\b|\boch\b|feat\.|ft\.)\s*/i)[0];
    const found = bestMatch(song, (await search(`track:"${quoteless(song.title)}" artist:"${quoteless(firstArtist)}"`)).items);
    progress.tried[key] = today();
    if (found && found.track.id !== id && !rows.some((o) => o !== song && o.id === found.track.id)) {
      console.log(`↻ ${song.title} – ${song.artist}: ${id} → ${found.track.id} (the old id was another artist's)`);
      setId(song, found.track.id);
      delete progress.suspect![key];
    } else if (found?.track.id === id) {
      delete progress.suspect![key]; // Spotify's own search agrees: the page check was wrong
    }
    save();
  }
}

async function fillIds(): Promise<void> {
  for (const song of [...rows]) {
    const key = keyOf(song);
    if (song.id || progress.tried[key] || !inFocus(song)) continue;
    const firstArtist = song.artist.split(/\s*(?:,|&|\band\b|\boch\b|feat\.|ft\.)\s*/i)[0];
    // At most two searches: the exact one, then a looser one.
    const queries = [`track:"${quoteless(song.title)}" artist:"${quoteless(firstArtist)}"`, `${quoteless(song.title)} ${quoteless(firstArtist)}`];
    let found: ReturnType<typeof bestMatch> = null;
    for (const q of queries) {
      found = bestMatch(song, (await search(q)).items);
      if (found) break;
    }
    progress.tried[key] = today();
    if (found) {
      setId(song, found.track.id);
      if (found.earliest !== null && Math.abs(found.earliest - song.year) > 1) {
        progress.yearNotes![key] = `the catalogue says ${song.year}, Spotify's earliest release is ${found.earliest} (${found.track.album.name}).`;
      }
      console.log(`✓ ${song.title} – ${song.artist}: ${found.track.id}`);
    } else {
      // Not on Spotify: out of the catalogue, listed in the review.
      progress.unmatched![key] = `${song.year}, ${song.genres.join(', ') || 'no genre'}: no recording with this title by this artist.`;
      rows.splice(rows.indexOf(song), 1);
      console.log(`✗ ${song.title} – ${song.artist}: no match, taken out`);
    }
    save();
  }
}

/**
 * The first run picked the earliest release, which for some songs was a
 * compilation with a broken date. Songs whose Spotify year looked odd are
 * searched once more and get the release closest to their known year.
 */
async function recheckOddYears(): Promise<void> {
  const byKey = new Map(rows.map((r) => [keyOf(r), r]));
  for (const key of Object.keys(progress.yearNotes ?? {})) {
    const song = byKey.get(key);
    if (!song?.id || progress.rechecked![key]) continue;
    const firstArtist = song.artist.split(/\s*(?:,|&|\band\b|\boch\b|feat\.|ft\.)\s*/i)[0];
    const found = bestMatch(song, (await search(`track:"${quoteless(song.title)}" artist:"${quoteless(firstArtist)}"`)).items);
    progress.rechecked![key] = today();
    if (found) {
      const year = releaseYear(found.track.album.release_date);
      if (found.track.id !== song.id) console.log(`↻ ${song.title} – ${song.artist}: ${song.id} → ${found.track.id} (${found.track.album.name}, ${year})`);
      setId(song, found.track.id);
      if (year !== null && Math.abs(year - song.year) > 1) {
        progress.yearNotes![key] = `the catalogue says ${song.year}; the recording used is from ${year} (${found.track.album.name}).`;
      } else delete progress.yearNotes![key];
    }
    save();
  }
}

// ---- Genres (MusicBrainz, Last.fm) ----

const ORDER = SEARCH_GENRES.map((g) => g.id);
const AGENT = { 'User-Agent': 'the-musicquiz-precompute/1.0 ( https://github.com/Dybecks/the-musicquiz )' };
const lucene = (t: string) => `"${t.replace(/[\\"]/g, '\\$&')}"`;
const sameList = (a: readonly string[] = [], b: readonly string[] = []) => a.length === b.length && a.every((x, i) => x === b[i]);

/** A JSON GET that waits and retries when the service is busy. */
async function getJson<T>(url: string, pause: number): Promise<T | null> {
  let wait = pause;
  for (let attempt = 0; attempt < 10; attempt++) {
    if (!process.env.NO_SLEEP) await sleep(wait);
    let res: Response;
    try {
      res = await fetch(url, { headers: { ...AGENT, Accept: 'application/json' } });
    } catch {
      wait = Math.min(30_000, wait * 2);
      continue;
    }
    if (res.ok) return (await res.json()) as T;
    if (res.status === 404) return null;
    if (res.status !== 503 && res.status !== 429 && res.status < 500) throw new Error(`${new URL(url).host} answered ${res.status}`);
    // Busy (MusicBrainz allows about one request a second): wait longer each time, up to 30 s.
    const asked = Number(res.headers.get('retry-after')) * 1000;
    wait = Math.min(30_000, Math.max(asked || 0, wait * 2));
  }
  throw new Error(`${new URL(url).host} is busy`);
}

/** A JSON POST that waits and retries when the service is busy. */
async function postJson<T>(url: string, body: unknown): Promise<T> {
  let wait = 1000;
  for (let attempt = 0; ; attempt++) {
    if (!process.env.NO_SLEEP) await sleep(wait);
    let res: Response | null = null;
    try {
      res = await fetch(url, { method: 'POST', headers: { ...AGENT, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    } catch {
      /* tried again below */
    }
    if (res?.ok) return (await res.json()) as T;
    if (attempt >= 4 || (res && res.status !== 429 && res.status < 500)) throw new Error(res ? `${new URL(url).host} answered ${res.status}` : `${new URL(url).host} didn't answer`);
    wait = Math.min(60_000, Math.max(Number(res?.headers.get('retry-after')) * 1000 || 0, wait * 3));
  }
}

interface MbRecording {
  title: string;
  score?: number;
  'artist-credit'?: { name: string; artist?: { name: string } }[];
  tags?: { name: string; count: number }[];
  releases?: { 'release-group'?: { id: string; 'primary-type'?: string; 'secondary-types'?: string[] } }[];
}

/** Tags on MusicBrainz for every recording of the song; the release group's genres when the recordings have none. */
async function musicBrainzTags(row: Row): Promise<Tags> {
  const firstArtist = row.artist.split(/\s*(?:,|&|\band\b|\boch\b|feat\.|ft\.)\s*/i)[0];
  const query = `recording:${lucene(row.title)} AND artist:${lucene(firstArtist)}`;
  const body = await getJson<{ recordings?: MbRecording[] }>(
    `https://musicbrainz.org/ws/2/recording?${new URLSearchParams({ query, fmt: 'json', limit: '25' })}`,
    1500,
  );
  const want = normalizeKey(cleanTitle(row.title));
  const recordings = (body?.recordings ?? []).filter(
    (r) =>
      (r.score ?? 0) >= 80 &&
      normalizeKey(cleanTitle(r.title)) === want &&
      sameArtist({ artists: (r['artist-credit'] ?? []).map((a) => ({ id: '', name: a.artist?.name ?? a.name })) } as SpotifyTrack, row.artist),
  );
  const tags = new Map<string, number>();
  for (const r of recordings) for (const t of r.tags ?? []) tags.set(t.name, (tags.get(t.name) ?? 0) + Math.max(1, t.count));
  if (tags.size > 0 || recordings.length === 0) return [...tags];
  // No tags on the recordings: the single's or album's genres.
  const groups = new Map<string, number>();
  for (const r of recordings)
    for (const rel of r.releases ?? []) {
      const g = rel['release-group'];
      if (g && (g['primary-type'] === 'Single' || g['primary-type'] === 'Album') && !g['secondary-types']?.length) groups.set(g.id, (groups.get(g.id) ?? 0) + 1);
    }
  const group = [...groups].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!group) return [];
  const rg = await getJson<{ genres?: { name: string; count: number }[] }>(`https://musicbrainz.org/ws/2/release-group/${group}?inc=genres&fmt=json`, 1500);
  return (rg?.genres ?? []).map((g) => [g.name, Math.max(1, g.count)]);
}

/** Last.fm's top tags for the song (weights 0–100). */
async function lastFmTags(row: Row, key: string): Promise<Tags> {
  const params = new URLSearchParams({ method: 'track.gettoptags', artist: row.artist.split(/\s*(?:,|&|\band\b|\boch\b|feat\.|ft\.)\s*/i)[0], track: row.title, autocorrect: '1', api_key: key, format: 'json' });
  const body = await getJson<{ toptags?: { tag?: { name: string; count: number }[] } }>(`https://ws.audioscrobbler.com/2.0/?${params}`, 250);
  return (body?.toptags?.tag ?? []).slice(0, 15).map((t) => [t.name, Number(t.count) || 0]);
}

/** Rows of a Wikidata query, or null when Wikidata can't answer now. */
async function wikidataRows(query: string): Promise<Record<string, { value: string }>[] | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const body = await getJson<{ results: { bindings: Record<string, { value: string }>[] } }>(`https://query.wikidata.org/sparql?${new URLSearchParams({ query, format: 'json' })}`, 1000);
      return body?.results.bindings ?? [];
    } catch (e) {
      // A long answer is sometimes cut off on the way: ask again.
      if (attempt < 3) continue;
      console.log(`Wikidata not available for genres (${(e as Error).message}); trying next run.`);
      return null;
    }
  }
}

/**
 * For songs with no hand-set genres (the ones from the charts): their genres on Wikidata, their
 * artist's genres, and whether the artist is from Sweden. The song is found by its title and a
 * performer with the same name; the artist by name, and only when one music act has that name.
 */
async function wikidataGenres(): Promise<void> {
  const todo = rows.filter((r) => {
    const e = genreData[keyOf(r)];
    return r.id && inFocus(r) && !r.from && e && !e.manual && e.handSet.length === 0 && !e.wdAt;
  });
  if (todo.length) console.log(`Looking up genres on Wikidata for ${todo.length} chart songs.`);
  const literals = (list: string[]) => [...new Set(list)].map((t) => `${JSON.stringify(t)}@en ${JSON.stringify(t)}@sv`).join(' ');
  const swedishOf = '(EXISTS { ?perf wdt:P27|wdt:P495 wd:Q34 } AS ?swedish)';
  for (let i = 0; i < todo.length; i += 10) {
    const chunk = todo.slice(i, i + 10);
    const songRows = await wikidataRows(`SELECT ?label ?perfLabel ?genreLabel ?swedish WHERE {
      VALUES ?label { ${literals(chunk.map((s) => s.title))} }
      ?song rdfs:label ?label; wdt:P175 ?perf.
      ?perf rdfs:label ?perfLabel. FILTER(LANG(?perfLabel) = "en")
      OPTIONAL { ?song wdt:P136 ?genre. ?genre rdfs:label ?genreLabel. FILTER(LANG(?genreLabel) = "en") }
      BIND${swedishOf}
    }`);
    const names = chunk.flatMap((s) => [s.artist, firstArtistOf(s.artist)]);
    const artistRows = await wikidataRows(`SELECT ?perf ?name ?genreLabel ?swedish WHERE {
      VALUES ?name { ${literals(names)} }
      ?perf rdfs:label ?name; wdt:P136 ?genre.
      { ?perf wdt:P31 wd:Q5. } UNION { ?perf wdt:P31/wdt:P279* wd:Q215380. }
      ?genre rdfs:label ?genreLabel. FILTER(LANG(?genreLabel) = "en")
      BIND${swedishOf}
    }`);
    if (!songRows || !artistRows) return;
    for (const song of chunk) {
      const entry = genreData[keyOf(song)];
      const byPerformer = songRows.filter((r) => r.label.value === song.title && sameArtist({ artists: [{ id: '', name: r.perfLabel.value }] } as SpotifyTrack, song.artist));
      // The artist: the whole credit, else the first name; skipped when two acts share the name.
      const act = [song.artist, firstArtistOf(song.artist)]
        .map((name) => artistRows.filter((r) => r.name.value === name))
        .find((list) => list.length && new Set(list.map((r) => r.perf.value)).size === 1) ?? [];
      entry.wdSong = [...new Set(byPerformer.map((r) => r.genreLabel?.value).filter((g): g is string => !!g))];
      entry.wdArtist = [...new Set(act.map((r) => r.genreLabel.value))];
      entry.swedish = [...byPerformer, ...act].some((r) => r.swedish?.value === 'true');
      entry.wdAt = today();
    }
    // Saved as it goes: thousands of songs take a while.
    if ((i / 10) % 20 === 19) {
      console.log(`  Wikidata genres: ${Math.min(i + 10, todo.length)} of ${todo.length}`);
      save();
    }
  }
}

/** Sets each song's genres from the tags; looks up songs not asked yet. */
async function fillGenres(): Promise<void> {
  const lastFmKey = process.env.LASTFM_API_KEY;
  let asked = 0;
  let failures = 0;
  for (const row of rows) {
    if (!row.id || !inFocus(row)) continue;
    const entry = (genreData[keyOf(row)] ??= { handSet: [...row.genres] });
    if (entry.applied && !sameList(entry.applied, row.genres)) entry.manual = true;
  }
  // Wikidata first, in batches: it is only a fallback, but asking song by song would be slow.
  await wikidataGenres();
  for (const row of rows) {
    if (!row.id || !inFocus(row)) continue; // a candidate not found yet, or another genre
    const key = keyOf(row);
    const entry = (genreData[key] ??= { handSet: [...row.genres] });
    if (entry.applied && !sameList(entry.applied, row.genres)) entry.manual = true;
    if (entry.manual) continue;
    try {
      // MUSICBRAINZ=0 skips MusicBrainz (it may turn a busy network away); a later run asks it.
      if (!entry.mbAt && process.env.MUSICBRAINZ !== '0') {
        entry.mb = await musicBrainzTags(row);
        entry.mbAt = today();
        asked++;
      }
      if (lastFmKey && !entry.lastfmAt) {
        entry.lastfm = await lastFmTags(row, lastFmKey);
        entry.lastfmAt = today();
        asked++;
      }
      failures = 0;
    } catch (e) {
      // One song failing doesn't stop the run; many in a row do.
      console.log(`Genre lookup for ${row.title} – ${row.artist} failed (${(e as Error).message}); trying it next run.`);
      if (++failures >= 5) {
        console.log('Genre lookup stopped after 5 failures in a row; the next run carries on.');
        save();
        return;
      }
      continue;
    }
    // Film, TV, game and stage songs keep their hand-set genres: score tags ("soundtrack", "ambient") say little.
    // Songs from the charts have no hand-set genres: tags first, then Wikidata (song, then artist), never schlager.
    const genres = row.from
      ? [...entry.handSet]
      : entry.handSet.length
        ? mergeGenres(entry.handSet, genresFromTags(entry.mb ?? [], entry.lastfm ?? []), ORDER)
        : autoGenres({ tags: [entry.mb ?? [], entry.lastfm ?? []], song: wikidataTags(entry.wdSong ?? []), artist: wikidataTags(entry.wdArtist ?? []), swedish: entry.swedish }, ORDER);
    if (!sameList(genres, row.genres)) console.log(`♪ ${row.title} – ${row.artist}: ${row.genres.join(', ') || '–'} → ${genres.join(', ') || '–'}`);
    row.genres = genres;
    entry.applied = genres;
    if (asked && asked % 20 === 0) save();
  }
  save();
}

// ---- Report ----

/** Every song of one genre, oldest first, so the whole list can be checked by ear and eye. */
function genreList(genre: string, byKey: Map<string, Row>): string[] {
  const songs = rows.filter((r) => r.genres.includes(genre)).sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
  const gone = Object.entries(progress.unmatched ?? {}).filter(([k]) => !byKey.has(k) || !byKey.get(k)?.id);
  const line = (r: Row) =>
    `- ${r.year} · ${r.title} – ${r.artist}${r.id ? ` · [Spotify](https://open.spotify.com/track/${r.id})` : ' · not found yet'}` +
    (r.genres.length > 1 ? ` · also ${r.genres.filter((g) => g !== genre).join(', ')}` : '');
  return [
    `## All ${genre} songs (${songs.filter((r) => r.id).length} with an id, ${songs.filter((r) => !r.id).length} waiting)`,
    '',
    'Written because this run had GENRE set. Check that each one belongs here and is the right recording.',
    '',
    ...songs.map(line),
    '',
    ...(gone.length ? ['Not found on Spotify at all (any genre): ' + gone.length + ', listed above.', ''] : []),
  ];
}

function review(): string {
  const byKey = new Map(rows.map((r) => [keyOf(r), r]));
  const unmatched = Object.entries(progress.unmatched ?? {}).filter(([k]) => !byKey.get(k)?.id);
  const years = Object.entries(progress.yearNotes ?? {}).filter(([k]) => byKey.get(k)?.id);
  const missing = rows.filter((r) => !r.id);
  const item = ([k, why]: [string, string]) => {
    const row = byKey.get(k);
    return `- ${k.replace('|', ' – ')}${row ? ` (${deckOf(row)})` : ''}: ${why}`;
  };
  const playable = rows.filter((r) => r.id);
  const lines = [
    '# Song catalogue: needs a look',
    '',
    'Written by `scripts/spotify-precompute.ts` from `songs.json` and `decks.json`.',
    '',
    `Songs with a Spotify id: **${playable.length} of ${rows.length}**. ` +
      Object.entries(decks).map(([d, ids]) => `${d} ${ids.length}`).join(', ') + '.',
    '',
    '## Not looked up yet',
    '',
    'These stay out of the game until `npm run spotify-data` finds them.',
    '',
    ...(missing.length ? missing.map((r) => `- ${r.title} – ${r.artist}`) : ['None.']),
    '',
    '## Not found on Spotify',
    '',
    'Taken out of the catalogue. Add one back with the right title and artist (and "id": null) to try again.',
    '',
    ...(unmatched.length ? unmatched.map(item) : ['None.']),
    '',
    '## Deck songs that may have the wrong recording',
    '',
    "Their Spotify page names another artist. Check the id by hand (open.spotify.com/track/<id>).",
    '',
    ...(Object.entries(progress.suspect ?? {}).filter(([k, id]) => byKey.get(k)?.id === id).map(([k, id]) => `- ${k.replace('|', ' – ')}: ${id}`) || []),
    '',
    '## Year differs from Spotify',
    '',
    'The catalogue year was kept. Spotify is often wrong (it dates songs by album), but these are worth a check.',
    '',
    ...(years.length ? years.map(item) : ['None.']),
    '',
    '## Songs per genre ("By genre")',
    '',
    (() => {
      const entries = rows.map((r) => genreData[keyOf(r)]);
      const tagged = entries.filter((e) => e && !e.manual && genresFromTags(e.mb ?? [], e.lastfm ?? []).length).length;
      const manual = entries.filter((e) => e?.manual).length;
      return `Genres from MusicBrainz/Last.fm tags: ${tagged} songs; hand-set: ${rows.length - tagged - manual}; changed by hand: ${manual}.`;
    })(),
    '',
    `| Genre | ${DECADES.map((d) => `${String(d).slice(2)}s`).join(' | ')} | Total |`,
    `|---|${DECADES.map(() => '---:').join('|')}|---:|`,
    ...SEARCH_GENRES.map((g) => {
      const songs = playable.filter((r) => r.genres.includes(g.id));
      const counts = DECADES.map((d) => songs.filter((r) => r.year >= d && r.year <= d + 9).length);
      return `| ${g.id} | ${counts.join(' | ')} | ${songs.length} |`;
    }),
    '',
    ...(GENRE ? genreList(GENRE, byKey) : []),
  ];
  return lines.join('\n');
}

// ---- Run ----

/** One line on where the run stands, for commit messages. */
function status(): string {
  const waiting = rows.filter((r) => !r.id && inFocus(r)).length;
  return `${rows.filter((r) => r.id).length} songs with an id, ${waiting} waiting`;
}

/** Everything that can use Spotify, in order. Throws StopRun when Spotify stops it. */
async function lookUp(): Promise<void> {
  await auditIds();
  await fromWikidata();
  await fromListenBrainz();
  await fixSuspects();
  await fillIds();
  await recheckOddYears();
}

async function main(): Promise<void> {
  let stopped: string | null = null;
  if (UNTIL_DONE) {
    // Keeps the Mac awake for as long as this runs.
    if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref();
  }
  for (;;) {
    try {
      requests = 0;
      await lookUp();
      stopped = null;
      break;
    } catch (e) {
      if (!(e instanceof StopRun)) {
        save();
        throw e;
      }
      stopped = e.message;
      console.log(`\nSpotify stopped the run: ${stopped} (${requests} requests).`);
      if (!UNTIL_DONE) break;
      const waitS = e.waitS ? e.waitS + 60 : BATCH_PAUSE_MIN * 60;
      if (waitS > LONGEST_QUOTA_WAIT_S) {
        console.log(`That pause is longer than ${LONGEST_QUOTA_WAIT_S / 3600} hours; stopping here. Start it again later.`);
        break;
      }
      const until = Date.now() + waitS * 1000;
      save();
      commitAndPush(branch, `Song lookup: ${status()}`);
      // Genres cost no Spotify requests, so the wait is used for them.
      if (process.env.GENRES !== '0') await fillGenres();
      commitAndPush(branch, `Song genres: ${status()}`);
      const left = until - Date.now();
      if (left > 0) {
        console.log(`Waiting until ${new Date(until).toLocaleTimeString()} before asking Spotify again.`);
        await sleep(left);
      }
    }
  }
  if (!stopped) console.log('\nEvery song is looked up.');
  else if (!UNTIL_DONE) console.log('Genres are looked up next.');
  // Genres cost no Spotify requests, so they are looked up even when Spotify stopped the run.
  if (process.env.GENRES !== '0') await fillGenres();
  save();
  if (UNTIL_DONE) commitAndPush(branch, `Song lookup ${stopped ? 'paused' : 'done'}: ${status()}`);
  console.log(`\n${requests} requests. ${stopped ? `Stopped early: ${stopped} The next run carries on.` : 'All done.'}`);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
