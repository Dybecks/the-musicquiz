/**
 * Looks single songs up in the catalogue: the song itself, or its original
 * year. Imported with `import()` by the code that needs it, since it brings
 * the whole catalogue with it (see "What loads when" in README.md).
 */
import { songKey } from '../spotify/personalDeck';
import { CATALOG, catalogSong } from './catalog';

export { catalogSong };

/** Original years of catalogue songs, by title and artist: known without a search. */
let years: Map<string, number> | null = null;
/**
 * Keyed by title and first artist on both sides: the catalogue writes
 * "Marvin Gaye & Tammi Terrell" where Spotify lists two artists.
 */
export function catalogYear(id: string, title: string, artist: string): number | undefined {
  if (!years) {
    years = new Map();
    for (const s of CATALOG) {
      const key = songKey(s.title, s.artist);
      years.set(key, Math.min(s.year, years.get(key) ?? Infinity));
    }
  }
  return catalogSong(id)?.year ?? years.get(songKey(title, artist));
}
