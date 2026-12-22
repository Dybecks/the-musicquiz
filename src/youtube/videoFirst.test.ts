import { describe, expect, it, vi } from 'vitest';
import type { Song } from '../game/engine';
import { SongNotFoundError, type Playback } from '../spotify/playback';
import { videoFirst } from './videoFirst';

function fake(kind: Playback['kind'], fail?: Error) {
  let state: (playing: boolean) => void = () => {};
  const p = {
    kind,
    prepare: vi.fn(async () => {
      if (fail) throw fail;
    }),
    play: vi.fn(async () => {}),
    pause: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    seek: vi.fn(async () => {}),
    onStateChange: (cb: (playing: boolean) => void) => {
      state = cb;
    },
    onProgress: () => {},
    setVolume: kind === 'youtube' ? vi.fn() : undefined,
    destroy: vi.fn(),
    emit: (playing: boolean) => state(playing),
  };
  return p;
}

const withVideo: Song = { id: 'a', title: 'A', artist: 'X', year: 1990, youtubeId: 'abcdefghijk' };
const without: Song = { id: 'b', title: 'B', artist: 'Y', year: 1991 };

describe('videoFirst', () => {
  it('plays a song with a video as the video, and others the usual way', async () => {
    const video = fake('youtube');
    const usual = fake('embed');
    const p = videoFirst(video, usual);
    await p.prepare(withVideo);
    expect(p.video).toBe(true);
    expect(p.kind).toBe('youtube');
    await p.play();
    expect(video.play).toHaveBeenCalled();
    expect(p.setVolume).toBeTypeOf('function');

    await p.prepare(without);
    expect(video.pause).toHaveBeenCalled();
    expect(p.video).toBe(false);
    expect(p.kind).toBe('embed');
    expect(p.setVolume).toBeUndefined();
    await p.play();
    expect(usual.play).toHaveBeenCalled();
  });

  it('falls back to the usual player when the video is gone', async () => {
    const video = fake('youtube', new SongNotFoundError('gone'));
    const usual = fake('embed');
    const p = videoFirst(video, usual);
    const startAt = (durationMs: number) => durationMs / 2;
    await p.prepare(withVideo, startAt);
    expect(p.video).toBe(false);
    // Starts at the same spot, whichever player plays it.
    expect(video.prepare).toHaveBeenCalledWith(withVideo, startAt);
    expect(usual.prepare).toHaveBeenCalledWith(withVideo, startAt);
  });

  it('passes on other errors', async () => {
    const p = videoFirst(fake('youtube', new Error('network')), fake('embed'));
    await expect(p.prepare(withVideo)).rejects.toThrow('network');
  });

  it('passes on that a video turned out not to play', async () => {
    let report: (e: SongNotFoundError) => void = () => {};
    const video = { ...fake('youtube'), onUnavailable: (cb: typeof report) => void (report = cb) };
    const p = videoFirst(video, fake('embed'));
    const seen = vi.fn();
    p.onUnavailable!(seen);
    await p.prepare(withVideo);
    report(new SongNotFoundError('blocked'));
    expect(seen).toHaveBeenCalledTimes(1);
    await p.prepare(without);
    report(new SongNotFoundError('blocked'));
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('reports only the player in use', async () => {
    const video = fake('youtube');
    const usual = fake('embed');
    const p = videoFirst(video, usual);
    const seen: boolean[] = [];
    p.onStateChange((playing) => seen.push(playing));
    await p.prepare(withVideo);
    usual.emit(true);
    video.emit(true);
    expect(seen).toEqual([true]);
  });
});
