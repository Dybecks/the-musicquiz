import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanOrder, cleanReport, type ScreenOrder, type ScreenReport } from '../multiplayer/protocol';
import { SongNotFoundError, type Playback } from '../spotify/playback';
import { BLOCKED_MS, LOAD_TIMEOUT_MS, createScreenFollower, createScreenPlayback, type ScreenLink } from './screenPlayback';

const song = (youtubeId?: string) => ({ id: youtubeId ?? 'none', title: 'T', artist: 'A', year: 1980, ...(youtubeId ? { youtubeId } : {}) });

/** A stand-in for YouTube's player on the TV. */
function fakePlayer({ blocked = false, missing = [] as string[] } = {}) {
  let state: (p: boolean) => void = () => {};
  let progress: Parameters<Playback['onProgress']>[0] = () => {};
  const log: string[] = [];
  const p = {
    kind: 'youtube' as const,
    log,
    blocked,
    async prepare(s: { youtubeId?: string }) {
      log.push(`load ${s.youtubeId}`);
      if (missing.includes(s.youtubeId!)) throw new SongNotFoundError('gone');
    },
    async play() {
      log.push('play');
      if (!p.blocked) state(true);
    },
    async pause() {
      log.push('pause');
      state(false);
    },
    async stop() {},
    async seek(ms: number) {
      log.push(`seek ${ms}`);
      progress({ positionMs: ms, durationMs: 200000 });
    },
    onStateChange: (cb: typeof state) => void (state = cb),
    onProgress: (cb: typeof progress) => void (progress = cb),
    destroy: () => void log.push('destroy'),
  };
  return p;
}

/** The host's player and a TV, joined by a line that can be cut. Messages go through JSON like the real ones. */
function setup(options = {}) {
  let handlers: Parameters<ScreenLink['listen']>[0] | null = null;
  const line = { up: true };
  const orders: ScreenOrder[] = [];
  let tv: ReturnType<typeof newTv>;
  const newTv = () => {
    const player = fakePlayer(options);
    const reports: ScreenReport[] = [];
    const follower = createScreenFollower(
      async () => player,
      (r) => {
        reports.push(r);
        if (line.up) handlers?.onReport(cleanReport(JSON.parse(JSON.stringify(r)))!);
      },
    );
    return { player, reports, follower };
  };
  tv = newTv();
  const blocked = vi.fn();
  const host = createScreenPlayback(
    {
      send: (o) => {
        orders.push(o);
        if (line.up) tv.follower.order(cleanOrder(JSON.parse(JSON.stringify(o)))!);
      },
      listen: (h) => {
        handlers = h;
        return () => (handlers = null);
      },
    },
    blocked,
  );
  const states: boolean[] = [];
  host.onStateChange((p) => states.push(p));
  const positions: number[] = [];
  host.onProgress((p) => positions.push(p.positionMs));
  return {
    host,
    states,
    positions,
    orders,
    line,
    blocked,
    tv: () => tv,
    back: () => handlers?.onBack(),
    reload() {
      tv.follower.destroy();
      tv = newTv();
      handlers?.onBack();
    },
  };
}
const settle = () => vi.advanceTimersByTimeAsync(1);

describe('playing on a TV that joined', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('loads, plays, jumps and pauses there, and hears back', async () => {
    const s = setup();
    await s.host.prepare(song('video00001'));
    await s.host.play();
    await s.host.seek(60000);
    await s.host.pause();
    await settle();
    expect(s.tv().player.log).toEqual(['load video00001', 'play', 'seek 60000', 'pause']);
    expect(s.states).toContain(true);
    expect(s.states.at(-1)).toBe(false);
    expect(s.positions.at(-1)).toBe(60000);
  });

  it('says when a song has no video, or one that will not play, so it is skipped', async () => {
    const s = setup({ missing: ['video00002'] });
    await expect(s.host.prepare(song())).rejects.toBeInstanceOf(SongNotFoundError);
    await expect(s.host.prepare(song('video00002'))).rejects.toBeInstanceOf(SongNotFoundError);
  });

  it('does each order once when the last one is sent again after a drop', async () => {
    const s = setup();
    await s.host.prepare(song('video00001'));
    await s.host.play();
    await s.host.seek(5000);
    await settle();
    s.back();
    await settle();
    expect(s.tv().player.log).toEqual(['load video00001', 'play', 'seek 5000']);
  });

  it('catches up on what was missed during a drop', async () => {
    const s = setup();
    await s.host.prepare(song('video00001'));
    await s.host.play();
    await settle();
    s.line.up = false;
    await s.host.pause();
    s.line.up = true;
    s.back();
    await settle();
    expect(s.tv().player.log.at(-1)).toBe('pause');
  });

  it('carries on where it was after the TV reloads', async () => {
    const s = setup();
    await s.host.prepare(song('video00001'));
    await s.host.play();
    await s.host.seek(90000);
    await settle();
    s.reload();
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.tv().player.log).toEqual(['load video00001', 'play', 'seek 90000']);
  });

  it('starts the next song even while the first is still loading', async () => {
    const s = setup();
    s.line.up = false;
    const first = s.host.prepare(song('video00001'));
    s.line.up = true;
    await s.host.prepare(song('video00002'));
    await first;
    await s.host.play();
    await settle();
    expect(s.tv().player.log).toEqual(['load video00002', 'play']);
  });

  it('gives up on a TV that never answers', async () => {
    const s = setup();
    s.line.up = false;
    const result = expect(s.host.prepare(song('video00001'))).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS + 1);
    await result;
  });

  it('asks for a tap when the TV’s browser refuses to start the sound', async () => {
    const s = setup({ blocked: true });
    await s.host.prepare(song('video00001'));
    await s.host.play();
    await vi.advanceTimersByTimeAsync(BLOCKED_MS + 1);
    expect(s.blocked).toHaveBeenLastCalledWith(true);
    s.tv().player.blocked = false;
    s.tv().follower.tap();
    await settle();
    expect(s.blocked).toHaveBeenLastCalledWith(false);
    expect(s.states.at(-1)).toBe(true);
  });
});
