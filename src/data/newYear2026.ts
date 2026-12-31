import type { Song } from '../game/engine';

/**
 * The songs of the New Year quiz: the three most streamed in Sweden each month of 2026, and how
 * many times each was streamed that month. A song can be in several months.
 *
 * The order is Spotify's: the sum of the month's weeks on Spotify's weekly chart for Sweden, as
 * kept by kworb.net/spotify/track/<id>.html, read 2026-12-31. The weeks go from Friday to
 * Thursday, and a week belongs to the month most of its days are in. December ends with the week
 * to the 24th. Every place in the weekly top ten that could change a month's three is accounted for.
 *
 * - January: kworb.net lacks weeks for the month's biggest songs, so its order is from
 *   Sverigetopplistan (sverigetopplistan.se/chart/41), and it has no numbers.
 * - Children's music (Humlan Djojj, Babblarna) is left out.
 * - Versions that Sverigetopplistan counts as one song are added up ('Dracula'); 'När vi gräver
 *   guld i USA' has two places there, one for each recording.
 * - 'Olyckligt kär' by ALEX had enough streams for August, September and October, but isn't on
 *   Sverigetopplistan at all, so it is left out.
 */
export interface ChartMonth {
  /** 1 = January. */
  month: number;
  /** No. 1, no. 2 and no. 3. */
  songs: Song[];
  /** Streams on Spotify in Sweden that month, in the same order. Null: not known. */
  streams: (number | null)[];
}

const song = (title: string, artist: string, year: number, spotifyId: string, youtubeId: string): Song => ({ id: `sp:${spotifyId}`, title, artist, year, spotifyId, youtubeId });

/** Plays at the welcome and for the winner. */
export const GREETING_SONG: Song = song('Happy New Year', 'ABBA', 1980, '4oUfwAQJZGPufJHHzUNByB', '3Uo0JAUWijM');

const S = {
  ll: song('Lush Life', 'Zara Larsson', 2015, '1rIKgCH4H52lrvDcz50hS8', 'tD4HCZe-tew'),
  fate: song('The Fate of Ophelia', 'Taylor Swift', 2025, '1dosSsKwYF7hoQA2kuu6wI', 'ko70cExuzZM'),
  eob: song('End of Beginning', 'Djo', 2022, '3qhlB30KknSejmIvZZLjOD', 'xy3AcmW0lrQ'),
  my: song('My System', 'Felicia', 2026, '1XmLPHkuv95o5NUodggzfv', 'hQt-ZCGVVW4'),
  rakt: song('Rakt in i elden', 'Brandsta City Släckers', 2026, '65xzEd5KnACVqZ6sDHMEuw', '2q1h-8hkwBA'),
  ber: song('Berusade ord', 'noll2', 2026, '0RxBz475eVWbDQQwcY7DNa', 'gzq3SRwNQ58'),
  delu: song('Delulu', 'Lilla Al-Fadji', 2026, '30xAneAHxuzOE7MPZ1mssU', 'DRiL2wizEEk'),
  viva: song("Viva l'amor", 'Medina', 2026, '7AfJuBQaZQxmKDofbP73TT', '563bQMyaKt8'),
  state: song('Stateside', 'PinkPantheress & Zara Larsson', 2025, '1DwscornXpj8fmOmYVlqZt', 'lIxQe1R5hs0'),
  drac: song('Dracula', 'Tame Impala & Jennie', 2026, '5yvVYFDUpbnjcnRBgjwTzM', '0UPDBODtxzw'),
  beat: song('Beauty and a Beat', 'Justin Bieber & Nicki Minaj', 2012, '6QFCMUUq1T2Vf5sFUXcuQ7', 'Ys7-6_t7OEQ'),
  lig: song('Det ligger nåt i luften', 'Bolaget', 2026, '4okV0gcEkY1BlqQNDvaQCw', '81EOq-abbOw'),
  ny: song('När vi gräver guld i USA (2026)', 'Tjuvjakt, Simon Strömstedt & Julia Glenmark', 2026, '3vKjA3z6VhX5A6kppUOkHV', 'O4BGzrPYgIw'),
  org: song('När vi gräver guld i USA (1994)', 'Glenmark, Eriksson, Strömstedt', 1994, '3iAJRvvn8pywXZtvBNNP71', '7G-SO10WMFI'),
  dai: song('Dai Dai', 'Shakira & Burna Boy', 2026, '0kosUz0jePvjiz4ctmR6wL', 'fcnDmrtj6Sk'),
  won: song('Wonderwall', 'Oasis', 1995, '5qqabIl2vWzo9ApSC317sa', 'bx1Bh8ZvH84'),
  tank: song('Tänk om', 'Victor Leksell & Molly Sandén', 2026, '1HUiVQFHxfb3ZYoFletQV0', 'i8AmPn904TE'),
  great: song('Great Expectation', 'Sienna Spiro', 2026, '7ujApz6iFP3PmKIDGcaGbe', 'B452TVVco2Q'),
  noo: song('Om du frågar Nooshi', 'Fröken Snusk, Rasmus Gozzi & Louise Andersson Bodin', 2026, '7wKrYt6EUpRLhWQVNNjjsn', 'mvVTFpKK8nk'),
  aza: song('Azalea', 'Victor Leksell', 2026, '0Dkp8CfJx2xSEaIuX8F2hx', 'J1Rxp63vdEo'),
  house: song('Housewife', 'Tate McRae', 2026, '2sFepQNyl1WjpROruP8bJ0', 'DPEodkHzH-s'),
  may: song('Mayday', 'Keisha', 2026, '7vIfj1zbmxoJpfByPsLAfa', 'rTDcKNMWDss'),
  last: song('Last Christmas', 'Wham!', 1984, '2FRnf9qhLbvw8fu4IBXx78', 'bwNV7TAWN3M'),
  all: song('All I Want for Christmas Is You', 'Mariah Carey', 1994, '0bYg9bo50gSsH3LtXe2SQn', 'rNp4aBz9Jww'),
  triad: song('Tänd ett ljus', 'Triad', 1987, '0WeT9UnF79pGH5ohYHsnD9', 'w-Fw484lBeA'),
};

export const CHART_2026: ChartMonth[] = [
  {
    month: 1,
    songs: [S.ll, S.fate, S.eob],
    streams: [null, null, null],
  },
  {
    month: 2,
    songs: [S.my, S.rakt, S.ber],
    streams: [4_221_595, 2_943_994, 2_912_902],
  },
  {
    month: 3,
    songs: [S.my, S.delu, S.viva],
    streams: [6_508_400, 5_263_855, 4_622_744],
  },
  {
    month: 4,
    songs: [S.my, S.state, S.drac],
    streams: [2_291_151, 2_243_316, 2_135_478],
  },
  {
    month: 5,
    songs: [S.beat, S.my, S.ll],
    streams: [1_954_849, 1_940_268, 1_846_923],
  },
  {
    month: 6,
    songs: [S.lig, S.ny, S.org],
    streams: [4_328_459, 4_020_901, 3_615_705],
  },
  {
    month: 7,
    songs: [S.dai, S.won, S.lig],
    streams: [3_266_165, 1_619_682, 1_614_975],
  },
  {
    month: 8,
    songs: [S.dai, S.tank, S.great],
    streams: [3_243_883, 2_272_052, 2_004_742],
  },
  {
    month: 9,
    songs: [S.noo, S.dai, S.aza],
    streams: [2_852_574, 1_867_543, 1_538_265],
  },
  {
    month: 10,
    songs: [S.house, S.dai, S.great],
    streams: [1_575_636, 1_431_789, 1_345_668],
  },
  {
    month: 11,
    songs: [S.may, S.last, S.all],
    streams: [3_164_658, 2_792_040, 2_651_320],
  },
  {
    month: 12,
    songs: [S.last, S.all, S.triad],
    streams: [4_469_377, 4_010_236, 2_881_240],
  },
];
