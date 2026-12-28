/** Space between teams, in both directions (the gap of .tv-grid in styles.css). */
export const TEAM_GAP = 8;
/** What a team takes besides its cards: the name, padding and border (.tv-team in styles.css). */
export const TEAM_HEAD = 44;
/** Cards don't grow past this, however few there are: more on a very tall screen, seen from further away. */
export const maxRow = (height: number) => Math.max(68, height * 0.08);

/** A card about this size is comfortable to read from the sofa. */
const GOOD_ROW = 44;
const GOOD_WIDTH = 190;

/**
 * How to show every team's timeline in a box without scrolling: how many teams
 * go side by side, and the height of one card (with the gap under it) when the
 * longest timeline has `rows` cards. Picks the split with the most readable cards.
 */
export function fitBoards(width: number, height: number, teams: number, rows: number): { columns: number; row: number } {
  let best = { columns: Math.max(1, teams), row: 0, score: -1 };
  for (let columns = Math.max(1, teams); columns >= 1; columns--) {
    const lines = Math.ceil(teams / columns);
    const cardWidth = (width - (columns - 1) * TEAM_GAP) / columns;
    const row = ((height - (lines - 1) * TEAM_GAP) / lines - TEAM_HEAD) / Math.max(1, rows);
    // Past comfortable, more size doesn't help: then the most teams side by side wins.
    const tall = Math.min(1, row / GOOD_ROW);
    const wide = Math.min(1, cardWidth / GOOD_WIDTH);
    // The tighter side decides; between equals, the roomier other side.
    const score = Math.min(tall, wide) + (tall + wide) / 10;
    if (score > best.score) best = { columns, row, score };
  }
  return { columns: best.columns, row: Math.max(0, Math.min(maxRow(height), Math.floor(best.row * 10) / 10)) };
}

/**
 * How many teams share a line when each timeline is a row under the video. Goes by the
 * target rather than the cards so far, so the layout stays the same the whole game.
 */
export const stripColumns = (teams: number, targetCards: number) => (teams > 4 && targetCards <= 12 ? 2 : 1);
/** Cards in a row don't get wider than this. */
const MAX_CARD_WIDTH = 230;

/**
 * Timelines as rows under the video, `columns` teams per line: the width of the
 * team's name before its cards, and of one card (with the gap after it).
 */
export function fitStrips(width: number, columns: number, cards: number): { name: number; card: number } {
  const line = Math.max(0, (width - (columns - 1) * TEAM_GAP) / columns - 6);
  const name = Math.round(Math.min(220, Math.max(70, line * 0.12)));
  const card = Math.max(0, Math.min(MAX_CARD_WIDTH, (line - name) / Math.max(1, cards)));
  return { name, card: Math.floor(card * 10) / 10 };
}
