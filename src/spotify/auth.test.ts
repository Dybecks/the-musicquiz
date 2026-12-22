import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILT_IN_CLIENT_ID, getAccessToken, isLoggedIn, LoginRenewalError } from './auth';

const KEY = 'mq.spotify.token';
const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  localStorage.setItem(KEY, JSON.stringify({ accessToken: 'old', refreshToken: 'r', expiresAt: 0, clientId: BUILT_IN_CLIENT_ID }));
});
afterEach(() => vi.unstubAllGlobals());

describe('renewing the login', () => {
  it('logs out when Spotify says the login is over', async () => {
    answer(400, { error: 'invalid_grant' });
    await expect(getAccessToken()).resolves.toBeNull();
    expect(isLoggedIn()).toBe(false);
  });

  it('keeps the login through trouble at Spotify, and renews it later', async () => {
    answer(503, {});
    await expect(getAccessToken()).rejects.toBeInstanceOf(LoginRenewalError);
    expect(isLoggedIn()).toBe(true);
    answer(200, { access_token: 'new', expires_in: 3600 });
    await expect(getAccessToken()).resolves.toBe('new');
  });

  it('keeps the login without a connection', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(getAccessToken()).rejects.toBeInstanceOf(LoginRenewalError);
    expect(isLoggedIn()).toBe(true);
  });
});
