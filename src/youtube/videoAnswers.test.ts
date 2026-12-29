import { describe, expect, it } from 'vitest';
import LOOKED_AT from '../data/catalog/videoAnswers.json';
import { givesAway } from './videoAnswers';

const known = { whole: new Set(['cover']), opening: new Set(['intro']), clear: new Set(['photo']) };

describe('givesAway', () => {
  it('covers a still picture with the names on it, wherever the song starts', () => {
    expect(givesAway({ youtubeId: 'cover' }, true, known)).toBe(true);
    expect(givesAway({ youtubeId: 'cover' }, false, known)).toBe(true);
  });
  it('covers names in the first seconds only when those are played', () => {
    expect(givesAway({ youtubeId: 'intro' }, true, known)).toBe(true);
    expect(givesAway({ youtubeId: 'intro' }, false, known)).toBe(false);
  });
  it('covers lyric videos and audio uploads, unless someone saw that they are fine', () => {
    expect(givesAway({ youtubeId: 'new', youtubeShowsTitle: true }, true, known)).toBe(true);
    expect(givesAway({ youtubeId: 'photo', youtubeShowsTitle: true }, true, known)).toBe(false);
  });
  it('shows other videos, and songs without one have nothing to cover', () => {
    expect(givesAway({ youtubeId: 'new' }, true, known)).toBe(false);
    expect(givesAway({}, true, known)).toBe(false);
  });
});

describe('videoAnswers.json', () => {
  it('has YouTube ids, each in one list', () => {
    const ids = [...LOOKED_AT.whole, ...LOOKED_AT.opening, ...LOOKED_AT.clear];
    expect(ids.filter((id) => !/^[\w-]{11}$/.test(id))).toEqual([]);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});
