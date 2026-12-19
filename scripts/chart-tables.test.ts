import { describe, expect, it } from 'vitest';
import { chartSongs, grid, quotedTitles } from './chart-tables';

describe('grid', () => {
  it('fills in cells that span rows and columns', () => {
    const rows = grid('<tr><th>A</th><th colspan="2">B</th></tr><tr><td rowspan="2">x</td><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr>');
    expect(rows.map((r) => r.map((c) => c.text))).toEqual([
      ['A', 'B', 'B'],
      ['x', '1', '2'],
      ['x', '3', '4'],
    ]);
  });
});

describe('quotedTitles', () => {
  it('reads one title, or both sides of a double A-side', () => {
    expect(quotedTitles('"Waterloo"')).toEqual(['Waterloo']);
    expect(quotedTitles('"Penny Lane" / "Strawberry Fields Forever" ‡')).toEqual(['Penny Lane', 'Strawberry Fields Forever']);
    expect(quotedTitles('Arrival')).toEqual([]);
  });
});

describe('chartSongs', () => {
  const table = (head: string, rows: string) => `<table class="wikitable"><tr>${head}</tr>${rows}</table>`;

  it('reads songs and skips unquoted album titles, with the year from the date', () => {
    const html =
      '<h2>1975–2006</h2>' +
      table(
        '<th>Date</th><th>Song title</th><th>Performer</th><th>Album title</th><th>Performer</th>',
        '<tr><td rowspan="2">14 November 1975</td><td>"Paloma Blanca"</td><td>George Baker Selection</td><td>Arrival</td><td>ABBA</td></tr>' +
          '<tr><td>Greatest Hits</td><td>ABBA</td></tr>',
      );
    expect(chartSongs(html)).toEqual([{ title: 'Paloma Blanca', artist: 'George Baker Selection', year: 1975 }]);
  });

  it('takes the year from the heading, else the page, and keeps the top rows only', () => {
    const rows = '<tr><td>1</td><td>"One"</td><td>A</td></tr><tr><td>2</td><td>"Two"</td><td>B</td></tr>';
    expect(chartSongs('<h3>1962</h3>' + table('<th>No.</th><th>Song</th><th>Artist(s)</th>', rows))).toHaveLength(2);
    expect(chartSongs(table('<th>No.</th><th>Title</th><th>Artist(s)</th>', rows), 1985, 1)).toEqual([{ title: 'One', artist: 'A', year: 1985 }]);
  });

  it('leaves out tables under a heading about albums, and tables without a song column', () => {
    const rows = '<tr><td>"X"</td><td>A</td></tr>';
    expect(chartSongs('<h2>Most weeks at number one on the albums chart</h2>' + table('<th>Album title</th><th>Performer</th>', rows), 2000)).toEqual([]);
    expect(chartSongs(table('<th>Artist</th><th>First entry</th>', '<tr><td>A</td><td>"X"</td></tr>'), 2000)).toEqual([]);
  });
});

describe('plain', () => {
  it('drops links to articles in other languages', async () => {
    const { plain } = await import('./chart-tables');
    expect(plain('<a>23</a> <span class="ilh-lang">[<a>sv</a>]</span>')).toBe('23');
  });
});
