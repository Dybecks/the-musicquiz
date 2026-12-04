export interface SearchGenre {
  id: string;
}

/**
 * Genres the host can build a list from ("By genre"). Labels live in
 * src/i18n (searchGenres); SEARCH_GENRES in src/spotify/listening.ts adds them.
 */
export const SEARCH_GENRE_DEFS: SearchGenre[] = [
  { id: 'pop' },
  { id: 'rock' },
  { id: 'hiphop' },
  { id: 'rnb' },
  { id: 'soul' },
  { id: 'disco' },
  { id: 'dance' },
  { id: 'country' },
  { id: 'metal' },
  { id: 'indie' },
  { id: 'schlager' },
  { id: 'swedishpop' },
  { id: 'jazz' },
  { id: 'reggae' },
  { id: 'latin' },
  { id: 'punk' },
];
