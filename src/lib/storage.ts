/**
 * What the game remembers in this browser (localStorage). Storage can be full or
 * not allowed at all: reading then gives null and writing does nothing, so the
 * game goes on, it just isn't remembered.
 *
 * Not used where a failed write has to be noticed: the login's one-time codes
 * (spotify/auth.ts), the reload guard in App.tsx, and the saved game, whose
 * parts belong together (game/savedGame.ts).
 */
export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Saves the text, or forgets the key when it is null. */
export function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* not remembered */
  }
}

/** A value saved with writeJson; null when there is none or it can't be read. The caller checks its shape. */
export function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(readStored(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export const writeJson = (key: string, value: unknown): void => writeStored(key, JSON.stringify(value));
