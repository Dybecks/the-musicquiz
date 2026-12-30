import { describe, expect, it } from 'vitest';
import { fitBoards, fitRecap, fitStrips, maxRecapLine, maxRow, RECAP_EDGE, RECAP_NAME, stripColumns, TEAM_GAP, TEAM_HEAD } from './fitBoards';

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

describe('fitStrips', () => {
  it('fits the name and every card on the line', () => {
    for (const width of [800, 1360, 1870])
      for (const columns of [1, 2])
        for (let cards = 1; cards <= 21; cards++) {
          const { name, card } = fitStrips(width, columns, cards);
          expect(card).toBeGreaterThan(0);
          expect(columns * (name + cards * card) + (columns - 1) * TEAM_GAP).toBeLessThanOrEqual(width);
        }
  });

  it('puts many teams two on a line, unless their timelines get long', () => {
    expect(stripColumns(4, 10)).toBe(1);
    expect(stripColumns(5, 10)).toBe(2);
    expect(stripColumns(5, 15)).toBe(1);
  });
});

describe('fitRecap', () => {
  it('fits every team and card in the box', () => {
    for (const [width, height] of [[390, 100], [600, 150], [670, 260], [930, 390]])
      for (let teams = 1; teams <= 8; teams++)
        for (let cards = 1; cards <= 21; cards++) {
          const { columns, name, card, line, lines, above } = fitRecap(width, height, teams, cards);
          expect(card).toBeGreaterThan(0);
          expect(columns * (name + Math.ceil(cards / lines) * card) + (columns - 1) * TEAM_GAP).toBeLessThanOrEqual(width);
          expect(Math.ceil(teams / columns) * (lines * line + RECAP_EDGE + (above ? RECAP_NAME : 0))).toBeLessThanOrEqual(height + 0.01);
        }
  });

  it('stays small when there are few cards', () => {
    for (let teams = 1; teams <= 3; teams++) {
      const { card, line } = fitRecap(919, 372, teams, 2);
      expect(line).toBeLessThanOrEqual(maxRecapLine(372));
      expect(card).toBeLessThan(170);
    }
  });

  it('keeps the years readable for eight teams with long timelines on a small computer', () => {
    const { card, line } = fitRecap(500, 200, 8, 15);
    expect(Math.min(line * 0.68, card * 0.31)).toBeGreaterThan(7.5);
  });

  it('puts the names above the cards when teams share the width', () => {
    expect(fitRecap(700, 280, 3, 8).above).toBe(true);
    expect(fitRecap(700, 280, 1, 8).above).toBe(false);
  });

  it('keeps short timelines on one line and breaks long ones', () => {
    expect(fitRecap(670, 260, 3, 5).lines).toBe(1);
    expect(fitRecap(670, 260, 3, 15).lines).toBeGreaterThan(1);
  });
});
