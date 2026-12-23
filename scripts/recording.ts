/**
 * Tells a song's original recording from a remix, a cover or a new recording
 * by what Spotify says about a track. No network calls here, so the rules are
 * easy to test.
 */
import { normalizeKey, type SpotifyTrack } from '../src/spotify/personalDeck';

type TrackInfo = Pick<SpotifyTrack, 'name' | 'artists' | 'album'>;

// Versions of a song that aren't the song as people know it.
const NOT_ORIGINAL =
  /\b(karaoke|instrumental|tribute|revival|cover|remix|re-?mix|re-?record(ed|ing)|new (studio )?recording|acoustic|sped up|slowed|8-?bit|lullaby|piano version|made famous|in the style of)\b|\(live\b|\s-\s.*\blive\b|\blive (at|from|in)\b/i;

/** Whether the track, its album or its artists say it isn't the original ("Ben Liebrand Remix", "Abba Revival Band"). */
export function isOtherVersion(song: { title: string; artist: string }, track: TrackInfo): boolean {
  if (NOT_ORIGINAL.test(`${song.title} ${song.artist}`)) return false;
  return NOT_ORIGINAL.test(`${track.name} ${track.album.name ?? ''}`) || track.artists.some((a) => NOT_ORIGINAL.test(a.name));
}

/**
 * Whether the track credits someone the song doesn't. Covers and remixes often
 * name the original artist first and the ones who really play after: "Tutti
 * Frutti" by Little Richard, The Brains, Danny B. Harvey. A guest named in the
 * track's own title ("feat. X") is part of the song.
 */
export function hasOtherPerformers(song: { artist: string }, track: TrackInfo): boolean {
  const credited = normalizeKey(song.artist);
  const title = normalizeKey(track.name);
  return track.artists.some((a) => {
    const name = normalizeKey(a.name);
    return !!name && !credited.includes(name) && !name.includes(credited) && !title.includes(name);
  });
}
