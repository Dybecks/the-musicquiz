import { beforeEach, expect, it, vi } from 'vitest';
import { SEARCH_GENRE_DEFS } from '../../data/searchGenres';
import { backdropOfDecks, backdropOfGenres, GENRE_BACKDROPS } from './music';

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

it('follows the music until something is picked, and again when asked to', async () => {
  const c = await fresh();
  c.setBackdropMusic('neon');
  expect(c.currentBackdrop()).toBe('neon');
  c.setBackdropTv(true);
  expect(c.currentBackdrop()).toBe('neon');
  c.setBackdrop('off');
  expect(c.currentBackdrop()).toBe('off');
  c.setBackdrop(null);
  expect(c.currentBackdrop()).toBe('neon');
  c.setBackdropMusic('from a newer version');
  expect(c.currentBackdrop()).toBe(c.DEFAULT_BACKDROP.tv);
});

it('gives a mix the background its lists share, else none', () => {
  expect(backdropOfDecks(['games'])).toBe('neon');
  expect(backdropOfDecks(['melodifestivalen', 'musicals'])).toBe('confetti');
  expect(backdropOfDecks(['games', 'party'])).toBeUndefined();
  expect(backdropOfDecks(['all'])).toBeUndefined();
  expect(backdropOfGenres(['rock', 'jazz'])).toBe('vinyl');
  expect(backdropOfGenres([])).toBeUndefined();
});

it('has a background for every genre', () => {
  expect(Object.keys(GENRE_BACKDROPS).sort()).toEqual(SEARCH_GENRE_DEFS.map((g) => g.id).sort());
});
