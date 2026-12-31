import { beforeEach, expect, it, vi } from 'vitest';

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
});
const fresh = () => import('./choice');

it('starts with the default of the screen until something is picked', async () => {
  const c = await fresh();
  expect(c.currentBackdrop()).toBe(c.DEFAULT_BACKDROP.usual);
  c.setBackdropTv(true);
  expect(c.currentBackdrop()).toBe(c.DEFAULT_BACKDROP.tv);
});

it('remembers the pick on this device, also Off, and on both screens', async () => {
  (await fresh()).setBackdrop('off');
  vi.resetModules();
  const c = await fresh();
  expect(c.currentBackdrop()).toBe('off');
  c.setBackdropTv(true);
  expect(c.currentBackdrop()).toBe('off');
});

it('ignores a saved background that no longer exists', async () => {
  stored.set('mq.backdrop', 'volcano');
  const c = await fresh();
  expect(c.currentBackdrop()).toBe(c.DEFAULT_BACKDROP.usual);
});
