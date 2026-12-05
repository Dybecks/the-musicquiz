import { describe, expect, it } from 'vitest';
import { CATALOG } from '../data/catalog';
import type { Song } from '../game/engine';
import { betterYear } from './yearCheck';
import type { SongFact } from './wikipedia';

const wiki = (text: string): SongFact => ({ text, about: 'song', title: 'T', url: 'https://en.wikipedia.org/wiki/T' });
const playlistSong: Song = { id: 'sp:abc', spotifyId: 'abc', title: 'Some Song', artist: 'Some Band', year: 2016 };

describe('betterYear', () => {
  it("takes the fact's year when the card's is later", async () => {
    const load = async () => wiki('"Some Song" is a song by Some Band, released in 2009.');
    expect(await betterYear(playlistSong, load)).toBe(2009);
  });
  it('keeps the card when the fact agrees or says later', async () => {
    expect(await betterYear(playlistSong, async () => wiki('"Some Song" is a song by Some Band, released in 2016.'))).toBeNull();
    expect(await betterYear(playlistSong, async () => wiki('"Some Song" is a song by Some Band, released in 2019.'))).toBeNull();
  });
  it('leaves catalogue songs alone, also under another Spotify id', async () => {
    const known = CATALOG.find((s) => s.title === "Ain't No Mountain High Enough")!;
    const load = async () => wiki(`"${known.title}" is a song by ${known.artist}, released in 1901.`);
    expect(await betterYear(known, load)).toBeNull();
    const other = { ...known, id: 'sp:other', spotifyId: 'other', artist: 'Marvin Gaye, Tammi Terrell', year: 2011 };
    expect(await betterYear(other, load)).toBeNull();
  });
});
