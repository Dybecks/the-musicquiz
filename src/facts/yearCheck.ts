import type { Song } from '../game/engine';
import { getLang } from '../i18n';
import { loadFact } from './index';
import { statedYear } from './wikipedia';

/**
 * A second opinion on the year of a song from a playlist, a pasted link or a
 * YouTube list. Those years come from the release Spotify (or MusicBrainz)
 * has, and a label sometimes dates a whole old album by the day it was put
 * on Spotify again. The fun fact is the song's Wikipedia article, so when it
 * says the song came out earlier than the card does, the card was wrong (and
 * the reveal would contradict itself): this gives the fact's year.
 *
 * Catalogue songs are left alone: their years were checked by hand. Only an
 * earlier year is taken; a later one is more likely a cover's or a reissue's.
 * The fact is the one the reveal shows (loadFact caches it), so no extra
 * requests are made for it.
 */
export async function betterYear(song: Song, load: typeof loadFact = loadFact): Promise<number | null> {
  if (!song.id.startsWith('sp:') && !song.id.startsWith('yt:')) return null;
  const { catalogYear } = await import('../data/catalogYears');
  if (catalogYear(song.spotifyId ?? '', song.title, song.artist) !== undefined) return null;
  const fact = await load(song);
  if (!fact) return null;
  const year = statedYear(fact, song.artist, getLang());
  return year !== null && year < song.year ? year : null;
}
