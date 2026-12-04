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
    for (let n = offset; n < Math.min(offset + 50, SIZE); n++) items.push({ track: track(n) });
    return { items };
  },
}));

const { dealFromPool, fetchBatch, newPlaylistPlan, songsFromLinks, startList } = await import('./listening');
const playlist = { id: 'pl', name: 'Mine', owner: 'me', image: null, tracks: SIZE };
const numberOf = (id: string) => Number(id.replace(/^sp:t/, ''));

describe('songs from playlists', () => {
  it('draws the first songs from the whole playlist, not one stretch of it', async () => {
    requests.length = 0;
    const { songs, plan } = await startList(newPlaylistPlan([playlist]), undefined, 12);
    expect(songs).toHaveLength(12);
    // All four pages were read into the pool before any song was picked.
    expect(requests).toHaveLength(4);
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

describe('songsFromLinks', () => {
  it('takes catalogue songs with no login and skips the rest', async () => {
    const known = CATALOG[0];
    const { songs, skipped } = await songsFromLinks([known.spotifyId!, 'zzzzzzzzzzzzzzzzzzzzzz'], false);
    expect(songs).toEqual([known]);
    expect(skipped).toBe(1);
  });
});
