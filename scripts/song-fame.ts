/**
 * How well known each song is, saved in scripts/song-fame.json: the number of
 * Wikipedia languages with an article about it, from Wikidata (free, no key).
 * `npm run youtube-data` looks for the best-known songs' videos first, once
 * the ready-made decks are done. Songs that aren't found count as 0.
 *
 * `npm run song-fame` asks about the songs that aren't in the file yet;
 * ALL=1 asks about every song again. A song is found by its Spotify id, or by
 * its English title and a performer of the same name.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CatalogRow } from '../src/data/catalog';
import { sameArtist } from '../src/youtube/years';

const file = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FAME_FILE = file('./song-fame.json');
const AGENT = { 'User-Agent': 'the-musicquiz-precompute/1.0 (https://github.com/Dybecks/the-musicquiz)' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sparql<T>(query: string): Promise<T[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { ...AGENT, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ query }),
      signal: AbortSignal.timeout(60_000),
    }).catch(() => null);
    if (res?.ok) return ((await res.json()) as { results: { bindings: T[] } }).results.bindings;
    if (attempt >= 3 || (res && res.status !== 429 && res.status < 500)) throw new Error(`Wikidata answered ${res?.status ?? 'nothing'}`);
    await sleep(5000 * (attempt + 1));
  }
}

/** Spotify id → number of Wikipedia languages, for the songs Wikidata knows. */
async function fameOf(chunk: readonly CatalogRow[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const add = (id: string, links: string) => out.set(id, Math.max(out.get(id) ?? 0, Number(links)));
  const bySpotify = await sparql<{ sp: { value: string }; n: { value: string } }>(`SELECT ?sp ?n WHERE {
    VALUES ?sp { ${chunk.map((s) => JSON.stringify(s.id)).join(' ')} }
    ?item wdt:P2207 ?sp; wikibase:sitelinks ?n.
  }`);
  for (const b of bySpotify) add(b.sp.value, b.n.value);
  const titles = [...new Set(chunk.map((s) => s.title))];
  const byTitle = await sparql<{ label: { value: string }; n: { value: string }; performerLabel: { value: string } }>(`SELECT ?label ?n ?performerLabel WHERE {
    VALUES ?label { ${titles.map((t) => JSON.stringify(t) + '@en').join(' ')} }
    ?item rdfs:label ?label; wdt:P175 ?performer; wikibase:sitelinks ?n.
    ?performer rdfs:label ?performerLabel. FILTER(LANG(?performerLabel) = "en")
  }`);
  for (const song of chunk) {
    for (const b of byTitle) if (b.label.value === song.title && sameArtist([b.performerLabel.value], song.artist)) add(song.id, b.n.value);
  }
  return out;
}

const songs = JSON.parse(readFileSync(file('../src/data/catalog/songs.json'), 'utf8')) as CatalogRow[];
const fame: Record<string, number> = existsSync(FAME_FILE) && !process.env.ALL ? (JSON.parse(readFileSync(FAME_FILE, 'utf8')) as Record<string, number>) : {};
const ask = songs.filter((s) => fame[s.id] === undefined);
for (let i = 0; i < ask.length; i += 50) {
  const chunk = ask.slice(i, i + 50);
  const found = await fameOf(chunk);
  for (const s of chunk) fame[s.id] = found.get(s.id) ?? 0;
  writeFileSync(FAME_FILE, JSON.stringify(Object.fromEntries(songs.map((s) => [s.id, fame[s.id]]).filter(([, n]) => n !== undefined)), null, 0).replace(/,/g, ',\n') + '\n');
  console.log(`${Math.min(i + 50, ask.length)} of ${ask.length}`);
}
console.log(`${Object.values(fame).filter((n) => n > 0).length} of ${songs.length} songs are on Wikipedia.`);
