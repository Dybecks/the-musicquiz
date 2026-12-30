import type { Song } from '../game/engine';
import type { PlaybackKind } from '../spotify/playback';
import { mergeById } from '../spotify/listening';
import { mergeSongs } from '../spotify/personalDeck';
import { CATALOG, catalogSongs, deckFromCatalog, type BuiltInDeckId } from './catalog';
import { msg } from '../i18n';

/** The ready-made decks a game can be played with. Any combination can be chosen, or 'all': every song in the game. */
export type DeckId = BuiltInDeckId | 'all';

export interface DeckInfo {
  id: DeckId;
  readonly title: string;
  readonly detail: string;
}

/** The decks, in order. Titles and details are in the current language (src/i18n). */
export const DECKS: DeckInfo[] = (
  ['all', 'classic', 'swedish', 'melodifestivalen', 'eurovision', 'party', 'summer', 'love', 'movies', 'musicals', 'tv', 'games'] as const
).map((id) => ({
  id,
  get title() {
    return msg().decks[id].title;
  },
  get detail() {
    return msg().decks[id].detail;
  },
}));

/** The ready-made decks: lists of songs from the catalogue (src/data/catalog). */
export const BUILT_IN: Record<BuiltInDeckId, Song[]> = {
  classic: deckFromCatalog('classic'),
  swedish: deckFromCatalog('swedish'),
  melodifestivalen: deckFromCatalog('melodifestivalen'),
  eurovision: deckFromCatalog('eurovision'),
  party: deckFromCatalog('party'),
  summer: deckFromCatalog('summer'),
  love: deckFromCatalog('love'),
  movies: deckFromCatalog('movies'),
  musicals: deckFromCatalog('musicals'),
  tv: deckFromCatalog('tv'),
  games: deckFromCatalog('games'),
};

const ALL_IDS = DECKS.map((d) => d.id);

/** Keeps known ids, in the order of DECKS, and falls back to the classic deck. 'all' has every other deck in it, so it stands alone. */
export function normalizeDecks(ids: readonly string[]): DeckId[] {
  if (ids.includes('all')) return ['all'];
  const out = ALL_IDS.filter((id) => ids.includes(id));
  return out.length ? out : ['classic'];
}

/** Ticks or unticks a deck. 'all' replaces the others, and any other deck replaces 'all'. At least one stays ticked. */
export function toggleDeck(decks: readonly DeckId[], id: DeckId): DeckId[] {
  if (id === 'all') return ['all'];
  if (!decks.includes(id)) return normalizeDecks([...decks.filter((d) => d !== 'all'), id]);
  const rest = decks.filter((d) => d !== id);
  return rest.length ? rest : [...decks];
}

/** Reads a saved choice. Earlier versions saved a single value, or the removed "My Spotify music" deck: both fall back. */
export function parseSavedDecks(saved: string | null): DeckId[] {
  try {
    const parsed = JSON.parse(saved ?? 'null');
    if (Array.isArray(parsed)) return normalizeDecks(parsed);
  } catch {
    /* ignore */
  }
  return ['classic'];
}

export function deckSongs(id: DeckId): Song[] {
  return id === 'all' ? CATALOG : BUILT_IN[id];
}

/**
 * YouTube play needs the song's saved video, so it asks YouTube nothing and
 * needs no API key. Without a login, the hidden player can only play songs with
 * a known Spotify id. Every other combination can look songs up by search.
 */
export function playableSongs(songs: readonly Song[], mode: PlaybackKind, loggedIn: boolean): Song[] {
  if (mode === 'youtube') return songs.filter((s) => s.youtubeId);
  return mode === 'embed' && !loggedIn ? songs.filter((s) => s.spotifyId) : songs.slice();
}

export interface DeckOptions {
  decks: readonly DeckId[];
  mode: PlaybackKind;
  loggedIn: boolean;
}

/**
 * All playable songs from the chosen decks, without duplicates. They say which
 * of the decks they are in, so the decks take turns in the game. With every
 * song in the game ('all') the genres do instead.
 */
export function chooseSongs({ decks, mode, loggedIn }: DeckOptions): Song[] {
  const songs = mergeSongs(...decks.map((id) => playableSongs(deckSongs(id), mode, loggedIn)));
  if (decks.includes('all')) return songs;
  const ids = decks.map((id) => ({ id, songs: new Set(deckSongs(id).map((s) => s.id)) }));
  return songs.map(({ genres: _, ...song }) => ({ ...song, lists: ids.filter((d) => d.songs.has(song.id)).map((d) => d.id) }));
}

/**
 * A genre list: every song in the game's catalogue (src/data/catalog) tagged
 * with one of the genres, from those years. They all have a Spotify id, so
 * building the list and playing it costs no Spotify requests.
 */
export function genreSongs(genreIds: readonly string[], from: number, to: number): Song[] {
  return mergeById(catalogSongs(genreIds, Math.min(from, to), Math.max(from, to)));
}
