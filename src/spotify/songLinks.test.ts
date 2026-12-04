import { describe, expect, it } from 'vitest';
import { cleanTrackIds, parseSongLinks } from './songLinks';

const A = '4uLU6hMCjMI75M1A2tKUQC';
const B = '7GhIk7Il098yCjg4BQjzvb';

describe('parseSongLinks', () => {
  it('finds track links copied from the Spotify app, one per line', () => {
    const text = `https://open.spotify.com/track/${A}?si=abc123\nhttps://open.spotify.com/intl-sv/track/${B}\n`;
    expect(parseSongLinks(text)).toEqual({ ids: [A, B], other: 0 });
  });

  it('takes spotify: URIs and drops repeats, keeping the pasted order', () => {
    expect(parseSongLinks(`spotify:track:${B} https://open.spotify.com/track/${A} spotify:track:${B}`).ids).toEqual([B, A]);
  });

  it('counts playlist and album links, which it cannot read', () => {
    expect(parseSongLinks('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M spotify:album:1DFixLWuPkv3KT3TnV35m3')).toEqual({ ids: [], other: 2 });
  });

  it('ignores other text', () => {
    expect(parseSongLinks('hello https://example.com/track/x')).toEqual({ ids: [], other: 0 });
  });
});

describe('cleanTrackIds', () => {
  it('keeps only well-formed ids, once each', () => {
    expect(cleanTrackIds([A, A, 'bad', 42, `${B}x`, B])).toEqual([A, B]);
    expect(cleanTrackIds('nope')).toEqual([]);
  });
});
