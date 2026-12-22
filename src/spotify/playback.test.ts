import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '../game/engine';

const api = vi.hoisted(() => ({ playOnDevice: vi.fn(), transferPlayback: vi.fn(async () => {}) }));
vi.mock('./auth', () => ({ getAccessToken: async () => 'token', getClientId: () => 'id', logout: () => {} }));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  ...api,
  findTrackUri: async (s: Song) => `spotify:track:${s.id}`,
  pauseDevice: async () => {},
  getPlaybackState: async () => null,
}));

const { SpotifyError } = await import('./api');
const { BrowserCantPlayError, createPremiumPlayback, hasSpotifyDrm } = await import('./playback');

/** Spotify's player: `playing` is what the browser really does, `used` that Spotify still has it as its device. */
const sdk = { playing: false, used: false, listeners: {} as Record<string, (arg?: unknown) => void> };
class Player {
  addListener(event: string, cb: (arg?: unknown) => void) {
    sdk.listeners[event] = cb;
  }
  async connect() {
    sdk.listeners.ready({ device_id: 'here' });
    return true;
  }
  disconnect() {}
  async activateElement() {}
  async pause() {
    sdk.playing = false;
  }
  async getCurrentState() {
    return sdk.playing || sdk.used ? { paused: !sdk.playing } : null;
  }
}

const song = (id: string) => ({ id, title: id, artist: 'A', year: 2000 }) as Song;
const notFound = () => new SpotifyError('Spotify: Device not found', 404);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { Spotify: { Player } });
  sdk.playing = sdk.used = false;
  api.playOnDevice.mockReset();
  api.transferPlayback.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function loaded() {
  const p = await createPremiumPlayback();
  const states: boolean[] = [];
  p.onStateChange((s) => states.push(s));
  await p.prepare(song('one'));
  return { p, states };
}
const settle = (promise: Promise<void>) => promise.then(() => null, (e: Error) => e);

describe('starting a song in the browser', () => {
  it('keeps trying while Spotify does not know the new player yet', async () => {
    const { p, states } = await loaded();
    api.playOnDevice.mockRejectedValueOnce(notFound()).mockRejectedValueOnce(notFound());
    api.playOnDevice.mockImplementation(async () => void (sdk.playing = true));
    const result = settle(p.play());
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toBeNull();
    expect(states.at(-1)).toBe(true);
  });

  it('asks again when Spotify says yes but nothing plays', async () => {
    const { p } = await loaded();
    api.playOnDevice.mockResolvedValueOnce(undefined).mockImplementation(async () => void (sdk.playing = true));
    const result = settle(p.play());
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toBeNull();
    expect(api.playOnDevice).toHaveBeenCalledTimes(2);
  });

  it('says so when the browser stops the sound', async () => {
    const { p, states } = await loaded();
    api.playOnDevice.mockImplementation(async () => sdk.listeners.autoplay_failed());
    const result = settle(p.play());
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await result)?.message).toMatch(/Play/);
    expect(states).not.toContain(true);
  });

  it('gives up on a song that was skipped meanwhile', async () => {
    const { p } = await loaded();
    api.playOnDevice.mockRejectedValue(notFound());
    const result = settle(p.play());
    await vi.advanceTimersByTimeAsync(500);
    await p.prepare(song('two'));
    api.playOnDevice.mockClear();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toBeNull();
    expect(api.playOnDevice).not.toHaveBeenCalled();
  });

  it('plays the next song in the same place: here, or where the music was moved', async () => {
    const { p } = await loaded();
    api.playOnDevice.mockImplementation(async () => void (sdk.playing = true));
    const next = async (id: string) => {
      await p.prepare(song(id));
      const result = settle(p.play());
      await vi.advanceTimersByTimeAsync(15_000);
      expect(await result).toBeNull();
      return api.playOnDevice.mock.lastCall![0];
    };
    expect(await next('two')).toBe('here');
    sdk.used = true;
    expect(await next('three')).toBe('here');
    sdk.used = false;
    sdk.playing = false;
    expect(await next('four')).toBe('');
  });

  it('says this browser cannot play when no song ever gets going', async () => {
    const { p } = await loaded();
    api.playOnDevice.mockResolvedValue(undefined);
    const result = settle(p.play());
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toBeInstanceOf(BrowserCantPlayError);
  });
});

describe('copy protection', () => {
  const browserWith = (...systems: string[]) =>
    vi.stubGlobal('navigator', {
      requestMediaKeySystemAccess: async (s: string) => {
        if (!systems.includes(s)) throw new Error('NotSupportedError');
      },
    });

  it('is needed for Spotify in the browser', async () => {
    browserWith('com.widevine.alpha');
    expect(await hasSpotifyDrm()).toBe(true);
    browserWith();
    expect(await hasSpotifyDrm()).toBe(false);
    await expect(createPremiumPlayback()).rejects.toBeInstanceOf(BrowserCantPlayError);
  });
});
