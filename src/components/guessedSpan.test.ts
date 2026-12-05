import { describe, expect, it } from 'vitest';
import { guessedSpan } from './Game';
import { en } from '../i18n/en';
import type { Song } from '../game/engine';

const card = (year: number) => ({ id: String(year), year, title: 't', artist: 'a' }) as Song;
const cards = [card(1964), card(1990)];

describe('guessedSpan', () => {
  it('names the years around the guessed spot', () => {
    expect(guessedSpan(cards, 0, en.game)).toBe('before 1964');
    expect(guessedSpan(cards, 1, en.game)).toBe('between 1964 and 1990');
    expect(guessedSpan(cards, 2, en.game)).toBe('after 1990');
  });
  it('shows nothing without a spot or a timeline', () => {
    expect(guessedSpan(cards, -1, en.game)).toBeNull();
    expect(guessedSpan([], 0, en.game)).toBeNull();
  });
});
