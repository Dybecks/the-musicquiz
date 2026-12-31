import { describe, expect, it } from 'vitest';
import { CHART_2026, GREETING_SONG } from './newYear2026';

const songs = CHART_2026.flatMap((m) => m.songs);

describe('the hits of 2026', () => {
  it('has three songs for each of the twelve months', () => {
    expect(CHART_2026.map((m) => m.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(CHART_2026.every((m) => m.songs.length === 3)).toBe(true);
  });

  it('has every song once, playable on Spotify and YouTube', () => {
    const all = [...songs, GREETING_SONG];
    for (const key of ['title', 'spotifyId', 'youtubeId'] as const) expect(new Set(all.map((s) => s[key])).size).toBe(37);
    for (const s of all) {
      expect(s.spotifyId).toMatch(/^\w{22}$/);
      expect(s.youtubeId).toMatch(/^[\w-]{11}$/);
    }
  });

  it('has the most streamed first', () => {
    for (const { streams } of CHART_2026) {
      expect(streams).toHaveLength(3);
      const known = streams.filter((n) => n !== null);
      expect(known.length).toBeGreaterThan(1);
      expect(known).toEqual([...known].sort((a, b) => b - a));
    }
  });

  it("has no children's music", () => {
    expect(songs.filter((s) => /babblarna|djojj|götestam/i.test(s.artist))).toEqual([]);
  });
});
