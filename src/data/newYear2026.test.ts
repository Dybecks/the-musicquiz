import { describe, expect, it } from 'vitest';
import { CHART_2026, GREETING_SONG } from './newYear2026';

const songs = CHART_2026.flatMap((m) => m.songs);

describe('the hits of 2026', () => {
  it('has three songs for each of the twelve months', () => {
    expect(CHART_2026.map((m) => m.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(CHART_2026.every((m) => m.songs.length === 3)).toBe(true);
  });

  it('has three different songs a month, playable on Spotify and YouTube', () => {
    for (const m of CHART_2026) expect(new Set(m.songs.map((s) => s.title)).size).toBe(3);
    const all = [...new Set([...songs, GREETING_SONG])];
    for (const key of ['title', 'spotifyId', 'youtubeId'] as const) expect(new Set(all.map((s) => s[key])).size).toBe(all.length);
    for (const s of all) {
      expect(s.spotifyId).toMatch(/^\w{22}$/);
      expect(s.youtubeId).toMatch(/^[\w-]{11}$/);
    }
  });

  it('has the most streamed first', () => {
    for (const { month, streams } of CHART_2026) {
      const known = streams.filter((n) => n !== null);
      // January's order is from another source, without numbers.
      expect(known).toHaveLength(month === 1 ? 0 : 3);
      expect(known).toEqual([...known].sort((a, b) => b - a));
    }
  });

  it("has no children's music", () => {
    expect(songs.filter((s) => /babblarna|djojj|götestam/i.test(s.artist))).toEqual([]);
  });
});
