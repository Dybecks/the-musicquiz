/** What the scripts have in common. Each keeps its own way of asking (timeouts, retries), as the sites differ. */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Says who is asking, as Wikidata, Wikipedia and Spotify want of a script. */
export const AGENT = { 'User-Agent': 'the-musicquiz-precompute/1.0 (https://github.com/Dybecks/the-musicquiz)' };

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Only a missing file gives the fallback: a broken one (say, with merge conflicts) stops the run, or it would be saved over as empty. */
export const readJson = <T,>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback);

/** A list of songs as it is saved: one song per line keeps the diffs readable. */
export const songLines = (songs: readonly object[]): string => '[\n' + songs.map((s) => ' ' + JSON.stringify(s)).join(',\n') + '\n]\n';

/** Takes the values from .env.local (KEY=value lines), unless already set. */
export function loadEnvLocal(path = fileURLToPath(new URL('../.env.local', import.meta.url))): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
