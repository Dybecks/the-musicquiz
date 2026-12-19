import { describe, expect, it } from 'vitest';
import type { Playback, PlaybackKind } from '../spotify/playback';
import type { Song } from '../game/engine';
import { withVideos } from './tvPlayback';

function fake(kind: PlaybackKind, fails = false) {
  const calls: string[] = [];
  let state: (playing: boolean) => void = () => {};
  const p: Playback = {
    kind,
    prepare: async (song) => {
      calls.push(`prepare ${song.id}`);
      if (fails) throw new Error('gone');
    },
    play: async () => {
      calls.push('play');
      state(true);
    },
    pause: async () => void calls.push('pause'),
    stop: async () => void calls.push('stop'),
    seek: async (ms) => void calls.push(`seek ${ms}`),
    onStateChange: (cb) => (state = cb),
    onProgress: () => {},
    destroy: () => void calls.push('destroy'),
  };
  return { p, calls };
}

const song = (id: string, youtubeId?: string): Song => ({ id, title: id, artist: 'A', year: 2000, ...(youtubeId ? { youtubeId } : {}) });

describe('the TV screen player', () => {
  it('plays songs with a video as the video, and the rest as usual', async () => {
    const base = fake('embed');
    const video = fake('youtube');
    const tv = withVideos(base.p, video.p);
    const heard: boolean[] = [];
    tv.onStateChange((playing) => heard.push(playing));

    await tv.prepare(song('a', 'abcdefghijk'));
    expect(tv.kind).toBe('youtube');
    await tv.play();
    expect(video.calls).toContain('play');
    expect(base.calls).not.toContain('play');
    expect(heard).toEqual([true]);

    await tv.prepare(song('b'));
    expect(tv.kind).toBe('embed');
    expect(video.calls).toContain('stop');
    await tv.play();
    expect(base.calls).toEqual(['stop', 'prepare b', 'play']);
  });

  it('falls back to the usual player when the video cannot be played', async () => {
    const base = fake('premium');
    const video = fake('youtube', true);
    const tv = withVideos(base.p, video.p);
    await tv.prepare(song('a', 'abcdefghijk'));
    expect(tv.kind).toBe('premium');
    expect(base.calls).toContain('prepare a');
  });
});
