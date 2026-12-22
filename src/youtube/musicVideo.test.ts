import { describe, expect, it } from 'vitest';
import { bestVideo, durationSeconds, showsTitle, unplayableReason, videoScore, type YouTubeVideo } from './musicVideo';
import { CATALOG_ROWS } from '../data/catalog';

const video = (id: string, title: string, channel: string, extra: Partial<YouTubeVideo> = {}): YouTubeVideo => ({
  id,
  snippet: { title, channelTitle: channel },
  status: { embeddable: true, privacyStatus: 'public', uploadStatus: 'processed' },
  contentDetails: { duration: 'PT3M30S' },
  ...extra,
});

describe('music videos', () => {
  it('reads durations', () => {
    expect(durationSeconds('PT3M45S')).toBe(225);
    expect(durationSeconds('PT1H2M')).toBe(3720);
    expect(durationSeconds('PT59S')).toBe(59);
    expect(durationSeconds(undefined)).toBeNull();
  });

  it('only keeps videos that can be shown in Sweden', () => {
    expect(unplayableReason(video('a', 'x', 'y'))).toBeNull();
    expect(unplayableReason(video('a', 'x', 'y', { status: { embeddable: false } }))).toBe('not embeddable');
    expect(unplayableReason(video('a', 'x', 'y', { status: { privacyStatus: 'private' } }))).toBe('private');
    expect(unplayableReason(video('a', 'x', 'y', { contentDetails: { regionRestriction: { blocked: ['SE', 'NO'] } } }))).toBe('blocked in SE');
    expect(unplayableReason(video('a', 'x', 'y', { contentDetails: { regionRestriction: { allowed: ['US'] } } }))).toBe('blocked in SE');
    expect(unplayableReason(video('a', 'x', 'y', { contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } }))).toBe('age-restricted');
    expect(unplayableReason(video('a', 'x', 'y', { contentDetails: { duration: 'PT1H5M' } }))).toBe('3900 s long');
  });

  const song = { title: 'Dancing Queen', artist: 'ABBA' };

  it('needs the right song and artist', () => {
    expect(videoScore('ABBA - Dancing Queen (Official Music Video Remastered)', 'ABBA', song)).not.toBeNull();
    expect(videoScore('Dancing Queen', 'ABBA - Topic', song)).not.toBeNull();
    expect(videoScore('ABBA: Dancing Queen [OFFICIAL VIDEO]', 'Some Label', song)).not.toBeNull();
    expect(videoScore('Some Band: Dancing Queen', 'Some Label', song)).toBeNull();
    expect(videoScore('ABBA - Waterloo (Official Music Video)', 'ABBA', song)).toBeNull();
    expect(videoScore('Dancing Queen', 'Some Band - Topic', song)).toBeNull();
  });

  it('leaves out other versions, unless the word is in the title', () => {
    expect(videoScore('ABBA - Dancing Queen (Live at Wembley Arena)', 'ABBA', song)).toBeNull();
    expect(videoScore('Dancing Queen - ABBA (Piano Cover)', 'PianoGuy', song)).toBeNull();
    expect(videoScore('ABBA - Dancing Queen (Karaoke Version)', 'Sing King', song)).toBeNull();
    expect(videoScore('Oasis - Live Forever (Official Video)', 'Oasis', { title: 'Live Forever', artist: 'Oasis' })).not.toBeNull();
  });

  it('puts the official video first and lyric videos last', () => {
    const picked = bestVideo(
      [
        video('lyrics', 'ABBA - Dancing Queen (Lyrics)', 'LyricsWorld'),
        video('topic', 'Dancing Queen', 'ABBA - Topic'),
        video('official', 'ABBA - Dancing Queen (Official Music Video)', 'ABBA'),
      ],
      song,
    );
    expect(picked?.id).toBe('official');
    expect(bestVideo([video('lyrics', 'ABBA - Dancing Queen (Lyrics)', 'LyricsWorld'), video('topic', 'Dancing Queen', 'ABBA - Topic')], song)?.id).toBe('topic');
  });

  it('skips videos that cannot be shown', () => {
    const blocked = video('official', 'ABBA - Dancing Queen (Official Music Video)', 'ABBA', { status: { embeddable: false } });
    expect(bestVideo([blocked, video('topic', 'Dancing Queen', 'ABBA - Topic')], song)?.id).toBe('topic');
    expect(bestVideo([blocked], song)).toBeNull();
  });

  it('saved videos are YouTube ids, each used once', () => {
    const ids = CATALOG_ROWS.flatMap((r) => (r.youtube ? [r.youtube] : []));
    for (const id of ids) expect(id).toMatch(/^[\w-]{11}$/);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});

describe('showsTitle', () => {
  const v = (title: string, channelTitle: string) => ({ id: 'x', snippet: { title, channelTitle } });
  it('marks lyric videos and still pictures', () => {
    expect(showsTitle(v('Africa', 'Toto - Topic'))).toBe(true);
    expect(showsTitle(v('Toto - Africa (Lyrics)', 'Some Channel'))).toBe(true);
    expect(showsTitle(v('Toto - Africa (Sing-Along)', 'Some Channel'))).toBe(true);
    expect(showsTitle(v('Toto - Africa (Official Audio)', 'TotoVEVO'))).toBe(true);
  });
  it('leaves music videos alone', () => {
    expect(showsTitle(v('Toto - Africa (Official HD Video)', 'TotoVEVO'))).toBe(false);
  });
});
