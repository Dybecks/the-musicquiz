import { describe, expect, it } from 'vitest';
import { CLOSING_MS, OPENING_MS, coverReason, secondsToVideo, videoCovered } from './videoCover';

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

describe('coverReason', () => {
  it('says why, the answer first', () => {
    expect(coverReason({ ...base, atAnswer: true, playing: false })).toBe('answer');
    expect(coverReason({ ...base, showsTitle: true })).toBe('title');
    expect(coverReason({ ...base, playing: false })).toBe('paused');
    expect(coverReason({ ...base, positionMs: 0 })).toBe('opening');
    expect(coverReason({ ...base, positionMs: 195_000 })).toBe('closing');
    expect(coverReason(base)).toBeNull();
  });
  it('counts down to the video', () => {
    expect(secondsToVideo(0)).toBe(12);
    expect(secondsToVideo(11_500)).toBe(1);
    expect(secondsToVideo(20_000)).toBe(1);
  });
});

describe('always', () => {
  it('shows the video from the start, paused or not, unless it waits for the answer', () => {
    expect(coverReason({ ...base, always: true, positionMs: 0, playing: false })).toBeNull();
    expect(coverReason({ ...base, always: true, atAnswer: true })).toBe('answer');
  });
  it('covers a video that gives the song away, unless the host wants to see it anyway', () => {
    expect(coverReason({ ...base, always: true, showsTitle: true })).toBe('title');
    expect(coverReason({ ...base, always: true, showsTitle: true, anyway: true })).toBeNull();
    expect(coverReason({ ...base, always: true, showsTitle: true, anyway: true, atAnswer: true })).toBe('answer');
    expect(coverReason({ ...base, always: true, showsTitle: true, guessing: false })).toBeNull();
  });
});
