/**
 * The videos that the daily "Find YouTube videos" job has found, kept in
 * found.json on the branch `youtube-videos` and added to songs.json when the
 * site is built. Used by scripts/youtube-found.ts.
 */
import type { CatalogRow } from '../data/catalog';

/** Songs looked up on Wikidata and searched on YouTube, and those with no video (see scripts/youtube-videos.ts). */
export interface VideoProgress {
  wikidata: Record<string, string>;
  searched: Record<string, string>;
  none: Record<string, string>;
}

export interface FoundVideos {
  /** Spotify id → the song's video, for songs without one in songs.json on main. */
  videos: Record<string, { youtube: string; youtubeShowsTitle?: true }>;
  /** Video ids in songs.json on main that no longer play. */
  gone: string[];
  progress: VideoProgress;
}

const VIDEO_ID = /^[\w-]{11}$/;

/** The songs with the found videos added. A video in songs.json stays unless it's gone, and no video is used twice. */
export function withFoundVideos(songs: readonly CatalogRow[], found: Pick<FoundVideos, 'videos' | 'gone'>): CatalogRow[] {
  const gone = new Set(found.gone);
  const used = new Set(songs.map((s) => s.youtube).filter((id) => id && !gone.has(id)));
  return songs.map((song) => {
    if (song.youtube && !gone.has(song.youtube)) return song;
    const { youtube: _old, youtubeShowsTitle: _shows, ...row } = song;
    const video = found.videos[song.id];
    if (!video || !VIDEO_ID.test(video.youtube) || gone.has(video.youtube) || used.has(video.youtube)) return row;
    used.add(video.youtube);
    return { ...row, youtube: video.youtube, ...(video.youtubeShowsTitle ? { youtubeShowsTitle: true as const } : {}) };
  });
}

/** What the job adds to and removes from main's songs: `after` is songs.json when the job is done. */
export function foundSince(main: readonly CatalogRow[], after: readonly CatalogRow[]): Pick<FoundVideos, 'videos' | 'gone'> {
  const before = new Map(main.map((s) => [s.id, s.youtube]));
  const videos: FoundVideos['videos'] = {};
  for (const s of after) {
    if (!s.youtube || s.youtube === before.get(s.id)) continue;
    videos[s.id] = { youtube: s.youtube, ...(s.youtubeShowsTitle ? { youtubeShowsTitle: true as const } : {}) };
  }
  const still = new Set(after.map((s) => s.youtube));
  return { videos, gone: main.flatMap((s) => (s.youtube && !still.has(s.youtube) ? [s.youtube] : [])) };
}

/** Both sides' progress together. */
export function joinProgress(a: VideoProgress, b: VideoProgress): VideoProgress {
  return {
    wikidata: { ...a.wikidata, ...b.wikidata },
    searched: { ...a.searched, ...b.searched },
    none: { ...a.none, ...b.none },
  };
}
