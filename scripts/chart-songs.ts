/**
 * Finds candidate songs in bulk from the charts, read from Wikipedia's chart tables: real lists
 * with the year built in, so no song is picked by hand. One source at a time, so each list can be
 * checked before it is added (Markus, 2026-12-18):
 *
 *   SOURCE=sweden npm run chart-songs           writes scripts/sources/chart-sweden.md to look through
 *   SOURCE=sweden APPLY=1 npm run chart-songs   adds the new songs to scripts/candidates.json
 *
 * Sources: sweden (number ones on Kvällstoppen 1962–1975 and Topplistan since 1975), tioitopp
 * (number ones on Tio i Topp 1961–1974), uk (every UK top ten single since 1952), billboard (the
 * top 40 of every Billboard Year-End Hot 100 since 1950; TOP_PER_YEAR=… changes that).
 *
 * New songs get no genre here: `npm run spotify-data` (or fill-songs) finds them on Spotify and then
 * gives them genres from MusicBrainz, Wikidata or the artist (see fillGenres). Schlager is never
 * set this way: it stays the Melodifestivalen and Eurovision songs from `GENRE=schlager npm run source-songs`.
 * Costs no Spotify requests.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { songKey } from '../src/spotify/personalDeck';
import { spotifyArtist } from './artist-names';
import { chartSongs, type ChartSong } from './chart-tables';

const file = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const SONGS_FILE = file('../src/data/catalog/songs.json');
const CANDIDATES_FILE = file('./candidates.json');
const SKIPPED_FILE = file('./skipped.json');
const PROGRESS_FILE = file('./spotify-progress.json');
const agent = { 'User-Agent': 'the-musicquiz-precompute/1.0 (https://github.com/Dybecks/the-musicquiz)' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Songs older than this are left out: the game's decades start in the 1950s. */
const FIRST_YEAR = 1950;
const LAST_YEAR = new Date().getFullYear();
const years = (from: number) => Array.from({ length: LAST_YEAR - from + 1 }, (_, i) => from + i);
const TOP_PER_YEAR = Number(process.env.TOP_PER_YEAR || 40);
/**
 * The UK lists: every top ten single would be about 9,000 songs, many only known in Britain. So
 * (Markus, 2026-12-19) before RECENT_FROM only singles that reached the top MAX_PEAK, and from
 * RECENT_FROM on the RECENT_TOP biggest of each year (highest peak first, then most weeks in the top 10).
 */
const MAX_PEAK = Number(process.env.MAX_PEAK || 3);
const RECENT_FROM = Number(process.env.RECENT_FROM || 1995);
const RECENT_TOP = Number(process.env.RECENT_TOP || 50);

interface Source {
  name: string;
  /** Wikipedia pages: [title, the year it is about, at most this many rows per table]. */
  pages: [title: string, year?: number, top?: number][];
}

const SOURCES: Record<string, Source> = {
  sweden: {
    name: 'Number ones in Sweden (Kvällstoppen 1962–1975, Topplistan since 1975)',
    pages: [['List of number-one singles and albums in Sweden']],
  },
  tioitopp: {
    name: 'Number ones on Tio i Topp (1961–1974)',
    pages: [['List of number-one singles on Tio i Topp']],
  },
  uk: {
    name: `UK singles: the top ${MAX_PEAK} before ${RECENT_FROM}, then the ${RECENT_TOP} biggest top ten singles of each year`,
    pages: years(1952).map((y) => [`List of UK top-ten singles in ${y}`, y]),
  },
  billboard: {
    name: `The top ${TOP_PER_YEAR} of every Billboard Year-End Hot 100 (since ${FIRST_YEAR})`,
    pages: years(FIRST_YEAR).map((y) => [`Billboard Year-End Hot 100 singles of ${y}`, y, TOP_PER_YEAR]),
  },
};

const SOURCE = process.env.SOURCE ?? '';
if (!SOURCES[SOURCE]) {
  console.error(`Set SOURCE to one of: ${Object.keys(SOURCES).join(', ')}`);
  process.exit(1);
}

/** A page's HTML from the Wikipedia API, or '' when there is no such page (a year not written yet). */
async function page(title: string): Promise<string> {
  const url = `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'parse', page: title, prop: 'text', format: 'json', formatversion: '2', redirects: '1' })}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: agent, signal: AbortSignal.timeout(30_000) });
      await sleep(1000);
      // Wikipedia answers "too many requests" (429, as text) when asked too fast: wait and try again.
      if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`, { cause: Number(res.headers.get('retry-after')) || 0 });
      return ((await res.json()) as { parse?: { text?: string } }).parse?.text ?? '';
    } catch (e) {
      if (attempt >= 6) throw e;
      const asked = Number((e as Error).cause) || 0;
      await sleep(Math.max(asked * 1000, 5000 * 2 ** (attempt - 1)));
    }
  }
}

/**
 * Songs already known, matched by title and by artist allowing for a fuller name on one side
 * ("Carola" / "Carola Häggkvist") or a duet credited differently ("A and B" / "A").
 */
function index(rows: { title: string; artist: string }[]) {
  const byTitle = new Map<string, string[]>();
  for (const r of rows) {
    const [title, artist] = songKey(r.title, r.artist).split('|');
    byTitle.set(title, [...(byTitle.get(title) ?? []), artist]);
  }
  return (r: { title: string; artist: string }) => {
    const [title, artist] = songKey(r.title, r.artist).split('|');
    return (byTitle.get(title) ?? []).some((a) => a === artist || a.startsWith(`${artist} `) || artist.startsWith(`${a} `));
  };
}

const readJson = <T,>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback);

async function main(): Promise<void> {
  const source = SOURCES[SOURCE];
  const found: ChartSong[] = [];
  let missing = 0;
  for (const [title, year, top] of source.pages) {
    const html = await page(title);
    if (!html) {
      missing++;
      continue;
    }
    let songs = chartSongs(html, year, top);
    if (SOURCE === 'uk' && year) {
      songs =
        year < RECENT_FROM
          ? songs.filter((s) => (s.peak ?? Infinity) <= MAX_PEAK)
          : [...songs].sort((a, b) => (a.peak ?? 99) - (b.peak ?? 99) || (b.weeks ?? 0) - (a.weeks ?? 0)).slice(0, RECENT_TOP);
    }
    console.log(`${title}: ${songs.length} songs`);
    found.push(...songs);
  }

  // One row per song, with the first year it charted; the artist as Spotify writes it.
  const bySong = new Map<string, ChartSong>();
  for (const s of found) {
    const song = { ...s, artist: spotifyArtist(s.artist) };
    if (song.year < FIRST_YEAR || song.year > LAST_YEAR) continue;
    const key = songKey(song.title, song.artist);
    const had = bySong.get(key);
    if (!had || song.year < had.year) bySong.set(key, song);
  }
  const songs = [...bySong.values()].sort((a, b) => a.year - b.year || a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));

  const inCatalogue = index(readJson<{ title: string; artist: string }[]>(SONGS_FILE, []));
  const candidates = readJson<{ title: string; artist: string; year: number; genres: string[] }[]>(CANDIDATES_FILE, []);
  const waiting = index(candidates);
  const progress = readJson<{ unmatched?: Record<string, string> }>(PROGRESS_FILE, {});
  const notOnSpotify = index(Object.keys(progress.unmatched ?? {}).map((k) => ({ title: k.split('|')[0], artist: k.split('|')[1] ?? '' })));
  const setAside = index(readJson<{ title: string; artist: string }[]>(SKIPPED_FILE, []));
  const status = (s: ChartSong) =>
    inCatalogue(s) ? 'in the catalogue' : waiting(s) ? 'already a candidate' : notOnSpotify(s) ? 'not on Spotify before' : setAside(s) ? 'set aside' : 'new';
  const fresh = songs.filter((s) => status(s) === 'new');

  mkdirSync(file('./sources'), { recursive: true });
  const count = (what: string) => songs.filter((s) => status(s) === what).length;
  const report = [
    `# Chart songs: ${source.name}`,
    '',
    `Written by \`scripts/chart-songs.ts\` from English Wikipedia's chart lists${missing ? ` (${missing} pages don't exist yet)` : ''}.`,
    `${songs.length} songs, each with the first year it charted: ${count('in the catalogue')} in the catalogue, ${count('already a candidate')} already candidates,`,
    `${count('not on Spotify before')} not found on Spotify before, ${count('set aside')} set aside, and ${fresh.length} new, which ${process.env.APPLY === '1' ? 'were added' : 'would be added (run with APPLY=1)'} to scripts/candidates.json.`,
    '',
    'Check that the songs, artists and years look right before adding them. Genres are set after they are found on Spotify.',
    '',
    '| Year | Song | Artist | Status |',
    '|---:|---|---|---|',
    ...songs.map((s) => `| ${s.year} | ${s.title.replace(/\|/g, '/')} | ${s.artist.replace(/\|/g, '/')} | ${status(s)} |`),
    '',
  ].join('\n');
  const name = `chart-${SOURCE}`;
  writeFileSync(file(`./sources/${name}.md`), report);
  console.log(`\n${songs.length} songs, ${fresh.length} new. Wrote scripts/sources/${name}.md.`);

  if (process.env.APPLY === '1') {
    const lines = (list: object[]) => '[\n' + list.map((r) => ' ' + JSON.stringify(r)).join(',\n') + '\n]\n';
    writeFileSync(CANDIDATES_FILE, lines([...candidates, ...fresh.map((s) => ({ title: s.title, artist: s.artist, year: s.year, genres: [] }))]));
    console.log(`Added ${fresh.length} songs to scripts/candidates.json. Next: npm run fill-songs`);
  }
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
