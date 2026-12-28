import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playsFrom, saveVideos, savedVideos, showsVideos, soundOf } from './sound';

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
