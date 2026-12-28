import { describe, expect, it } from 'vitest';
import { fitBoards, maxRow, TEAM_GAP, TEAM_HEAD } from './fitBoards';

describe('fitBoards', () => {
  it('fits every team and card in the box, for any number of teams', () => {
    for (const [width, height] of [[600, 480], [680, 620], [900, 860], [1000, 1200]])
      for (let teams = 1; teams <= 8; teams++)
        for (let rows = 1; rows <= 21; rows++) {
          const { columns, row } = fitBoards(width, height, teams, rows);
          const lines = Math.ceil(teams / columns);
          expect(row).toBeGreaterThan(0);
          expect(lines * (TEAM_HEAD + rows * row) + (lines - 1) * TEAM_GAP).toBeLessThanOrEqual(height);
        }
  });

  it('puts three teams with long timelines side by side', () => {
    expect(fitBoards(680, 620, 3, 15).columns).toBe(3);
  });

  it('uses more than one line of teams while the timelines are short', () => {
    expect(fitBoards(680, 620, 6, 3).columns).toBeLessThan(6);
  });

  it('splits eight teams evenly rather than six and two', () => {
    expect([4, 8]).toContain(fitBoards(675, 587, 8, 11).columns);
  });

  it('does not blow up the cards when there are few', () => {
    expect(fitBoards(900, 860, 2, 2).row).toBeCloseTo(maxRow(860), 0);
  });

  it('copes with a box that is not measured yet', () => {
    expect(fitBoards(0, 0, 3, 5)).toEqual({ columns: 3, row: 0 });
  });
});
