import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadEnvLocal, readJson, songLines } from './lib';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mq-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true });
  vi.unstubAllEnvs();
});

it('writes the song lists just as they are saved now', () => {
  for (const name of ['../src/data/catalog/songs.json', './candidates.json']) {
    const saved = readFileSync(new URL(name, import.meta.url), 'utf8');
    // Not toBe: a difference in a file this big takes minutes to print.
    expect(songLines(JSON.parse(saved)) === saved, name).toBe(true);
  }
});

it('gives the fallback for a missing file, and stops at a broken one', () => {
  const path = join(dir, 'a.json');
  expect(readJson(path, 'none')).toBe('none');
  writeFileSync(path, '{"a":1}');
  expect(readJson(path, 'none')).toEqual({ a: 1 });
  writeFileSync(path, '<<<<<<< HEAD');
  expect(() => readJson(path, 'none')).toThrow();
});

it('takes values from .env.local, unless already set', () => {
  const path = join(dir, '.env.local');
  vi.stubEnv('MQ_SET', 'before');
  vi.stubEnv('MQ_NEW', '');
  vi.stubEnv('MQ_QUOTED', '');
  writeFileSync(path, '# note\nMQ_SET=after\nMQ_NEW = a=b \r\nMQ_QUOTED="c d"\n');
  loadEnvLocal(path);
  expect([process.env.MQ_SET, process.env.MQ_NEW, process.env.MQ_QUOTED]).toEqual(['before', 'a=b', 'c d']);
  expect(() => loadEnvLocal(join(dir, 'missing'))).not.toThrow();
});
