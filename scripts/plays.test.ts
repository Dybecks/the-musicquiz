import { describe, expect, it } from 'vitest';
import { artistKeys, parseArtists, parseSongs, parseVideo, streamsOf, titleKey } from './plays';

describe('numbers from kworb.net', () => {
  it('reads an artist page', () => {
    const list = parseSongs(
      '<tr><td class="text"><div><a href="https://open.spotify.com/track/AA" target="_blank">Hello</a></div></td><td>1,234,567</td><td>12</td></tr>' +
        '<tr><td class="text"><div>* <a href="https://open.spotify.com/track/BB" target="_blank">Hello - 2011 Remaster</a></div></td><td>9,000,000</td><td></td></tr>' +
        '<tr><td class="text"><div><a href="https://open.spotify.com/track/CC" target="_blank">Hello - Live</a></div></td><td>99,000,000</td><td></td></tr>',
    );
    expect(list.map((s) => s.streams)).toEqual([1_234_567, 9_000_000, 99_000_000]);
    // The biggest release of the same recording, not the live one.
    expect(streamsOf({ id: 'AA', title: 'Hello' }, list)).toBe(9_000_000);
    expect(streamsOf({ id: 'XX', title: 'Goodbye' }, list)).toBeNull();
  });

  it('counts the hit when it has a longer name on Spotify', () => {
    const list = [
      { id: 'A', title: 'What Is Love', streams: 16 },
      { id: 'B', title: 'What Is Love - 7" Mix', streams: 1000 },
      { id: 'C', title: 'What Is Love - Eurodance Remix', streams: 5000 },
    ];
    expect(streamsOf({ id: 'A', title: 'What Is Love' }, list)).toBe(1000);
    const live = { id: 'D', title: 'Highway Star - Live In Osaka / 2014 Remaster', streams: 900 };
    expect(streamsOf({ id: 'X', title: 'Highway Star' }, [live])).toBeNull();
    expect(streamsOf({ id: 'X', title: 'Highway Star' }, [live, { id: 'E', title: 'Highway Star - 2024 Remix', streams: 300 }])).toBe(300);
    expect(streamsOf({ id: 'X', title: "What'd I Say" }, [{ id: 'F', title: "What'd I Say, Pt. 1 &amp; 2", streams: 100 }])).toBe(100);
  });

  it('takes all views of a video, not the views of a day', () => {
    expect(parseVideo('<td>2026/12/18</td><td>308,712</td> <br>Total views: 2,130,158,625')).toBe(2_130_158_625);
    expect(parseVideo('')).toBeNull();
  });

  it('knows releases of one song from other versions', () => {
    expect(titleKey('Heroes - 2017 Remaster')).toBe(titleKey('Heroes'));
    expect(titleKey('Stay (feat. Mikky Ekko)')).toBe(titleKey('Stay'));
    expect(titleKey('Heroes - Live')).not.toBe(titleKey('Heroes'));
    expect(titleKey("Love Story (Taylor's Version)")).not.toBe(titleKey('Love Story'));
  });

  it('finds artists however they are written', () => {
    const artists = parseArtists('<a href="/spotify/artist/11_songs.html">Beyoncé</a><a href="/spotify/artist/22_songs.html">Simon &amp; Garfunkel</a>');
    expect(artistKeys('Beyonce feat. Jay-Z').flatMap((k) => artists.get(k) ?? [])).toEqual(['11']);
    expect(artistKeys('Simon & Garfunkel').flatMap((k) => artists.get(k) ?? [])).toEqual(['22']);
  });
});
