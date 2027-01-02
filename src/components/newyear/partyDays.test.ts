import { expect, it } from 'vitest';
import { isNewYearSeason } from './partyDays';

it('has its New Year look from 27 December to 3 January in Sweden, every year', () => {
  for (const year of [2026, 2027, 2030]) {
    expect(isNewYearSeason(new Date(`${year}-12-26T22:59:00Z`))).toBe(false);
    expect(isNewYearSeason(new Date(`${year}-12-26T23:01:00Z`))).toBe(true);
    expect(isNewYearSeason(new Date(`${year}-12-31T12:00:00Z`))).toBe(true);
    expect(isNewYearSeason(new Date(`${year}-01-03T22:59:00Z`))).toBe(true);
    expect(isNewYearSeason(new Date(`${year}-01-03T23:01:00Z`))).toBe(false);
  }
});
