/**
 * The song catalogue: every song the game knows, one row each, in
 * src/data/catalog/songs.json. A row has the song's Spotify track id, title,
 * artist, original release year (single or album, whichever came first),
 * genres (the "By genre" ids in searchGenres.ts) and, for soundtracks, the
 * film, show, game or musical it is from.
 *
 * The ready-made decks (src/data/catalog/decks.json) are lists of Spotify ids
 * from the catalogue. "By genre" picks straight from the whole catalogue.
 *
 * To add songs: put them in scripts/candidates.json and run
 * `npm run spotify-data` (scripts/spotify-precompute.ts). Only songs it finds
 * a Spotify id for are moved into the catalogue.
 */
import type { Song } from '../game/engine';
import SONGS from './catalog/songs.json';
import DECK_IDS from './catalog/decks.json';

export interface CatalogRow {
  /** Spotify track id. Every song in the catalogue has one. */
  id: string;
  title: string;
  artist: string;
  year: number;
  /** "By genre" ids (SEARCH_GENRE_DEFS). */
  genres: string[];
  /** The film, show, game or musical the song is from. */
  from?: string;
  /** Its YouTube music video, found by `npm run youtube-data`. */
  youtube?: string;
  /** The video shows the title or the cover the whole time (see showsTitle in src/youtube/musicVideo.ts). */
  youtubeShowsTitle?: true;
}

export type BuiltInDeckId = 'classic' | 'swedish' | 'melodifestivalen' | 'eurovision' | 'party' | 'summer' | 'love' | 'movies' | 'musicals' | 'tv' | 'games';

export const CATALOG_ROWS = SONGS as CatalogRow[];
export const DECK_LISTS = DECK_IDS as Record<BuiltInDeckId, string[]>;

function toSong(row: CatalogRow & { id: string }): Song {
  return {
    id: `sp:${row.id}`,
    title: row.title,
    artist: row.artist,
    year: row.year,
    spotifyId: row.id,
    ...(row.from ? { from: row.from } : {}),
    ...(row.genres.length ? { genres: row.genres } : {}),
    // Its music video (see docs/song-catalogue.md).
    ...(row.youtube ? { youtubeId: row.youtube } : {}),
    ...(row.youtube && row.youtubeShowsTitle ? { youtubeShowsTitle: true } : {}),
  };
}

const playable = CATALOG_ROWS.filter((r): r is CatalogRow & { id: string } => !!r.id);
const BY_ID = new Map(playable.map((r) => [r.id, toSong(r)]));

/** Every song in the catalogue that can be played (has a Spotify id). */
export const CATALOG: Song[] = [...BY_ID.values()];

/** The songs of a ready-made deck, in the deck's order. */
export function deckFromCatalog(id: BuiltInDeckId): Song[] {
  return DECK_LISTS[id].map((sid) => BY_ID.get(sid)).filter((s): s is Song => !!s);
}

/**
 * Catalogue songs in any of these genres ("By genre" ids) from these years.
 * They keep only the chosen genres, so those are the ones that take turns.
 */
export function catalogSongs(genreIds: readonly string[], from: number, to: number): Song[] {
  return playable
    .filter((r) => r.year >= from && r.year <= to && r.genres.some((g) => genreIds.includes(g)))
    .map((r) => ({ ...BY_ID.get(r.id)!, genres: r.genres.filter((g) => genreIds.includes(g)) }));
}

/** The catalogue song with this Spotify track id, if there is one. */
export function catalogSong(spotifyId: string): Song | undefined {
  return BY_ID.get(spotifyId);
}
