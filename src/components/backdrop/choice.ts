import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../../lib/storage';

/** What moves behind the pages. Each device keeps its own choice, like the language. */
export const BACKDROPS = ['lava', 'aurora', 'disco', 'bars', 'stars', 'fireworks', 'vinyl', 'neon', 'confetti', 'bubbles', 'off'] as const;
export type BackdropKind = (typeof BACKDROPS)[number];
/** Where nobody has picked yet: on the TV screen, and on phones and computers. A pick goes for both. */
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
export const currentBackdrop = (): BackdropKind => (picked === undefined ? (picked = savedBackdrop()) : picked) ?? DEFAULT_BACKDROP[tv ? 'tv' : 'usual'];
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setBackdrop(kind: BackdropKind): void {
  picked = kind;
  writeStored(KEY, kind);
  for (const fn of listeners) fn();
}
/** The TV screen has a default of its own. */
export function setBackdropTv(on: boolean): void {
  tv = on;
  for (const fn of listeners) fn();
}

export const useBackdrop = (): BackdropKind => useSyncExternalStore(subscribe, currentBackdrop, currentBackdrop);
