/**
 * Song links pasted instead of logging in. Since March 2026 Spotify only lets
 * apps in development mode read the songs of playlists the logged-in person
 * owns, so a playlist link can't be read. Links to single songs can: copied
 * from the Spotify app (select songs in a playlist and copy, or Share → Copy
 * song link), one per line. No network calls here.
 */

/** At most this many links are taken from one paste. */
export const MAX_LINKS = 200;

export interface ParsedLinks {
  /** Spotify track ids, in the order pasted, without repeats. */
  ids: string[];
  /** Links to playlists, albums or artists, which can't be read without their owner's login. */
  other: number;
}

const ID = '([A-Za-z0-9]{22})';
// https://open.spotify.com/track/ID, also /intl-sv/track/ID and ?si=…
const TRACK_URL = new RegExp(`open\\.spotify\\.com/(?:intl-[a-z-]+/)?(?:embed/)?track/${ID}`, 'g');
const TRACK_URI = new RegExp(`spotify:track:${ID}`, 'g');
const OTHER = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(?:playlist|album|artist)\/|spotify:(?:playlist|album|artist):/g;

export function parseSongLinks(text: string): ParsedLinks {
  const found: { at: number; id: string }[] = [];
  for (const re of [TRACK_URL, TRACK_URI]) for (const m of text.matchAll(re)) found.push({ at: m.index ?? 0, id: m[1] });
  const ids = [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.id))].slice(0, MAX_LINKS);
  return { ids, other: [...text.matchAll(OTHER)].length };
}

/** Only well-formed track ids from a phone are used. */
export function cleanTrackIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const ids = input.filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id));
  return [...new Set(ids)].slice(0, MAX_LINKS);
}
