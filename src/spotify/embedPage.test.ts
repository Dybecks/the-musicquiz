import { describe, expect, it } from 'vitest';
import { trackFromEmbed } from './embedPage';

const page = (entity: unknown) =>
  `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script></body></html>`;

describe('trackFromEmbed', () => {
  it('reads the title, artists, date and playability', () => {
    const t = trackFromEmbed(
      page({ type: 'track', id: '2vMQmBmcmFsdLQQgXl3PtE', title: 'Waterloo', artists: [{ name: 'ABBA' }], releaseDate: { isoString: '1974-03-04T00:00:00Z' }, isPlayable: true }),
    );
    expect(t).toEqual({
      id: '2vMQmBmcmFsdLQQgXl3PtE',
      name: 'Waterloo',
      artists: [{ id: '', name: 'ABBA' }],
      album: { name: '', release_date: '1974-03-04' },
      playable: true,
    });
  });

  it('marks a track that cannot be played', () => {
    expect(trackFromEmbed(page({ type: 'track', id: 'x', title: 'Song', artists: [{ name: 'A' }], isPlayable: false }))?.playable).toBe(false);
  });

  it('gives null for a page it does not understand', () => {
    expect(trackFromEmbed('<html></html>')).toBeNull();
    expect(trackFromEmbed('<script id="__NEXT_DATA__">{broken</script>')).toBeNull();
    expect(trackFromEmbed(page({ type: 'album', id: 'x', title: 'Album', artists: [{ name: 'A' }] }))).toBeNull();
  });
});
