/**
 * How often each catalogue song has been played, for the streaming duel (src/game/duel.ts).
 * Run now and then, as the numbers grow: `npm run song-plays`. Writes src/data/catalog/plays.json.
 *
 *  - Spotify: total streams, from kworb.net's page for each artist (its 3,000 biggest).
 *  - YouTube: views of the song's saved music video, from kworb.net's page for the video.
 *
 * Songs kworb doesn't have are left out, and never come up in a duel. A few requests a second at
 * most, and pages fetched today are kept in node_modules/.cache, so a run that stops can go on.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parseArtists, parseSongs, parseVideo, streamsOf, artistKeys } from './plays';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = `${ROOT}src/data/catalog/plays.json`;
const today = new Date().toISOString().slice(0, 10);
const CACHE = `${ROOT}node_modules/.cache/kworb-${today}/`;
const LANES = 3;
const PAUSE_MS = 400;

interface Row {
  id: string;
  title: string;
  artist: string;
  youtube?: string;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** A page's text, or null when kworb has no such page. */
async function page(path: string): Promise<string | null> {
  const file = CACHE + path.replace(/\W+/g, '_');
  if (existsSync(file)) return readFileSync(file, 'utf8') || null;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`https://kworb.net/${path}`).catch(() => null);
    if (res?.ok || res?.status === 404) {
      const text = res.ok ? await res.text() : '';
      writeFileSync(file, text);
      await wait(PAUSE_MS);
      return text || null;
    }
    if (attempt === 4) throw new Error(`${path}: ${res?.status ?? 'no answer'}`);
    await wait(5000 * attempt);
  }
}

/** Runs `work` on every item, a few at a time. */
async function each<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  const left = [...items];
  let done = 0;
  const lane = async () => {
    for (let item = left.shift(); item !== undefined; item = left.shift()) {
      await work(item);
      if (++done % 100 === 0) console.log(`${done} of ${items.length}`);
    }
  };
  await Promise.all(Array.from({ length: LANES }, lane));
}

mkdirSync(CACHE, { recursive: true });
const rows = JSON.parse(readFileSync(`${ROOT}src/data/catalog/songs.json`, 'utf8')) as Row[];
const artists = parseArtists((await page('spotify/artists.html')) ?? '');

const byArtist = new Map<string, Row[]>();
for (const row of rows) {
  for (const id of new Set(artistKeys(row.artist).flatMap((key) => artists.get(key) ?? []))) byArtist.set(id, [...(byArtist.get(id) ?? []), row]);
}
const spotify: Record<string, number> = {};
console.log(`Spotify: ${byArtist.size} artists`);
await each([...byArtist], async ([artist, songs]) => {
  const list = parseSongs((await page(`spotify/artist/${artist}_songs.html`)) ?? '');
  for (const song of songs) {
    const streams = streamsOf(song, list);
    if (streams) spotify[song.id] = Math.max(streams, spotify[song.id] ?? 0);
  }
});

const videos = [...new Set(rows.flatMap((r) => r.youtube ?? []))];
const youtube: Record<string, number> = {};
console.log(`YouTube: ${videos.length} videos`);
await each(videos, async (id) => {
  const views = parseVideo((await page(`youtube/video/${id}.html`)) ?? '');
  if (views) youtube[id] = views;
});

const sorted = (counts: Record<string, number>) => Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(OUT, `${JSON.stringify({ asOf: today, spotify: sorted(spotify), youtube: sorted(youtube) }, null, 0).replace(/([{,])"/g, '$1\n"')}\n`);
console.log(`${Object.keys(spotify).length} of ${rows.length} songs have streams, ${Object.keys(youtube).length} of ${videos.length} videos have views.`);
