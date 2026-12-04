import { describe, expect, it } from 'vitest';
import { CATALOG } from '../data/catalog';
import { songsFromLinks } from './listening';

describe('songsFromLinks', () => {
  it('takes catalogue songs with no login and skips the rest', async () => {
    const known = CATALOG[0];
    const { songs, skipped } = await songsFromLinks([known.spotifyId!, 'zzzzzzzzzzzzzzzzzzzzzz'], false);
    expect(songs).toEqual([known]);
    expect(skipped).toBe(1);
  });
});
