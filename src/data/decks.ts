import type { Song } from '../game/engine';
import type { PlaybackKind } from '../spotify/playback';
import { mergeById } from '../spotify/listening';
import { mergeSongs } from '../spotify/personalDeck';
import { catalogSongs, deckFromCatalog, type BuiltInDeckId } from './catalog';
import { msg } from '../i18n';

/** The ready-made decks a game can be played with. Any combination can be chosen. */
export type DeckId = BuiltInDeckId;

export interface DeckInfo {
  id: DeckId;
  readonly title: string;
  readonly detail: string;
}

/** The decks, in order. Titles and details are in the current language (src/i18n). */
export const DECKS: DeckInfo[] = (
  ['classic', 'swedish', 'melodifestivalen', 'eurovision', 'party', 'summer', 'love', 'movies', 'musicals', 'tv', 'games'] as const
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

/** Keeps known ids, in the order of DECKS, and falls back to the classic deck. */
export function normalizeDecks(ids: readonly string[]): DeckId[] {
  const out = ALL_IDS.filter((id) => ids.includes(id));
  return out.length ? out : ['classic'];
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
  return BUILT_IN[id];
}

/**
 * Without a login, the hidden player can only play songs with a known Spotify
 * id. Every other combination can look songs up by search.
 */
export function playableSongs(songs: readonly Song[], mode: PlaybackKind, loggedIn: boolean): Song[] {
  return mode === 'embed' && !loggedIn ? songs.filter((s) => s.spotifyId) : songs.slice();
}

export interface DeckOptions {
  decks: readonly DeckId[];
  mode: PlaybackKind;
  loggedIn: boolean;
}

/** All playable songs from the chosen decks, without duplicates. */
export function chooseSongs({ decks, mode, loggedIn }: DeckOptions): Song[] {
  return mergeSongs(...decks.map((id) => playableSongs(deckSongs(id), mode, loggedIn)));
}

/**
 * A genre list: every song in the game's catalogue (src/data/catalog) tagged
 * with one of the genres, from those years. They all have a Spotify id, so
 * building the list and playing it costs no Spotify requests.
 */
export function genreSongs(genreIds: readonly string[], from: number, to: number): Song[] {
  return mergeById(catalogSongs(genreIds, Math.min(from, to), Math.max(from, to)));
}
