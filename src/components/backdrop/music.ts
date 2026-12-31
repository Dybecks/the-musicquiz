import type { DeckId } from '../../data/decks';
import type { BackdropKind } from './choice';

/**
 * The background each ready-made list and genre brings, on the TV screen, computers and phones,
 * for those who haven't picked one themselves. Null, or missing: the usual one.
 */
export const DECK_BACKDROPS: Record<DeckId, BackdropKind | null> = {
  all: null,
  classic: 'vinyl',
  swedish: 'aurora',
  melodifestivalen: 'confetti',
  eurovision: 'fireworks',
  party: 'disco',
  summer: 'bubbles',
  love: 'lava',
  movies: 'stars',
  musicals: 'confetti',
  tv: null,
  games: 'neon',
};

export const GENRE_BACKDROPS: Record<string, BackdropKind> = {
  pop: 'bubbles',
  rock: 'vinyl',
  hiphop: 'bars',
  rnb: 'lava',
  soul: 'vinyl',
  disco: 'disco',
  dance: 'neon',
  country: 'stars',
  metal: 'fireworks',
  indie: 'aurora',
  schlager: 'confetti',
  swedishpop: 'aurora',
  jazz: 'vinyl',
  reggae: 'lava',
  latin: 'confetti',
  punk: 'bars',
};

/** The background of a mix of lists or genres: the one they share, else none of its own. */
function shared(kinds: (BackdropKind | null | undefined)[]): BackdropKind | undefined {
  return kinds.every((k) => k === kinds[0]) ? kinds[0] ?? undefined : undefined;
}
export const backdropOfDecks = (decks: readonly DeckId[]) => shared(decks.map((d) => DECK_BACKDROPS[d]));
export const backdropOfGenres = (genres: readonly string[]) => shared(genres.map((g) => GENRE_BACKDROPS[g]));
