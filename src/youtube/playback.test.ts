import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '../game/engine';

/** YouTube's player, as far as the game uses it. */
const yt = {
  muted: false,
  time: 0,
  duration: 0,
  seeks: [] as number[],
  played: 0,
  dead: false,
  destroyed: 0,
  events: {} as { onReady?: () => void; onStateChange?: (e: { data: number }) => void },
};
class Player {
  constructor(_el: unknown, opts: { events: typeof yt.events }) {
    yt.events = opts.events;
    setTimeout(() => yt.dead || yt.events.onReady?.(), 0);
  }
  cueVideoById() {
    setTimeout(() => yt.events.onStateChange?.({ data: 5 }), 0);
  }
  playVideo() {
    yt.played++;
  }
  pauseVideo() {}
  seekTo(seconds: number) {
    yt.seeks.push(seconds);
    yt.time = seconds;
  }
  getCurrentTime() {
    return yt.time;
  }
  getDuration() {
    return yt.duration;
  }
  setVolume() {}
  mute() {
    yt.muted = true;
  }
  unMute() {
    yt.muted = false;
  }
  destroy() {
    yt.destroyed++;
  }
}

const song: Song = { id: 'a', title: 'A', artist: 'X', year: 1990, youtubeId: 'abcdefghijk' };
const host = { append() {} } as unknown as HTMLElement;
const PLAYING = 1;

let createYouTubePlayback: typeof import('./playback').createYouTubePlayback;
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('window', { YT: { Player } });
  vi.stubGlobal('document', { createElement: () => ({ remove() {} }), documentElement: {}, querySelector: () => null });
  Object.assign(yt, { muted: false, time: 0, duration: 0, seeks: [], played: 0, dead: false, destroyed: 0 });
  ({ createYouTubePlayback } = await import('./playback'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function loaded(startAt?: (durationMs: number) => number) {
  const made = createYouTubePlayback(host);
  await vi.advanceTimersByTimeAsync(10);
  const p = await made;
  const reports: number[] = [];
  p.onProgress((pr) => reports.push(pr.positionMs));
  const prepared = p.prepare(song, startAt);
  await vi.advanceTimersByTimeAsync(10);
  await prepared;
  return { p, reports };
}

describe('where a video starts', () => {
  it('starts at the spot, silent until it is there, when the length is known', async () => {
    yt.duration = 200;
    const { p, reports } = await loaded((ms) => ms / 2);
    const before = reports.length;
    await p.play();
    expect(yt.seeks).toEqual([100]);
    expect(yt.played).toBe(1);
    yt.events.onStateChange?.({ data: PLAYING });
    expect(yt.muted).toBe(false);
    expect(reports.slice(before)).not.toContain(0);
    expect(reports.at(-1)).toBe(100_000);
  });

  it('stays silent until YouTube says how long the video is, then jumps once', async () => {
    const { p, reports } = await loaded((ms) => ms / 2);
    await p.play();
    expect(yt.muted).toBe(true);
    expect(yt.seeks).toEqual([]);
    yt.duration = 180;
    yt.time = 0.4;
    yt.events.onStateChange?.({ data: PLAYING });
    expect(yt.seeks).toEqual([90]);
    expect(reports).not.toContain(400);
    await vi.advanceTimersByTimeAsync(600);
    expect(yt.muted).toBe(false);
    // Paused and played again: goes on from there.
    await p.pause();
    await p.play();
    expect(yt.seeks).toEqual([90]);
  });

  it('turns the sound back on even if the spot is never reached', async () => {
    const { p } = await loaded((ms) => ms / 2);
    await p.play();
    expect(yt.muted).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(yt.muted).toBe(false);
  });

  it('plays from the beginning without a start, and is never muted', async () => {
    yt.duration = 200;
    const { p } = await loaded();
    await p.play();
    expect(yt.seeks).toEqual([]);
    expect(yt.muted).toBe(false);
  });
});

describe('a player that never gets ready', () => {
  it('is taken away, so trying again does not pile them up', async () => {
    yt.dead = true;
    const failed = createYouTubePlayback(host).then(() => null, (e: Error) => e);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await failed).toBeInstanceOf(Error);
    expect(yt.destroyed).toBe(1);
  });
});
