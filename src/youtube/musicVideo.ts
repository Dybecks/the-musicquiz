/**
 * Picks the music video for a catalogue song among YouTube videos, and
 * checks that a video can be shown in the game. Used by
 * scripts/youtube-videos.ts, which saves the ids in src/data/catalog/songs.json.
 * No network calls here, so the rules are easy to test.
 */
import { cleanTitle, normalizeKey } from '../spotify/personalDeck';
import { artistFromChannel, parseVideoTitle } from './titles';
import { sameArtist } from './years';

/** A video as the YouTube Data API's videos.list describes it (parts snippet, status, contentDetails). */
export interface YouTubeVideo {
  id: string;
  snippet?: { title?: string; channelTitle?: string };
  status?: { embeddable?: boolean; privacyStatus?: string; uploadStatus?: string };
  contentDetails?: {
    duration?: string;
    regionRestriction?: { allowed?: string[]; blocked?: string[] };
    contentRating?: { ytRating?: string };
  };
}

/** Seconds in an ISO 8601 duration such as "PT3M45S", or null. */
export function durationSeconds(iso: string | undefined): number | null {
  const m = iso?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const [, d, h, min, s] = m.map((x) => Number(x ?? 0));
  return ((d * 24 + h) * 60 + min) * 60 + s;
}

/**
 * Why a video can't be shown in the game, or null when it can: it must be
 * public, allowed in other sites (embeddable), not age-restricted (those
 * don't play embedded), shown in the region and song-length.
 */
export function unplayableReason(video: YouTubeVideo, region = 'SE'): string | null {
  const status = video.status ?? {};
  const details = video.contentDetails ?? {};
  if (status.privacyStatus && status.privacyStatus !== 'public' && status.privacyStatus !== 'unlisted') return status.privacyStatus;
  if (status.uploadStatus && status.uploadStatus !== 'processed') return status.uploadStatus;
  if (status.embeddable === false) return 'not embeddable';
  if (details.contentRating?.ytRating === 'ytAgeRestricted') return 'age-restricted';
  const r = details.regionRestriction;
  if (r?.blocked?.includes(region) || (r?.allowed && !r.allowed.includes(region))) return `blocked in ${region}`;
  const seconds = durationSeconds(details.duration);
  // Shorter is a clip or teaser; longer is a whole album, a concert or a compilation.
  if (seconds !== null && (seconds < 60 || seconds > 15 * 60)) return `${seconds} s long`;
  return null;
}

// Versions that aren't the song as people know it. A word in the song's own title doesn't count ("Live Forever").
const OTHER_VERSION =
  /\b(live|cover|karaoke|remix|re-?mix|reaction|instrumental|sped up|slowed|nightcore|8d|tutorial|lesson|acoustic|reverb|bass boosted|mashup|medley|parody|tribute|full album|lullaby|piano version|guitar|drum|behind the scenes|making of|teaser|trailer|reacts?|rehearsal|concert|unplugged)\b/gi;

/** The words are on screen, and so is the title sooner or later: lyric videos and sing-alongs. */
const WORDS_SHOWN = /\blyrics?\b|\bsing[ -]?along\b/i;

const sameTitle = (a: string, b: string) => normalizeKey(cleanTitle(a)) === normalizeKey(cleanTitle(b));

/**
 * How well a video fits the song: null when it isn't the song (another
 * title or artist, or another version), otherwise higher is better.
 * The official video comes first, then other uploads of the song, then
 * YouTube's own audio uploads ("Artist - Topic", a still picture), and
 * lyric videos last, since they show the title the whole time.
 */
export function videoScore(title: string, channel: string, song: { title: string; artist: string }): number | null {
  const own = new Set((song.title.match(OTHER_VERSION) ?? []).map((w) => w.toLowerCase()));
  if ((title.match(OTHER_VERSION) ?? []).some((w) => !own.has(w.toLowerCase()))) return null;
  // "Artist: Title", as some labels write it, is read as "Artist - Title".
  const colon = title.match(/^([^:]+):\s+(.+)$/);
  const parsed = parseVideoTitle(colon && sameArtist([colon[1]], song.artist) ? `${colon[1]} - ${colon[2]}` : title, channel);
  if (!parsed) return null;
  const channelArtist = artistFromChannel(channel);
  // "Artist - Title" and, now and then, "Title - Artist".
  const fits =
    (sameTitle(parsed.title, song.title) && sameArtist([parsed.artist, channelArtist], song.artist)) ||
    (sameTitle(parsed.artist, song.title) && sameArtist([parsed.title, channelArtist], song.artist));
  if (!fits) return null;
  const topic = /\s-\s*Topic$/i.test(channel);
  let score = 0;
  if (/\bofficial\b[^)\]]*\bvideo\b|\bmusic video\b|\bvideoclip\b/i.test(title)) score += 3;
  if (/vevo$/i.test(channel.replace(/\s/g, '')) || (!topic && sameArtist([channelArtist], song.artist))) score += 2;
  if (topic) score += 1;
  if (WORDS_SHOWN.test(title)) score -= 3;
  if (/\b(official )?audio\b|\bvisuali[sz]er\b/i.test(title)) score -= 1;
  return score;
}

/** The best video for the song among those that can be shown, or null. Ties go to the earlier one (YouTube's order). */
export function bestVideo(videos: readonly YouTubeVideo[], song: { title: string; artist: string }, region = 'SE'): YouTubeVideo | null {
  let best: YouTubeVideo | null = null;
  let bestScore = -Infinity;
  for (const v of videos) {
    if (unplayableReason(v, region)) continue;
    const score = videoScore(v.snippet?.title ?? '', v.snippet?.channelTitle ?? '', song);
    if (score !== null && score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

/**
 * The video shows the song's name, or its cover, the whole time, so it is
 * covered until the answer: lyric videos, and audio uploads with a still
 * picture (YouTube's "Artist - Topic" uploads, "Official Audio", visualizers),
 * whose picture is usually the cover with the names on it.
 */
export function showsTitle(video: YouTubeVideo): boolean {
  const title = video.snippet?.title ?? '';
  const channel = video.snippet?.channelTitle ?? '';
  return (
    /\s-\s*Topic$/i.test(channel) ||
    WORDS_SHOWN.test(title) ||
    /\b(official )?audio\b|\bvisuali[sz]er\b/i.test(title)
  );
}
