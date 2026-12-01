import { describe, expect, it } from 'vitest';
import { playlistIdFrom } from './api';
import { artistFromChannel, parseVideoTitle, stripUploadNotes } from './titles';
import { candidateSongs, catalogueMatch, earliestRecordingYear, earliestTrackYear, sameArtist, toCandidates } from './years';
import { CATALOG_ROWS } from '../data/catalog';

describe('playlist links', () => {
  it('finds the playlist id in links and bare ids', () => {
    expect(playlistIdFrom('https://www.youtube.com/playlist?list=PLxlmxNI5YVC7Dgi4G91BZ_9OLIPHbEMvK')).toBe('PLxlmxNI5YVC7Dgi4G91BZ_9OLIPHbEMvK');
    expect(playlistIdFrom('https://www.youtube.com/watch?v=abc123&list=PLabcdefghijk&index=2')).toBe('PLabcdefghijk');
    expect(playlistIdFrom('music.youtube.com/playlist?list=OLAK5uy_abcdefghijk')).toBe('OLAK5uy_abcdefghijk');
    expect(playlistIdFrom('  PLxlmxNI5YVC7Dgi4G91BZ  ')).toBe('PLxlmxNI5YVC7Dgi4G91BZ');
    expect(playlistIdFrom('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(playlistIdFrom('hello')).toBeNull();
    expect(playlistIdFrom('')).toBeNull();
  });
});

describe('video titles', () => {
  it('removes notes about the upload', () => {
    expect(stripUploadNotes('Queen - Bohemian Rhapsody (Official Video Remastered)')).toBe('Queen - Bohemian Rhapsody');
    expect(stripUploadNotes('Avicii - Wake Me Up [Official Music Video] (HD)')).toBe('Avicii - Wake Me Up');
    expect(stripUploadNotes('Adele - Hello | Lyrics')).toBe('Adele - Hello');
    expect(stripUploadNotes('Kygo - Firestone ft. Conrad Sewell #music')).toBe('Kygo - Firestone ft. Conrad Sewell');
    // Remixes are other songs: kept.
    expect(stripUploadNotes('Marvin Gaye - Sexual Healing (Kygo Remix)')).toBe('Marvin Gaye - Sexual Healing (Kygo Remix)');
  });

  it('reads artist and title', () => {
    expect(parseVideoTitle('Queen – Bohemian Rhapsody (Official Video)', 'Queen Official')).toEqual({ artist: 'Queen', title: 'Bohemian Rhapsody' });
    expect(parseVideoTitle('Major Lazer - Lean On (feat. MØ & DJ Snake) (Official Music Video)', 'Major Lazer Official')).toEqual({
      artist: 'Major Lazer',
      title: 'Lean On',
    });
    expect(parseVideoTitle('Tove Lo "Habits (Stay High)"', 'ToveLoVEVO')).toEqual({ artist: 'Tove Lo', title: 'Habits (Stay High)' });
  });

  it('takes the artist from the channel when the title has none', () => {
    expect(parseVideoTitle('Wait a Second', 'Eby - Topic')).toEqual({ artist: 'Eby', title: 'Wait a Second' });
    expect(parseVideoTitle('Shots (Broiler Remix)', 'ImagineDragonsVEVO')).toEqual({ artist: 'ImagineDragons', title: 'Shots (Broiler Remix)' });
    expect(artistFromChannel('BroilerMusic')).toBe('Broiler');
    expect(artistFromChannel('Sterkøl, Weazley - Topic')).toBe('Sterkøl, Weazley');
  });

  it('skips titles that are only upload notes', () => {
    expect(parseVideoTitle('(Official Video)', '')).toBeNull();
  });

  it('turns videos into songs without repeats', () => {
    const found = toCandidates([
      { videoId: 'a', title: 'Avicii - Hey Brother', channel: 'AviciiOfficialVEVO' },
      { videoId: 'b', title: 'Avicii - Hey Brother (Lyric Video)', channel: 'Avicii' },
      { videoId: 'c', title: 'Firestone', channel: 'Kygo - Topic' },
    ]);
    expect(found.map((c) => [c.videoId, c.artist, c.title])).toEqual([
      ['a', 'Avicii', 'Hey Brother'],
      ['c', 'Kygo', 'Firestone'],
    ]);
  });
});

describe('years', () => {
  it('matches artists written as channel names', () => {
    expect(sameArtist(['Imagine Dragons'], 'ImagineDragons')).toBe(true);
    expect(sameArtist(['Lilly Wood and The Prick', 'Robin Schulz'], 'Lilly Wood & The Prick')).toBe(true);
    expect(sameArtist(['Coldplay'], 'Queen')).toBe(false);
  });

  it('uses the earliest MusicBrainz release by the same artist', () => {
    const year = earliestRecordingYear(
      [
        { title: 'Bohemian Rhapsody', score: 100, 'first-release-date': '1975-10-31', 'artist-credit': [{ name: 'Queen' }] },
        { title: 'Bohemian Rhapsody (live)', score: 95, 'first-release-date': '1974-01-01', 'artist-credit': [{ name: 'Queen' }] },
        { title: 'Bohemian Rhapsody', score: 90, 'first-release-date': '1970-01-01', 'artist-credit': [{ name: 'Some Cover Band' }] },
        { title: 'Bohemian Rhapsody', score: 100, releases: [{ date: '2011' }], 'artist-credit': [{ name: 'Queen' }] },
      ],
      'Bohemian Rhapsody',
      'Queen',
    );
    expect(year).toEqual({ year: 1975, artist: 'Queen' });
    expect(earliestRecordingYear([], 'X', 'Y')).toBeNull();
  });

  it('uses the earliest Spotify release by the same artist', () => {
    const track = (id: string, name: string, artist: string, date: string) => ({ id, name, artists: [{ id: artist, name: artist }], album: { release_date: date } });
    expect(
      earliestTrackYear([track('1', 'Crazy - Remastered', 'Gnarls Barkley', '2016'), track('2', 'Crazy', 'Gnarls Barkley', '2006-03-13'), track('3', 'Crazy', 'Seal', '1990')], 'Crazy', 'Gnarls Barkley'),
    ).toEqual({ year: 2006, id: '2', artist: 'Gnarls Barkley' });
  });

  it('finds songs in the catalogue', () => {
    const row = CATALOG_ROWS[0];
    expect(catalogueMatch(row.title, row.artist)?.year).toBe(row.year);
  });

  it('plays only the kept songs that have a year', () => {
    const songs = candidateSongs([
      { videoId: 'a', title: 'Hey Brother', artist: 'Avicii', year: 2013, source: 'musicbrainz' },
      { videoId: 'b', title: 'Firestone', artist: 'Kygo', year: null, source: null },
      { videoId: 'c', title: 'Crazy', artist: 'Gnarls Barkley', year: 2006, source: 'catalogue', spotifyId: 'xyz', skip: true },
    ]);
    expect(songs).toEqual([{ id: 'yt:a', title: 'Hey Brother', artist: 'Avicii', year: 2013, youtubeId: 'a' }]);
  });
});
