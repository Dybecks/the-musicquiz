/**
 * How often the catalogue's songs have been played, for the streaming duel (src/game/duel.ts).
 * Made by `npm run song-plays` (scripts/song-plays.ts). Loads only when that mode is chosen.
 */
import { songKeyOf, type Song } from '../game/engine';
import type { CountedSong, Measure } from '../game/duel';
import { CATALOG } from './catalog';
import PLAYS from './catalog/plays.json';

interface Plays {
  /** The day the numbers were fetched. */
  asOf: string;
  /** Spotify track id → streams. */
  spotify: Record<string, number>;
  /** YouTube video id → views. */
  youtube: Record<string, number>;
}

const plays = PLAYS as Plays;
export const PLAYS_AS_OF = plays.asOf;

/** The catalogue's songs by title and artist: a playlist can hold another release of the same song. */
const BY_KEY = new Map(CATALOG.map((s) => [songKeyOf(s), s]));

function playsOf(song: Song, measure: Measure): number | undefined {
  const known = BY_KEY.get(songKeyOf(song));
  if (measure === 'spotify') return plays.spotify[song.spotifyId ?? ''] ?? plays.spotify[known?.spotifyId ?? ''];
  return plays.youtube[song.youtubeId ?? ''] ?? plays.youtube[known?.youtubeId ?? ''];
}

/** The songs whose numbers are known, with them. */
export const countedSongs = (songs: readonly Song[], measure: Measure): CountedSong[] =>
  songs.flatMap((song) => {
    const n = playsOf(song, measure);
    return n ? [{ ...song, plays: n }] : [];
  });
