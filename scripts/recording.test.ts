import { describe, expect, it } from 'vitest';
import { hasOtherPerformers, isOtherVersion } from './recording';

const track = (name: string, artists: string[], album = 'Album') => ({
  name,
  artists: artists.map((a) => ({ id: a, name: a })),
  album: { name: album, release_date: '2000' },
});

describe('isOtherVersion', () => {
  it('spots remixes, new recordings and tribute bands', () => {
    expect(isOtherVersion({ title: 'You Sexy Thing', artist: 'Hot Chocolate' }, track('You Sexy Thing - Ben Liebrand Remix', ['Hot Chocolate']))).toBe(true);
    expect(isOtherVersion({ title: 'Gypsy Woman', artist: 'Crystal Waters' }, track('Gypsy Woman - Re-Recorded', ['Crystal Waters']))).toBe(true);
    expect(isOtherVersion({ title: 'S.O.S.', artist: 'ABBA' }, track('S.O.S.', ['Abba Revival Band']))).toBe(true);
  });
  it('keeps originals, and songs that are remixes themselves', () => {
    expect(isOtherVersion({ title: 'S.O.S.', artist: 'ABBA' }, track('SOS', ['ABBA']))).toBe(false);
    expect(isOtherVersion({ title: 'Ignition (Remix)', artist: 'R. Kelly' }, track('Ignition - Remix', ['R. Kelly']))).toBe(false);
    expect(isOtherVersion({ title: 'Proud Mary', artist: 'Creedence Clearwater Revival' }, track('Proud Mary', ['Creedence Clearwater Revival']))).toBe(false);
  });
});

describe('hasOtherPerformers', () => {
  it('spots a cover that credits the original artist first', () => {
    expect(hasOtherPerformers({ artist: 'Little Richard' }, track('Tutti Frutti', ['Little Richard', 'The Brains', 'Danny B. Harvey']))).toBe(true);
    expect(hasOtherPerformers({ artist: 'Little Richard' }, track('Tutti Frutti', ['Little Richard']))).toBe(false);
  });
  it('accepts everyone in the song credit, and guests named in the title', () => {
    expect(hasOtherPerformers({ artist: 'Queen & David Bowie' }, track('Under Pressure', ['Queen', 'David Bowie']))).toBe(false);
    expect(hasOtherPerformers({ artist: 'Luis Fonsi' }, track('Despacito (feat. Daddy Yankee)', ['Luis Fonsi', 'Daddy Yankee']))).toBe(false);
  });
});
