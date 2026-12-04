/**
 * Reads a YouTube playlist with the YouTube Data API. Reading a public or
 * unlisted playlist needs only an API key, no login. Each request lists 50
 * videos and costs 1 unit of the key's free 10,000 units a day.
 */
import { msg } from '../i18n';

const KEY_OVERRIDE = 'mq.youtubeKey';
const API = 'https://www.googleapis.com/youtube/v3';

/** The site's own key, set with VITE_YOUTUBE_API_KEY when the site is built. */
export const BUILT_IN_YOUTUBE_KEY: string = import.meta.env.VITE_YOUTUBE_API_KEY || '';

/** A key the host typed in setup, used instead of the site's own. */
export function getYouTubeKeyOverride(): string {
  try {
    return localStorage.getItem(KEY_OVERRIDE) ?? '';
  } catch {
    return '';
  }
}

export function setYouTubeKeyOverride(key: string): void {
  try {
    if (key.trim()) localStorage.setItem(KEY_OVERRIDE, key.trim());
    else localStorage.removeItem(KEY_OVERRIDE);
  } catch {
    /* ignore */
  }
}

export const youTubeKey = () => getYouTubeKeyOverride() || BUILT_IN_YOUTUBE_KEY;

/** Playlists listed at most: 10 requests. */
export const MAX_VIDEOS = 500;

/**
 * The playlist id from a link ("…/playlist?list=PL…", "…/watch?v=…&list=PL…",
 * music.youtube.com links) or from a bare id. Null when there is none.
 */
export function playlistIdFrom(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const list = url.searchParams.get('list');
    if (list && /^[A-Za-z0-9_-]{10,}$/.test(list)) return list;
  } catch {
    /* not a link */
  }
  return /^(PL|OL|UU|FL|LL|RD|OLAK5uy_)[A-Za-z0-9_-]{8,}$/.test(text) ? text : null;
}

export class YouTubeError extends Error {}

export interface PlaylistVideo {
  videoId: string;
  title: string;
  /** The channel that uploaded the video, e.g. "Queen - Topic" or "QueenVEVO". */
  channel: string;
}

export interface Playlist {
  title: string;
  videos: PlaylistVideo[];
  /** Videos in the playlist, including the ones that were skipped. */
  total: number;
}

interface ApiError {
  error?: { code?: number; errors?: { reason?: string }[] };
}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = youTubeKey();
  if (!key) throw new YouTubeError(msg().errors.youtubeNoKey);
  const res = await fetch(`${API}/${path}?${new URLSearchParams({ ...params, key })}`);
  if (res.ok) return (await res.json()) as T;
  const body = (await res.json().catch(() => ({}))) as ApiError;
  const reason = body.error?.errors?.[0]?.reason ?? '';
  if (res.status === 404 || reason === 'playlistNotFound') throw new YouTubeError(msg().errors.youtubeNotFound);
  if (/quota/i.test(reason)) throw new YouTubeError(msg().errors.youtubeQuota);
  if (res.status === 400 || /key/i.test(reason)) throw new YouTubeError(msg().errors.youtubeBadKey);
  if (res.status === 403) throw new YouTubeError(msg().errors.youtubeNotAllowed);
  throw new YouTubeError(msg().errors.youtubeFailed(res.status));
}

interface PlaylistItemsPage {
  nextPageToken?: string;
  pageInfo?: { totalResults?: number };
  items?: {
    snippet?: { title?: string; videoOwnerChannelTitle?: string; resourceId?: { videoId?: string } };
    status?: { privacyStatus?: string };
  }[];
}

/** Videos that are gone or private show up with these titles and can't be played. */
const GONE = /^(deleted video|private video)$/i;

/** Reads the playlist's name and videos, one request per 50 videos. */
export async function fetchPlaylist(id: string, onProgress?: (done: number, total: number) => void): Promise<Playlist> {
  const info = await get<{ items?: { snippet?: { title?: string } }[] }>('playlists', { part: 'snippet', id, maxResults: '1' });
  if (!info.items?.length) throw new YouTubeError(msg().errors.youtubeNotFound);
  const title = info.items[0].snippet?.title || msg().errors.untitledPlaylist;
  const videos: PlaylistVideo[] = [];
  const seen = new Set<string>();
  let total = 0;
  let pageToken = '';
  do {
    const page = await get<PlaylistItemsPage>('playlistItems', {
      part: 'snippet,status',
      playlistId: id,
      maxResults: '50',
      ...(pageToken ? { pageToken } : {}),
    });
    total = page.pageInfo?.totalResults ?? total;
    for (const item of page.items ?? []) {
      const s = item.snippet;
      const videoId = s?.resourceId?.videoId;
      if (!videoId || !s?.title || GONE.test(s.title) || seen.has(videoId)) continue;
      if (item.status?.privacyStatus === 'private') continue;
      seen.add(videoId);
      videos.push({ videoId, title: s.title, channel: s.videoOwnerChannelTitle ?? '' });
    }
    pageToken = page.nextPageToken ?? '';
    onProgress?.(Math.min(videos.length, MAX_VIDEOS), Math.min(total, MAX_VIDEOS));
  } while (pageToken && videos.length < MAX_VIDEOS);
  return { title, videos: videos.slice(0, MAX_VIDEOS), total };
}
