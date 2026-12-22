/**
 * The music video plays on a TV that joined the game with its code, and the
 * host's phone is the remote. Two halves that talk over the room's connection:
 *
 *  - `createScreenPlayback`, on the host: a player like the others, whose
 *    commands go to the TV and whose state is what the TV reports.
 *  - `createScreenFollower`, on the TV: does what the orders say with
 *    YouTube's player and reports back.
 *
 * An order says all there is to know (which video, playing or not, and where),
 * so a TV that reloads or drops out for a moment just gets the last one again.
 */
import type { ScreenOrder, ScreenReport } from '../multiplayer/protocol';
import { msg } from '../i18n';
import { SongNotFoundError, type Playback, type Progress } from '../spotify/playback';

/** The host's way to the TV (see useHostRoom). */
export interface ScreenLink {
  send: (order: ScreenOrder) => void;
  /** `onBack`: the TV has (re)joined and knows nothing. Returns an unsubscribe function. */
  listen: (handlers: { onReport: (r: ScreenReport) => void; onBack: () => void }) => () => void;
}

/** How long the TV gets to load a video. Longer than a dropped connection takes to come back. */
export const LOAD_TIMEOUT_MS = 30000;

/** Never the same twice, also after the host's page reloads, so the TV can tell a new order from an old one. */
let lastNumber = 0;
const nextNumber = () => (lastNumber = Math.max(lastNumber + 1, Date.now()));

export function createScreenPlayback(link: ScreenLink, onBlocked: (blocked: boolean) => void = () => {}): Playback {
  let order: ScreenOrder | null = null;
  let state: (playing: boolean) => void = () => {};
  let progress: (p: Progress) => void = () => {};
  let loading: ((r: ScreenReport | null) => void) | null = null;

  const give = (change: Partial<ScreenOrder>) => {
    if (!order) return;
    const { seekMs: _, ...rest } = order;
    order = { ...rest, act: nextNumber(), ...change };
    link.send(order);
  };

  const unlisten = link.listen({
    onReport(r) {
      if (!order || r.load !== order.load) return; // About the song before.
      if (r.status !== 'loading') loading?.(r);
      // Where the TV would carry on after a reload.
      order = { ...order, positionMs: r.positionMs };
      state(r.playing);
      progress({ positionMs: r.positionMs, durationMs: r.durationMs });
      onBlocked(!!r.blocked);
    },
    onBack() {
      if (order) link.send(order);
    },
  });

  return {
    kind: 'youtube',
    async prepare(song) {
      loading?.(null);
      if (!song.youtubeId) {
        give({ playing: false });
        throw new SongNotFoundError(msg().errors.videoMissing);
      }
      const n = nextNumber();
      order = { load: n, act: n, youtubeId: song.youtubeId, playing: false, positionMs: 0, ...(song.youtubeShowsTitle ? { showsTitle: true } : {}) };
      const result = await new Promise<ScreenReport | null | 'timeout'>((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), LOAD_TIMEOUT_MS);
        loading = (r) => {
          clearTimeout(timer);
          loading = null;
          resolve(r);
        };
        link.send(order!);
      });
      if (result === null) return; // Another song was asked for meanwhile.
      if (result === 'timeout') {
        loading = null;
        throw new Error(msg().errors.tvSilent);
      }
      if (result.status === 'missing') throw new SongNotFoundError(msg().errors.videoUnavailable);
      if (result.status === 'error') throw new Error(msg().errors.tvVideo);
    },
    async play() {
      give({ playing: true });
    },
    async pause() {
      give({ playing: false });
    },
    async stop() {
      give({ playing: false });
      state(false);
    },
    async seek(ms) {
      give({ seekMs: Math.max(0, Math.round(ms)) });
    },
    onStateChange(cb) {
      state = cb;
    },
    onProgress(cb) {
      progress = cb;
    },
    destroy() {
      give({ playing: false });
      loading?.(null);
      unlisten();
      order = null;
    },
  };
}

/** Asked to play and still quiet after this long: the TV's browser wants a tap first. */
export const BLOCKED_MS = 4000;
/** The player needs a moment after Play before it can jump. */
const SETTLE_MS = 700;

export interface ScreenFollower {
  order: (o: ScreenOrder) => void;
  /** A tap (or OK on the TV's remote): browsers allow sound inside one. */
  tap: () => void;
  destroy: () => void;
}

export function createScreenFollower(makePlayer: () => Promise<Playback>, report: (r: ScreenReport) => void): ScreenFollower {
  let player: Playback | null = null;
  let last: ScreenOrder | null = null;
  let gone = false;
  let done = { load: 0, act: 0 };
  let now: ScreenReport = { load: 0, status: 'loading', playing: false, positionMs: 0, durationMs: 0 };
  let blockedTimer: ReturnType<typeof setTimeout> | undefined;
  /** One order at a time, so a quick pause after play doesn't overtake it. */
  let chain: Promise<unknown> = Promise.resolve();

  const tell = (change: Partial<ScreenReport>) => {
    now = { ...now, ...change };
    if (!gone && now.load) report(now);
  };
  const outdated = (o: ScreenOrder) => gone || o.load !== last?.load;

  const ready = async () => {
    if (player) return player;
    const p = await makePlayer();
    if (gone) {
      p.destroy();
      return null;
    }
    p.onStateChange((playing) => {
      if (playing) clearTimeout(blockedTimer);
      tell({ playing, ...(playing ? { blocked: false } : {}) });
    });
    p.onProgress((pr) => now.status === 'ready' && tell(pr));
    return (player = p);
  };

  const start = async (p: Playback) => {
    clearTimeout(blockedTimer);
    blockedTimer = setTimeout(() => !now.playing && last?.playing && tell({ blocked: true }), BLOCKED_MS);
    await p.play();
  };

  const apply = async (o: ScreenOrder) => {
    if (outdated(o)) return;
    if (o.load !== done.load) {
      done = { load: o.load, act: o.act };
      clearTimeout(blockedTimer);
      tell({ load: o.load, status: 'loading', playing: false, positionMs: 0, durationMs: 0, blocked: false });
      try {
        const p = await ready();
        if (!p) return;
        await p.prepare({ id: o.youtubeId, title: '', artist: '', year: 0, youtubeId: o.youtubeId });
        if (outdated(o)) return;
        tell({ status: 'ready' });
        if (!o.playing) return;
        await start(p);
        if (o.positionMs > 2000) {
          // Carrying on after this page was reloaded.
          await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
          if (!outdated(o)) await p.seek(o.positionMs);
        }
      } catch (e) {
        if (!outdated(o)) tell({ status: e instanceof SongNotFoundError ? 'missing' : 'error', playing: false });
      }
      return;
    }
    // The same order again (sent after a short drop): say where things stand.
    if (o.act <= done.act) return tell({});
    done.act = o.act;
    if (!player || now.status !== 'ready') return;
    if (o.seekMs !== undefined) return player.seek(o.seekMs);
    if (o.playing) return start(player);
    clearTimeout(blockedTimer);
    await player.pause();
    tell({ blocked: false });
  };

  return {
    order(o) {
      last = o;
      chain = chain.then(() => apply(o)).catch(() => {});
    },
    tap() {
      if (last?.playing) void player?.play().catch(() => {});
    },
    destroy() {
      gone = true;
      clearTimeout(blockedTimer);
      player?.destroy();
      player = null;
    },
  };
}
