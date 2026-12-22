import { describe, expect, it } from 'vitest';
import type { CatalogRow } from '../data/catalog';
import { foundSince, joinProgress, withFoundVideos } from './foundVideos';

const row = (id: string, youtube?: string, shows?: true) =>
  ({ id, title: id, artist: 'A', year: 2000, genres: [], ...(youtube ? { youtube } : {}), ...(shows ? { youtubeShowsTitle: shows } : {}) }) as unknown as CatalogRow;
const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';
const C = 'ccccccccccc';

describe('withFoundVideos', () => {
  it('adds videos to songs without one and leaves the others', () => {
    const out = withFoundVideos([row('1', A), row('2')], { videos: { 1: { youtube: B }, 2: { youtube: C, youtubeShowsTitle: true } }, gone: [] });
    expect(out).toEqual([row('1', A), row('2', C, true)]);
  });

  it('replaces or removes a video that is gone', () => {
    const out = withFoundVideos([row('1', A, true), row('2', B)], { videos: { 1: { youtube: C } }, gone: [A, B] });
    expect(out).toEqual([row('1', C), row('2')]);
  });

  it('skips broken ids and videos another song has', () => {
    const out = withFoundVideos([row('1', A), row('2'), row('3'), row('4'), row('5')], {
      videos: { 2: { youtube: A }, 3: { youtube: 'nope' }, 4: { youtube: B }, 5: { youtube: B } },
      gone: [],
    });
    expect(out.map((s) => s.youtube)).toEqual([A, undefined, undefined, B, undefined]);
  });
});

describe('foundSince', () => {
  it('gives back what was added and removed, so adding it again changes nothing', () => {
    const main = [row('1', A), row('2'), row('3', B)];
    const after = [row('1', A), row('2', C, true), row('3')];
    const found = foundSince(main, after);
    expect(found).toEqual({ videos: { 2: { youtube: C, youtubeShowsTitle: true } }, gone: [B] });
    expect(withFoundVideos(main, found)).toEqual(after);
  });
});

it('joins progress', () => {
  const p = (id: string) => ({ wikidata: { [id]: 'x' }, searched: {}, none: { [id]: 'n' } });
  expect(joinProgress(p('1'), p('2'))).toEqual({ wikidata: { 1: 'x', 2: 'x' }, searched: {}, none: { 1: 'n', 2: 'n' } });
});
