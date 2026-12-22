/**
 * Keeps the videos found by the daily job (.github/workflows/youtube-videos.yml)
 * in one file on a branch of its own, since `main` only takes pull requests.
 *
 *   npm run youtube-found -- add found.json    adds its videos to songs.json and its
 *                                              progress to youtube-progress.json
 *   npm run youtube-found -- save found.json   writes the file: what songs.json has now
 *                                              that the committed one doesn't
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { CatalogRow } from '../src/data/catalog';
import { foundSince, joinProgress, withFoundVideos, type FoundVideos, type VideoProgress } from '../src/youtube/foundVideos';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SONGS = 'src/data/catalog/songs.json';
const PROGRESS = 'scripts/youtube-progress.json';
const read = <T,>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T;

const [action, path] = process.argv.slice(2);
if ((action !== 'add' && action !== 'save') || !path) {
  console.error('Usage: npm run youtube-found -- add|save <file>');
  process.exit(1);
}

const songs = read<CatalogRow[]>(ROOT + SONGS);
const progress = read<VideoProgress>(ROOT + PROGRESS);

if (action === 'add') {
  const found = read<FoundVideos>(path);
  const rows = withFoundVideos(songs, found);
  // The same layout as youtube-videos.ts: one song per line.
  writeFileSync(ROOT + SONGS, '[\n' + rows.map((r) => ' ' + JSON.stringify(r)).join(',\n') + '\n]\n');
  writeFileSync(ROOT + PROGRESS, JSON.stringify(joinProgress(progress, found.progress), null, 1) + '\n');
  const count = (list: CatalogRow[]) => list.filter((s) => s.youtube).length;
  console.log(`${count(songs)} songs had a video, now ${count(rows)}.`);
} else {
  const committed = execFileSync('git', ['show', `HEAD:${SONGS}`], { cwd: ROOT, maxBuffer: 1 << 28, encoding: 'utf8' });
  const found: FoundVideos = { ...foundSince(JSON.parse(committed) as CatalogRow[], songs), progress };
  writeFileSync(path, JSON.stringify(found, null, 1) + '\n');
  console.log(`${Object.keys(found.videos).length} videos to add, ${found.gone.length} gone.`);
}
