import { describe, expect, it, vi } from 'vitest';
import { CATALOG } from '../data/catalog';
import type { PoolTrack } from './listening';

/** A fake playlist of `size` tracks, track n released in 1960 + n % 60. */
const SIZE = 200;
const track = (n: number, album = 'Album'): PoolTrack => ({
  id: `t${n}`,
  name: `Song ${n}`,
  artists: [{ id: `a${n}`, name: `Artist ${n}` }],
  album: { name: album, album_type: 'album', release_date: String(1960 + (n % 60)) },
});

const requests: string[] = [];
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  spotifyGet: async (path: string) => {
    requests.push(path);
    const offset = Number(new URLSearchParams(path.split('?')[1]).get('offset'));
    const items = [];
    for (let n = offset; n < Math.min(offset + 50, SIZE); n++) items.push({ item: track(n) });
    return { items };
  },
}));

const { dealFromPool, fetchBatch, newPlaylistPlan, songsFromLinks, spreadPick, startList } = await import('./listening');
const playlist = { id: 'pl', name: 'Mine', owner: 'me', image: null, tracks: SIZE };
const numberOf = (id: string) => Number(id.replace(/^sp:t/, ''));

describe('songs from playlists', () => {
  it('draws the first songs from the whole playlist, not one stretch of it', async () => {
    requests.length = 0;
    const { songs, plan } = await startList(newPlaylistPlan([playlist]), undefined, 12);
    expect(songs).toHaveLength(12);
    // All four pages were read into the pool before any song was picked.
    expect(requests).toHaveLength(4);
    expect(requests.every((r) => r.startsWith('/playlists/pl/items?'))).toBe(true);
    const pages = new Set(songs.map((s) => Math.floor(numberOf(s.id) / 50)));
    expect(pages.size).toBeGreaterThan(1);
    expect(plan?.pool).toHaveLength(SIZE - 12);
  });

  it('deals every track exactly once, without reading pages again', async () => {
    requests.length = 0;
    let { songs, plan } = await startList(newPlaylistPlan([playlist]), undefined, 12);
    const all = [...songs];
    while (plan) {
      ({ songs, plan } = await fetchBatch(plan));
      all.push(...songs);
    }
    expect(requests).toHaveLength(4);
    expect(new Set(all.map((s) => s.id)).size).toBe(SIZE);
    expect(all).toHaveLength(SIZE);
  });

  it('shuffles uniformly: every track is about as likely to come first', async () => {
    const pool = Array.from({ length: 10 }, (_, n) => track(n));
    const firsts = new Array(10).fill(0);
    const runs = 5000;
    for (let i = 0; i < runs; i++) {
      const { songs } = await dealFromPool(pool, 1, {}, async () => null);
      firsts[numberOf(songs[0].id)]++;
    }
    for (const count of firsts) expect(Math.abs(count - runs / 10)).toBeLessThan(runs / 10 / 3);
  });

  it('keeps reissues past the year-check budget in the pool for later', async () => {
    const pool = Array.from({ length: 6 }, (_, n) => track(n, 'Greatest Hits (Remastered)'));
    const checked: string[] = [];
    const { songs, rest } = await dealFromPool(pool, 6, {}, async (t) => (checked.push(t.id), 1970), 2);
    expect(checked).toHaveLength(2);
    expect(songs).toHaveLength(2);
    expect(rest).toHaveLength(4);
  });
});

describe('a wide range of years', () => {
  it('spreads the songs over the decades, however few songs a decade has', async () => {
    // 5 songs from the 1990s, 95 from the 2000s.
    const pool = Array.from({ length: 100 }, (_, n) => ({
      ...track(n),
      album: { name: 'Album', album_type: 'album', release_date: String(n < 5 ? 1995 : 2005) },
    }));
    let nineties = 0;
    for (let i = 0; i < 200; i++) {
      const { songs, rest } = await dealFromPool(pool, 10, {}, async () => null);
      expect(songs).toHaveLength(10);
      expect(rest).toHaveLength(90);
      nineties += songs.filter((s) => s.year < 2000).length;
    }
    // A plain random pick would give about 0.5 per deal.
    expect(nineties / 200).toBeGreaterThan(3);
  });

  it('picks evenly until a decade runs out, and leaves the rest', () => {
    const dated = [1975, 1985, 1985, 1995, 1995, 1995, 1995, 1995].map((year) => ({ year }));
    // A fixed sequence, so the random decade choice can't make this flaky.
    let n = 0;
    const rng = () => (n++ % 3) / 3;
    const { picked, left } = spreadPick(dated, 6, rng);
    expect(new Set(picked.map((d) => Math.floor(d.year / 10))).size).toBe(3);
    expect(picked.length + left.length).toBe(dated.length);
  });

  it('dates a reissue of a catalogue song without a search', async () => {
    const known = CATALOG.find((s) => s.year < 1990)!;
    const reissue: PoolTrack = {
      id: 'reissue',
      name: `${known.title} - 2011 Remaster`,
      artists: [{ id: 'x', name: known.artist }],
      album: { name: 'Greatest Hits', album_type: 'compilation', release_date: '2011' },
    };
    const { songs } = await dealFromPool([reissue], 1, {}, async () => {
      throw new Error('no search expected');
    }, 0);
    expect(songs.map((s) => s.year)).toEqual([known.year]);
  });

  it('reads a page of every playlist before a second page of any', async () => {
    requests.length = 0;
    const small = { ...playlist, id: 'small', tracks: 40 };
    await startList(newPlaylistPlan([{ ...playlist, tracks: 2000 }, small]), undefined, 12);
    expect(requests.slice(0, 2).some((r) => r.includes('/small/'))).toBe(true);
  });
});

describe('songsFromLinks', () => {
  it('takes catalogue songs with no login and skips the rest', async () => {
    const known = CATALOG[0];
    const { songs, skipped } = await songsFromLinks([known.spotifyId!, 'zzzzzzzzzzzzzzzzzzzzzz'], false);
    expect(songs).toEqual([known]);
    expect(skipped).toBe(1);
  });
});
