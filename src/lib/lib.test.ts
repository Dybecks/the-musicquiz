import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorMessage } from './errors';
import { readJson, readStored, writeJson, writeStored } from './storage';
import { minutesSeconds } from './time';

afterEach(() => vi.unstubAllGlobals());

describe('storage', () => {
  const stub = () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    return store;
  };

  it('saves text as it is, and forgets it with null', () => {
    const store = stub();
    writeStored('a', 'on');
    expect(store.get('a')).toBe('on');
    expect(readStored('a')).toBe('on');
    writeStored('a', null);
    expect(store.has('a')).toBe(false);
    expect(readStored('a')).toBeNull();
  });

  it('saves values as JSON, and gives null for what is not JSON', () => {
    const store = stub();
    writeJson('a', [1, 'b']);
    expect(store.get('a')).toBe('[1,"b"]');
    expect(readJson('a')).toEqual([1, 'b']);
    expect(readJson('missing')).toBeNull();
    store.set('a', '{broken');
    expect(readJson('a')).toBeNull();
  });

  it('goes on when the storage is full or not allowed', () => {
    const no = () => {
      throw new Error('not allowed');
    };
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
    expect(readStored('a')).toBeNull();
    expect(readJson('a')).toBeNull();
    expect(() => writeStored('a', 'x')).not.toThrow();
    expect(() => writeStored('a', null)).not.toThrow();
    expect(() => writeJson('a', 1)).not.toThrow();
  });
});

it('writes seconds as minutes and seconds', () => {
  expect([0, 9, 60, 75, 3600].map(minutesSeconds)).toEqual(['0:00', '0:09', '1:00', '1:15', '60:00']);
});

it('has something to show for whatever was thrown', () => {
  expect(errorMessage(new Error('gone'))).toBe('gone');
  expect(errorMessage('plain')).toBe('plain');
});
