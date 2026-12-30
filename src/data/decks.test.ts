import { describe, expect, it } from 'vitest';
import { CATALOG } from './catalog';
import { BUILT_IN, chooseSongs, normalizeDecks, parseSavedDecks, toggleDeck } from './decks';
import { mergeSongs, songKey } from '../spotify/personalDeck';

const { classic: DEFAULT_SONGS, movies: MOVIE_SONGS, tv: TV_SONGS, musicals, games } = BUILT_IN;
const soundtracks = { movies: MOVIE_SONGS, tv: TV_SONGS, musicals, games };
const themes = { swedish: BUILT_IN.swedish, melodifestivalen: BUILT_IN.melodifestivalen, eurovision: BUILT_IN.eurovision, party: BUILT_IN.party, summer: BUILT_IN.summer, love: BUILT_IN.love };

describe('theme decks', () => {
  for (const [name, songs] of Object.entries(themes)) {
    describe(name, () => {
      it('has at least 30 songs', () => expect(songs.length).toBeGreaterThanOrEqual(30));
      it('is ordered by year and has no repeats', () => {
        const years = songs.map((s) => s.year);
        expect(years).toEqual([...years].sort((a, b) => a - b));
        expect(new Set(songs.map((s) => s.id)).size).toBe(songs.length);
      });
      it('is not mostly the classic deck', () => {
        const classic = new Set(DEFAULT_SONGS.map((s) => s.id));
        expect(songs.filter((s) => classic.has(s.id)).length).toBeLessThan(songs.length / 2);
      });
    });
  }
});

describe('contest winner decks', () => {
  const count = (songs: { year: number }[], year: number) => songs.filter((s) => s.year === year).length;

  it('has one Melodifestivalen winner for every year it was held', () => {
    for (let year = 1959; year <= 2026; year++) {
      expect(count(BUILT_IN.melodifestivalen, year), String(year)).toBe([1964, 1970, 1976].includes(year) ? 0 : 1);
    }
  });

  it('has every Eurovision winner: four in 1969, none in 2020, and 2001 is not on Spotify', () => {
    for (let year = 1956; year <= 2026; year++) {
      expect(count(BUILT_IN.eurovision, year), String(year)).toBe(year === 1969 ? 4 : [2001, 2020].includes(year) ? 0 : 1);
    }
  });
});

describe('soundtrack decks', () => {
  for (const [name, songs] of Object.entries(soundtracks)) {
    describe(name, () => {
      it('has at least 30 songs', () => expect(songs.length).toBeGreaterThanOrEqual(30));
      it('says where every song is from, with a plausible year', () => {
        for (const s of songs) {
          expect(s.from, s.title).toBeTruthy();
          expect(s.year, s.title).toBeGreaterThanOrEqual(1930);
          expect(s.year, s.title).toBeLessThanOrEqual(new Date().getFullYear());
        }
      });
      it('is ordered by year and has no repeats', () => {
        const years = songs.map((s) => s.year);
        expect(years).toEqual([...years].sort((a, b) => a - b));
        expect(new Set(songs.map((s) => songKey(s.title, s.artist))).size).toBe(songs.length);
        expect(new Set(songs.map((s) => s.id)).size).toBe(songs.length);
      });
    });
  }

  it('do not repeat the classic deck or each other', () => {
    const all = [DEFAULT_SONGS, ...Object.values(soundtracks)];
    expect(mergeSongs(...all)).toHaveLength(all.reduce((n, l) => n + l.length, 0));
  });
});

describe('deck choice', () => {
  it('reads choices saved by earlier versions', () => {
    expect(parseSavedDecks('mix')).toEqual(['classic']);
    expect(parseSavedDecks('mine')).toEqual(['classic']);
    expect(parseSavedDecks('["mine","tv"]')).toEqual(['tv']);
    expect(parseSavedDecks(null)).toEqual(['classic']);
    expect(parseSavedDecks('["tv","movies","nope"]')).toEqual(['movies', 'tv']);
    expect(normalizeDecks([])).toEqual(['classic']);
  });

  it('plays every song in the game, once each', () => {
    const songs = chooseSongs({ decks: ['all'], mode: 'embed', loggedIn: false });
    expect(songs).toHaveLength(CATALOG.length);
    expect(normalizeDecks(['tv', 'all'])).toEqual(['all']);
  });

  it('switches between everything and single decks, and keeps at least one', () => {
    expect(toggleDeck(['movies', 'tv'], 'all')).toEqual(['all']);
    expect(toggleDeck(['all'], 'tv')).toEqual(['tv']);
    expect(toggleDeck(['all'], 'all')).toEqual(['all']);
    expect(toggleDeck(['tv'], 'movies')).toEqual(['movies', 'tv']);
    expect(toggleDeck(['movies', 'tv'], 'tv')).toEqual(['movies']);
    expect(toggleDeck(['tv'], 'tv')).toEqual(['tv']);
  });

  it('combines decks', () => {
    const songs = chooseSongs({ decks: ['movies', 'tv'], mode: 'premium', loggedIn: true });
    expect(songs).toHaveLength(MOVIE_SONGS.length + TV_SONGS.length);
  });

  it('says which of the chosen decks each song is in, so they take turns instead of the genres', () => {
    const songs = chooseSongs({ decks: ['swedish', 'melodifestivalen'], mode: 'embed', loggedIn: false });
    expect(songs.every((s) => s.lists?.length && !s.genres)).toBe(true);
    for (const id of ['swedish', 'melodifestivalen'] as const) expect(songs.filter((s) => s.lists!.includes(id)), id).toHaveLength(BUILT_IN[id].length);
    expect(chooseSongs({ decks: ['all'], mode: 'embed', loggedIn: false }).some((s) => s.lists)).toBe(false);
  });

  it('only keeps songs with a saved video for YouTube', () => {
    const songs = chooseSongs({ decks: ['classic'], mode: 'youtube', loggedIn: false });
    expect(songs.length).toBeGreaterThanOrEqual(100);
    expect(songs.map((s) => s.id)).toEqual(DEFAULT_SONGS.filter((s) => s.youtubeId).map((s) => s.id));
  });

  it('only keeps songs with a Spotify id for the hidden player without login', () => {
    const songs = chooseSongs({ decks: ['classic', 'games'], mode: 'embed', loggedIn: false });
    expect(songs).toHaveLength(DEFAULT_SONGS.length + BUILT_IN.games.length);
    expect(songs.every((s) => s.spotifyId)).toBe(true);
    expect(songs.slice(0, DEFAULT_SONGS.length).map((s) => s.id)).toEqual(DEFAULT_SONGS.map((s) => s.id));
  });
});
