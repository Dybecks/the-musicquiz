import { describe, expect, it } from 'vitest';
import { CLOSING_MS, OPENING_MS, videoCovered } from './videoCover';

const base = { guessing: true, atAnswer: false, playing: true, positionMs: 60_000, durationMs: 200_000 };

describe('videoCovered', () => {
  it('shows the video while it plays mid-song', () => {
    expect(videoCovered(base)).toBe(false);
  });
  it('never covers once the answer is shown', () => {
    expect(videoCovered({ ...base, guessing: false, atAnswer: true, playing: false, positionMs: 0, showsTitle: true })).toBe(false);
  });
  it('covers when the video waits for the answer', () => {
    expect(videoCovered({ ...base, atAnswer: true })).toBe(true);
  });
  it('covers lyric videos and still pictures', () => {
    expect(videoCovered({ ...base, showsTitle: true })).toBe(true);
  });
  it('covers while paused or not started, when YouTube shows the title', () => {
    expect(videoCovered({ ...base, playing: false })).toBe(true);
  });
  it('covers the first seconds', () => {
    expect(videoCovered({ ...base, positionMs: OPENING_MS - 1 })).toBe(true);
    expect(videoCovered({ ...base, positionMs: OPENING_MS })).toBe(false);
  });
  it('covers the last seconds, once the length is known', () => {
    expect(videoCovered({ ...base, positionMs: 200_000 - CLOSING_MS + 1 })).toBe(true);
    expect(videoCovered({ ...base, positionMs: 190_000, durationMs: 0 })).toBe(false);
  });
});
