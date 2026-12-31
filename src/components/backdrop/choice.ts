import { useEffect, useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../lib/storage';

/** What moves behind the pages. Each device keeps its own choice, like the language. */
export const BACKDROPS = ['lava', 'aurora', 'disco', 'bars', 'stars', 'fireworks', 'vinyl', 'neon', 'confetti', 'bubbles', 'off'] as const;
export type BackdropKind = (typeof BACKDROPS)[number];
/** When nobody has picked and the music brings none (music.ts): on the TV screen, and on phones and computers. */
export const DEFAULT_BACKDROP: Record<'tv' | 'usual', BackdropKind> = { tv: 'lava', usual: 'bars' };

const KEY = 'mq.backdrop';
const isKind = (v: unknown): v is BackdropKind => BACKDROPS.includes(v as BackdropKind);
function savedBackdrop(): BackdropKind | null {
  const saved = readStored(KEY);
  return isKind(saved) ? saved : null;
}

/** Undefined until read; null when nobody has picked. */
let picked: BackdropKind | null | undefined;
let tv = false;
/** What the game's music brings. */
let music: BackdropKind | null = null;
const currentPick = (): BackdropKind | null => (picked === undefined ? (picked = savedBackdrop()) : picked);
/** Someone's own pick comes first, also Off; then the music's; then the usual one. */
export const currentBackdrop = (): BackdropKind => currentPick() ?? music ?? DEFAULT_BACKDROP[tv ? 'tv' : 'usual'];
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Null: follow the music again. */
export function setBackdrop(kind: BackdropKind | null): void {
  picked = kind;
  writeStored(KEY, kind);
  for (const fn of listeners) fn();
}
/** The TV screen has a default of its own. */
export function setBackdropTv(on: boolean): void {
  tv = on;
  for (const fn of listeners) fn();
}

/** Takes a name from the host's game: a newer version may have backgrounds this one hasn't. */
export function setBackdropMusic(kind: string | null | undefined): void {
  music = isKind(kind) ? kind : null;
  for (const fn of listeners) fn();
}
/** While shown, the background follows this game's music. */
export function useBackdropMusic(kind: string | null | undefined): void {
  useEffect(() => {
    setBackdropMusic(kind);
    return () => setBackdropMusic(null);
  }, [kind]);
}

/** What was picked on this device; null: it follows the music. */
export const useBackdropPick = (): BackdropKind | null => useSyncExternalStore(subscribe, currentPick, currentPick);
export const useBackdrop = (): BackdropKind => useSyncExternalStore(subscribe, currentBackdrop, currentBackdrop);
