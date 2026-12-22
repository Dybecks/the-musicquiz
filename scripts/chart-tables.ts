/**
 * Reads songs out of Wikipedia's chart tables (number ones, year-end lists, top tens): every
 * table with a song column and an artist column. Pure functions, no network, so they can be tested.
 *
 * Songs are the quoted titles ("Waterloo"); album titles aren't quoted, so tables that mix the two
 * (Sweden's number ones list both) only give songs. Cells that span several rows or columns are
 * filled in, so a row whose date or artist comes from the row above still reads right.
 */

export interface ChartSong {
  title: string;
  artist: string;
  /** The year the song entered or topped the chart. */
  year: number;
  /** The highest place it reached and the weeks it spent in the list, where the table says. */
  peak?: number;
  weeks?: number;
}

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** A cell's text: no tags, no footnote marks, one space between words. */
export const plain = (html: string) =>
  decode(
    html
      .replace(/<sup[\s\S]*?<\/sup>/g, '')
      .replace(/<style[\s\S]*?<\/style>/g, '')
      .replace(/<br\s*\/?>/g, ' ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[“”]/g, '"')
    // Links to another language's article: "23 [sv]".
    .replace(/\s*\[[a-z]{2,3}\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

interface Cell {
  th: boolean;
  text: string;
}

/** A table as a full grid: a cell spanning rows or columns is repeated in each place it covers. */
export function grid(tableHtml: string): Cell[][] {
  const out: Cell[][] = [];
  const pending: { col: number; left: number; cell: Cell }[] = [];
  for (const tr of tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const row: Cell[] = [];
    // Cells carried down from rows above.
    for (const p of pending) if (p.left > 0) row[p.col] = p.cell;
    let col = 0;
    for (const c of tr[1].matchAll(/<(t[hd])([^>]*)>([\s\S]*?)<\/t[hd]>/g)) {
      while (row[col]) col++;
      const attr = (name: string) => Number(c[2].match(new RegExp(`${name}="?(\\d+)`))?.[1] ?? 1);
      const cell = { th: c[1] === 'th', text: plain(c[3]) };
      const span = Math.max(1, Math.min(attr('colspan'), 20));
      const down = Math.max(1, Math.min(attr('rowspan'), 500));
      for (let k = 0; k < span; k++) {
        row[col + k] = cell;
        if (down > 1) pending.push({ col: col + k, left: down, cell });
      }
      col += span;
    }
    for (const p of pending) p.left--;
    for (let i = pending.length - 1; i >= 0; i--) if (pending[i].left <= 0) pending.splice(i, 1);
    out.push(Array.from(row, (c) => c ?? { th: false, text: '' }));
  }
  return out;
}

const YEAR = /\b(19[0-9]\d|20\d\d)\b/;
const heading = (t: string) => t.toLowerCase().replace(/\[[^\]]*\]/g, '').trim();
const isSongColumn = (t: string) => /\b(song|single|title)s?\b/.test(heading(t)) && !/^album/.test(heading(t));
const isArtistColumn = (t: string) => /\b(artist|performer)/.test(heading(t));
const isPeakColumn = (t: string) => /^(peak|peak position|highest position)$/.test(heading(t));
const isWeeksColumn = (t: string) => /^weeks( in top ?\d+)?$/.test(heading(t).replace(/\s+/g, ' '));
const isDateColumn = (t: string) => /\b(date|entered|week ending|issue)/.test(heading(t));

/** The quoted titles in a cell: one, or two for a double A-side ("Penny Lane" / "Strawberry Fields Forever"). */
export function quotedTitles(text: string): string[] {
  return [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1].replace(/[◇◁▷†‡*♦]/g, '').trim()).filter(Boolean);
}

/**
 * Every song in the page's chart tables. A row's year comes from its date cell, else from the
 * heading the table stands under, else `pageYear` (the year in the page's title). Tables under
 * a heading about albums are left out. `top` keeps only the first rows of each table (a year-end
 * list's top 40). `maxPeak` keeps only songs that reached that place or higher, in tables with a peak column.
 */
export function chartSongs(html: string, pageYear?: number, top = Infinity, maxPeak = Infinity): ChartSong[] {
  const out: ChartSong[] = [];
  let section = '';
  for (const m of html.matchAll(/<h[234][^>]*>([\s\S]*?)<\/h[234]>|<table[^>]*class="[^"]*wikitable[^"]*"[^>]*>([\s\S]*?)<\/table>/g)) {
    if (m[1] !== undefined) {
      section = plain(m[1]);
      continue;
    }
    if (/album/i.test(section)) continue;
    const rows = grid(m[2]);
    const hi = rows.findIndex((r) => r.some((c) => c.th && isSongColumn(c.text)) && r.some((c) => c.th && isArtistColumn(c.text)));
    if (hi < 0) continue;
    const head = rows[hi].map((c) => c.text);
    const s = head.findIndex(isSongColumn);
    const a = head.findIndex((t, i) => i > s && isArtistColumn(t));
    if (a < 0) continue;
    const d = head.findIndex(isDateColumn);
    const p = head.findIndex(isPeakColumn);
    const w = head.findIndex(isWeeksColumn);
    const sectionYear = Number(section.match(YEAR)?.[1]) || undefined;
    let taken = 0;
    for (const r of rows.slice(hi + 1)) {
      if (r.every((c) => c.th) || !r[s] || !r[a]) continue;
      const titles = quotedTitles(r[s].text);
      const artist = r[a].text.replace(/[◇◁▷†‡*♦]/g, '').trim();
      if (!titles.length || !artist || artist.startsWith('"')) continue;
      const year = Number((d >= 0 ? r[d]?.text.match(YEAR)?.[1] : undefined) ?? NaN) || sectionYear || pageYear;
      if (!year) continue;
      const peak = p >= 0 ? Number.parseInt(r[p]?.text ?? '', 10) : NaN;
      const weeks = w >= 0 ? Number.parseInt(r[w]?.text ?? '', 10) : NaN;
      if (peak > maxPeak) continue;
      if (++taken > top) break;
      for (const title of titles)
        out.push({ title, artist, year, ...(Number.isFinite(peak) ? { peak } : {}), ...(Number.isFinite(weeks) ? { weeks } : {}) });
    }
  }
  return out;
}
