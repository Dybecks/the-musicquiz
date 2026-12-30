import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame, type Song } from '../game/engine';
import { playsFrom, saveVideos, savedVideos, showsVideos, skipToPlayable, soundOf } from './sound';

describe('where the music comes from', () => {
  let store: Record<string, string>;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows videos on the TV screen only, until the host chooses', () => {
    expect(savedVideos()).toBeNull();
    expect(showsVideos(null, true)).toBe(true);
    expect(showsVideos(null, false)).toBe(false);
  });

  it('keeps the choice on both screens', () => {
    saveVideos('off');
    expect(showsVideos(savedVideos(), true)).toBe(false);
    saveVideos('on');
    expect(showsVideos(savedVideos(), false)).toBe(true);
  });

  it('reads the older setting, where "off" was never about the TV screen', () => {
    store['mq.videos'] = 'on';
    expect(savedVideos()).toBe('on');
    store['mq.videos'] = 'off';
    expect(savedVideos()).toBeNull();
  });

  it('names the source from the player and the videos', () => {
    expect(soundOf('premium', false)).toBe('spotify');
    expect(soundOf('embed', false)).toBe('spotify');
    expect(soundOf('youtube', false)).toBe('youtube');
    expect(soundOf('premium', true)).toBe('video');
  });

  it('knows which songs each source can play', () => {
    expect(playsFrom('spotify', { spotifyId: 'x' }, false)).toBe(true);
    expect(playsFrom('spotify', { youtubeId: 'x' }, false)).toBe(false);
    expect(playsFrom('spotify', { youtubeId: 'x' }, true)).toBe(true);
    expect(playsFrom('youtube', { spotifyId: 'x' }, true)).toBe(false);
    expect(playsFrom('video', { youtubeId: 'x' }, false)).toBe(true);
  });
});

describe('skipping songs that cannot be played', () => {
  const song = (i: number, video: boolean): Song => ({ id: `s${i}`, title: `T${i}`, artist: `A${i}`, year: 1950 + i, ...(video ? { youtubeId: `v${i}` } : {}) });
  const game = (deck: Song[]) => ({ ...createGame({ playerNames: ['A'], targetCards: 5, songs: [song(90, true), song(91, true)] }), deck });
  const hasVideo = (s: Song) => !!s.youtubeId;

  it('goes straight to the next one that can', () => {
    const next = skipToPlayable(game([...Array.from({ length: 60 }, (_, i) => song(i, false)), song(60, true), song(61, false)]), hasVideo);
    expect(next.current?.id).toBe('s60');
    expect(next.deck.map((s) => s.id)).toEqual(['s61']);
  });

  it('skips only one when none of the rest can', () => {
    const next = skipToPlayable(game([song(0, false), song(1, false)]), hasVideo);
    expect(next.current?.id).toBe('s0');
  });
});
