/**
 * Finds a YouTube music video for every song in the catalogue and saves its
 * id with the song in src/data/catalog/songs.json ("youtube"), so the game
 * can show the videos without asking YouTube anything at game time.
 * Don't run it at the same time as `npm run spotify-data`: both write songs.json.
 *
 * 1. Wikidata (free): many songs list their video (property P1651). The song
 *    is found by its Spotify id (P2207), or by its title and performer.
 * 2. YouTube search for the rest. A key gets 100 searches a day, so 95 songs
 *    a run. Songs in the ready-made decks go first, starting with the deck
 *    that has the smallest share of videos, and then the best-known songs
 *    (scripts/song-fame.json, from `npm run song-fame`). YouTube's day starts at midnight
 *    Pacific time (9:00 in Sweden).
 * 3. Every video is checked before it's kept (1 unit per 50 videos): public,
 *    allowed on other sites, not age-restricted, shown in Sweden, and
 *    1–15 minutes long. The title and channel must name the song and the
 *    artist, and live versions, covers, remixes and the like are left out.
 *    The official video wins, then other uploads, then YouTube's own audio
 *    uploads ("Artist - Topic"), and lyric videos last. Videos that show the
 *    title or the cover the whole time (lyric videos, still pictures) get
 *    `"youtubeShowsTitle": true`: the game covers them until the answer.
 *
 * Songs without a video are listed in scripts/youtube-progress.json and not
 * searched again (RETRY=1 searches them again). Everything is saved as it
 * goes, and the next run carries on where this one stopped.
 *
 * Without a key, only step 1 runs, and the videos are checked with YouTube's
 * public oEmbed endpoint instead (free): it says whether a video exists and
 * may be shown on other sites, and gives its title and channel, but not its
 * length, age limit or countries; the game skips a video that won't play.
 *
 * On GitHub this runs every day by itself (.github/workflows/youtube-videos.yml).
 * To run it yourself:
 *
 * Put YOUTUBE_API_KEY=… in .env.local (never committed). The site's own key
 * is limited to the site's address and won't work here: make a second key in
 * Google Cloud, limited to the YouTube Data API v3 only. Then
 * `npm run youtube-data`. GENRE=schlager does one genre; MAX_SEARCHES=… lowers
 * the searches a run may do; RECHECK=1 checks the saved videos again (removed
 * or blocked ones are looked for anew, and the rest marked with
 * youtubeShowsTitle where it fits; this works without a key too).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CatalogRow } from '../src/data/catalog';
import { SEARCH_GENRE_DEFS } from '../src/data/searchGenres';
import { bestVideo, showsTitle, unplayableReason, type YouTubeVideo } from '../src/youtube/musicVideo';
import { sameArtist } from '../src/youtube/years';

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
const DECKS_FILE = file('../src/data/catalog/decks.json');
const PROGRESS_FILE = file('./youtube-progress.json');
const FAME_FILE = file('./song-fame.json');

const KEY = process.env.YOUTUBE_API_KEY || '';
/** Searches a run may do; YouTube gives a Google Cloud project 100 a day, apart from its units for everything else. */
const MAX_SEARCHES = Number(process.env.MAX_SEARCHES || 95);
/** Units for everything else (1 per request) a run may use; a project has 10,000 a day. */
const MAX_UNITS = 2000;
/** Videos must play here. */
const REGION = process.env.YOUTUBE_REGION || 'SE';
const GENRE = process.env.GENRE || null;
if (GENRE && !SEARCH_GENRE_DEFS.some((g) => g.id === GENRE)) {
  console.error(`Unknown GENRE "${GENRE}". Use one of: ${SEARCH_GENRE_DEFS.map((g) => g.id).join(', ')}`);
  process.exit(1);
}
const AGENT = { 'User-Agent': 'the-musicquiz-precompute/1.0 (https://github.com/Dybecks/the-musicquiz)' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, process.env.NO_SLEEP ? 0 : ms));
const today = () => new Date().toISOString().slice(0, 10);

interface Progress {
  /** Songs looked up on Wikidata (Spotify id → when). */
  wikidata: Record<string, string>;
  /** Songs searched on YouTube (Spotify id → when). */
  searched: Record<string, string>;
  /** Songs with no video that can be shown ("title – artist" by Spotify id). */
  none: Record<string, string>;
}

/** Only a missing file gives the fallback: a broken one stops the run, or it would be saved over as empty. */
const readJson = <T,>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback);

const songs = readJson<CatalogRow[]>(SONGS_FILE, []);
const decks = readJson<Record<string, string[]>>(DECKS_FILE, {});
/** Spotify id → YouTube video id, as saved in songs.json. */
const videos: Record<string, string> = Object.fromEntries(songs.filter((s) => s.youtube).map((s) => [s.id, s.youtube!]));
/** Spotify ids whose video shows the title or the cover the whole time (`youtubeShowsTitle`). */
const showing = new Set(songs.filter((s) => s.youtube && s.youtubeShowsTitle).map((s) => s.id));
const keep = (song: CatalogRow, video: YouTubeVideo) => {
  videos[song.id] = video.id;
  if (showsTitle(video)) showing.add(song.id);
  else showing.delete(song.id);
};
const progress = readJson<Progress>(PROGRESS_FILE, { wikidata: {}, searched: {}, none: {} });
/** Each video belongs to one song: a collaboration doesn't get the original's video, or a repeated song the same one twice. */
const taken = (videoId: string) => Object.values(videos).includes(videoId);
const label = (s: CatalogRow) => `${s.title} – ${s.artist}`;

function save(): void {
  const sorted = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  // The same layout as spotify-precompute.ts: one song per line.
  const rows = songs.map(({ youtube: _old, youtubeShowsTitle: _shows, ...row }) =>
    videos[row.id] ? { ...row, youtube: videos[row.id], ...(showing.has(row.id) ? { youtubeShowsTitle: true } : {}) } : row,
  );
  writeFileSync(SONGS_FILE, '[\n' + rows.map((r) => ' ' + JSON.stringify(r)).join(',\n') + '\n]\n');
  writeFileSync(
    PROGRESS_FILE,
    JSON.stringify({ wikidata: sorted(progress.wikidata), searched: sorted(progress.searched), none: sorted(progress.none) }, null, 1) + '\n',
  );
}

// ---- YouTube ----

let units = 0;
let searches = 0;
class OutOfUnits extends Error {}

async function youtube<T>(path: string, params: Record<string, string>): Promise<T> {
  if (path === 'search') {
    if (searches >= MAX_SEARCHES) throw new OutOfUnits(`This run's ${MAX_SEARCHES} searches are used up.`);
    searches++;
  } else {
    if (units >= MAX_UNITS) throw new OutOfUnits(`This run's ${MAX_UNITS} units are used up.`);
    units++;
  }
  await sleep(200);
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams({ ...params, key: KEY })}`);
  if (res.ok) return (await res.json()) as T;
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } };
  const reason = body.error?.errors?.[0]?.reason ?? '';
  if (/quota|rateLimit/i.test(reason)) throw new OutOfUnits("The key's searches for today are used up. Run again after 9:00 Swedish time.");
  if (/referer|referrer/i.test(reason + (body.error?.message ?? ''))) {
    throw new Error('The key is limited to a website. Make a key limited to the YouTube Data API v3 only (see the top of this script).');
  }
  throw new Error(`YouTube answered ${res.status} ${reason}: ${body.error?.message ?? ''}`);
}

/** Without a key: what YouTube's oEmbed endpoint says about each video (free, no quota). */
async function oembed(ids: readonly string[]): Promise<Map<string, YouTubeVideo>> {
  const out = new Map<string, YouTubeVideo>();
  for (const id of ids) {
    await sleep(300);
    const url = `https://www.youtube.com/oembed?${new URLSearchParams({ url: `https://www.youtube.com/watch?v=${id}`, format: 'json' })}`;
    const res = await fetch(url, { headers: AGENT }).catch(() => null);
    // 401: not allowed on other sites; 400/403/404: removed or private.
    if (!res) continue;
    if (res.status === 401) out.set(id, { id, status: { embeddable: false } });
    if (!res.ok) continue;
    const { title, author_name } = (await res.json()) as { title?: string; author_name?: string };
    out.set(id, { id, snippet: { title, channelTitle: author_name }, status: { embeddable: true, privacyStatus: 'public' } });
  }
  return out;
}

/** Full details of up to 50 videos per request (1 unit each), or the oEmbed check without a key. */
async function details(ids: readonly string[]): Promise<Map<string, YouTubeVideo>> {
  if (!KEY) return oembed(ids);
  const out = new Map<string, YouTubeVideo>();
  for (let i = 0; i < ids.length; i += 50) {
    const page = await youtube<{ items?: YouTubeVideo[] }>(
      'videos',
      { part: 'snippet,status,contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: '50' },
    );
    for (const v of page.items ?? []) out.set(v.id, v);
  }
  return out;
}

/** Searches YouTube for the song and keeps the best video, if any. */
async function search(song: CatalogRow): Promise<YouTubeVideo | null> {
  const page = await youtube<{ items?: { id?: { videoId?: string } }[] }>(
    'search',
    {
      part: 'id',
      type: 'video',
      q: `${song.artist} - ${song.title}`,
      maxResults: '10',
      regionCode: REGION,
      videoEmbeddable: 'true',
    },
  );
  const ids = (page.items ?? []).map((i) => i.id?.videoId).filter((id): id is string => !!id);
  if (ids.length === 0) return null;
  const found = await details(ids);
  // Keep YouTube's order (best match first) for ties.
  return bestVideo(ids.map((id) => found.get(id)).filter((v): v is YouTubeVideo => !!v && !taken(v.id)), song, REGION);
}

// ---- Wikidata ----

async function sparql<T>(query: string): Promise<T[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://query.wikidata.org/sparql?${new URLSearchParams({ query, format: 'json' })}`, {
      headers: { ...AGENT, Accept: 'application/sparql-results+json' },
    });
    if (res.ok) return ((await res.json()) as { results: { bindings: T[] } }).results.bindings;
    if (attempt >= 3 || (res.status !== 429 && res.status < 500)) throw new Error(`Wikidata answered ${res.status}`);
    await sleep(5000 * (attempt + 1));
  }
}

/**
 * Video ids that Wikidata lists for these songs: found by Spotify id, and
 * by English title with a performer of the same name (many song items
 * have a video but no Spotify id). The video's own title is checked later.
 */
async function wikidataVideos(chunk: readonly CatalogRow[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const add = (spotifyId: string, video: string) => {
    const list = out.get(spotifyId) ?? [];
    if (!list.includes(video)) out.set(spotifyId, [...list, video]);
  };
  const bySpotify = await sparql<{ sp: { value: string }; yt: { value: string } }>(`SELECT ?sp ?yt WHERE {
    VALUES ?sp { ${chunk.map((s) => JSON.stringify(s.id)).join(' ')} }
    ?item wdt:P2207 ?sp; wdt:P1651 ?yt.
  }`);
  for (const b of bySpotify) add(b.sp.value, b.yt.value);
  await sleep(1000);
  const titles = [...new Set(chunk.map((s) => s.title))];
  const byTitle = await sparql<{ label: { value: string }; yt: { value: string }; performerLabel: { value: string } }>(`SELECT ?label ?yt ?performerLabel WHERE {
    VALUES ?label { ${titles.map((t) => JSON.stringify(t) + '@en').join(' ')} }
    ?item rdfs:label ?label; wdt:P1651 ?yt; wdt:P175 ?performer.
    ?performer rdfs:label ?performerLabel. FILTER(LANG(?performerLabel) = "en")
  }`);
  for (const song of chunk) {
    for (const b of byTitle) if (b.label.value === song.title && sameArtist([b.performerLabel.value], song.artist)) add(song.id, b.yt.value);
  }
  return out;
}

async function fromWikidata(todo: CatalogRow[]): Promise<void> {
  const ask = todo.filter((s) => !progress.wikidata[s.id]);
  let found = 0;
  for (let i = 0; i < ask.length; i += 40) {
    const chunk = ask.slice(i, i + 40);
    let listed: Map<string, string[]>;
    try {
      listed = await wikidataVideos(chunk);
    } catch (e) {
      console.log(`Wikidata not available (${(e as Error).message}); searching YouTube instead.`);
      return;
    }
    const all = [...new Set([...listed.values()].flat())];
    const checked = all.length ? await details(all) : new Map<string, YouTubeVideo>();
    for (const song of chunk) {
      const candidates = (listed.get(song.id) ?? []).map((id) => checked.get(id)).filter((v): v is YouTubeVideo => !!v && !taken(v.id));
      const best = bestVideo(candidates, song, REGION);
      if (best) {
        keep(song, best);
        found++;
        console.log(`✓ ${label(song)}: ${best.id} (Wikidata)`);
      }
      progress.wikidata[song.id] = today();
    }
    save();
    await sleep(1000);
  }
  if (ask.length) console.log(`Wikidata: ${found} of ${ask.length} songs had a video that fits.`);
}

/** Saved videos that were removed, made private or blocked since: looked for anew. */
async function recheck(): Promise<void> {
  const ids = Object.values(videos);
  const found = await details(ids);
  for (const [spotifyId, videoId] of Object.entries(videos)) {
    const v = found.get(videoId);
    const why = v ? unplayableReason(v, REGION) : 'removed';
    if (!why) {
      // Kept: and marked if it shows the title or the cover the whole time.
      if (v?.snippet?.title && showsTitle(v)) showing.add(spotifyId);
      continue;
    }
    console.log(`✗ ${videoId} (${why}): looking again`);
    delete videos[spotifyId];
    delete progress.wikidata[spotifyId];
    delete progress.searched[spotifyId];
  }
  save();
}

async function main(): Promise<void> {
  if (!KEY) console.log('No YOUTUBE_API_KEY: only Wikidata, checked with oEmbed. Searching YouTube needs a key (see the top of this script).');
  if (process.env.RETRY) {
    for (const id of Object.keys(progress.none)) delete progress.searched[id];
    progress.none = {};
  }
  // Songs in the ready-made decks first: they're played the most. The deck with the smallest share of videos leads.
  const share = (ids: string[]) => ids.filter((id) => videos[id]).length / ids.length;
  const order = new Map<string, number>();
  for (const id of Object.values(decks).sort((a, b) => share(a) - share(b)).flat()) if (!order.has(id)) order.set(id, order.size);
  const place = (s: CatalogRow) => order.get(s.id) ?? Infinity;
  // Then the best-known songs: those with articles in the most Wikipedia languages.
  const fame = readJson<Record<string, number>>(FAME_FILE, {});
  const todo = songs
    .filter((s) => s.id && !videos[s.id] && (!GENRE || s.genres.includes(GENRE)))
    .sort((a, b) => (place(a) === place(b) ? (fame[b.id] ?? 0) - (fame[a.id] ?? 0) : place(a) - place(b)));
  try {
    if (process.env.RECHECK) await recheck();
    await fromWikidata(todo);
    for (const song of KEY ? todo : []) {
      if (videos[song.id] || progress.searched[song.id]) continue;
      const found = await search(song);
      progress.searched[song.id] = today();
      if (found) {
        keep(song, found);
        delete progress.none[song.id];
        console.log(`✓ ${label(song)}: ${found.id}`);
      } else {
        progress.none[song.id] = label(song);
        console.log(`– ${label(song)}: no video that fits`);
      }
      save();
    }
  } catch (e) {
    if (!(e instanceof OutOfUnits)) throw e;
    console.log(e.message);
  } finally {
    save();
  }
  const scope = songs.filter((s) => s.id && (!GENRE || s.genres.includes(GENRE)));
  const withVideo = scope.filter((s) => videos[s.id]).length;
  const left = scope.filter((s) => !videos[s.id] && !progress.searched[s.id]).length;
  console.log(
    `\n${withVideo} of ${scope.length} songs${GENRE ? ` (${GENRE})` : ''} have a video. ` +
      `${left} not searched yet, ${scope.length - withVideo - left} without a video. Used ${searches} searches and ${units} units.`,
  );
  if (left) console.log(`About ${Math.ceil(left / MAX_SEARCHES)} more runs (one a day).`);
}

main().catch((e) => {
  save();
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
