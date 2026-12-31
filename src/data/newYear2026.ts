import type { Song } from '../game/engine';

/**
 * The songs of the New Year quiz: three big hits for each month of 2026 in Sweden, the most
 * played first, and how many times each was streamed that month.
 *
 * The order holds in two sources, read 2026-12-31:
 * - Sverigetopplistan's weekly singles chart, sverigetopplistan.se/chart/41 (places)
 * - Spotify's weekly chart for Sweden, kept by kworb.net/spotify/track/<id>.html (streams)
 *
 * Both count weeks from Friday to Thursday, and a week belongs to the month most of its days are
 * in. `streams` is the sum of those weeks on Spotify in Sweden. December ends with the week to
 * the 24th. kworb.net has no weeks from January for 'Lush Life', so it has no number: its place
 * is from Sverigetopplistan, where it was in the top four all month and first for two weeks.
 *
 * Children's music (Humlan Djojj, Babblarna) is left out, and a song is only in one month, so
 * the three aren't always the month's exact top three. Songs whose order the two sources don't
 * agree on are never in the same month.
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

export const CHART_2026: ChartMonth[] = [
  {
    month: 1,
    songs: [
      song('Lush Life', 'Zara Larsson', 2015, '1rIKgCH4H52lrvDcz50hS8', 'tD4HCZe-tew'),
      song('Raindance', 'Dave & Tems', 2025, '3oTuTpF1F3A7rEC6RKsMRz', 'SOJpE1KMUbo'),
      song('Midnight Sun', 'Zara Larsson', 2025, '1qRV1dKLOfH1s00b9J2LUQ', 'uvY8fdgezLQ'),
    ],
    streams: [null, 2_349_273, 1_522_501],
  },
  {
    month: 2,
    songs: [
      song('Rakt in i elden', 'Brandsta City Släckers', 2026, '65xzEd5KnACVqZ6sDHMEuw', '2q1h-8hkwBA'),
      song('Iconic', 'A*Teens', 2026, '5FjvINvxiM03aNN7o1nUVc', '6InB7fvgD8o'),
      song('Copacabana Boy', 'Junior Lerin', 2026, '36WOwjDaRzxOK1eE6XqdWf', '9o4qa-lxU2c'),
    ],
    streams: [2_943_994, 2_769_330, 2_513_531],
  },
  {
    month: 3,
    songs: [
      song('My System', 'Felicia', 2026, '1XmLPHkuv95o5NUodggzfv', 'hQt-ZCGVVW4'),
      song('Delulu', 'Lilla Al-Fadji', 2026, '30xAneAHxuzOE7MPZ1mssU', 'DRiL2wizEEk'),
      song("Viva l'amor", 'Medina', 2026, '7AfJuBQaZQxmKDofbP73TT', '563bQMyaKt8'),
    ],
    streams: [6_508_400, 5_263_855, 4_622_744],
  },
  {
    month: 4,
    songs: [
      song('Stateside', 'PinkPantheress & Zara Larsson', 2025, '1DwscornXpj8fmOmYVlqZt', 'lIxQe1R5hs0'),
      song('iloveitiloveitiloveit', 'Bella Kay', 2026, '5IMpnpD0tQVcqWlVIgtAtV', 'GAKyAs1Yroo'),
      song('Fel på dig', 'Bolaget & Dante', 2026, '4UGJVXMoSyTUl61OdVJ3N0', 'wxt4dvND_ac'),
    ],
    streams: [2_243_316, 2_092_071, 1_683_541],
  },
  {
    month: 5,
    songs: [
      song('Bangaranga', 'Dara', 2026, '6SvlfrQYzUsW5UQUpUpy26', 'J3oGYo_mekw'),
      song('Leva för alltid', 'Thomas Stenström', 2026, '29LodsetZFyeTG00AJUoJz', 'U67Ahq4FUXQ'),
      song('Liekinheitin', 'Linda Lampenius & Pete Parkkonen', 2026, '0k2NxIVax5tnGSCeruFyEL', '9bfwNIYb96Q'),
    ],
    streams: [1_841_276, 1_047_640, 998_339],
  },
  {
    month: 6,
    songs: [
      song('När vi gräver guld i USA', 'Tjuvjakt, Simon Strömstedt & Julia Glenmark', 2026, '3vKjA3z6VhX5A6kppUOkHV', 'O4BGzrPYgIw'),
      song('Atom', 'Victor Leksell & Lovet', 2026, '24j5pHISv4r7Au45ueiZ8r', 'TuQhrHyzKWw'),
      song('Vi är gul och blå', "Rasmus Gozzi, Fröken Snusk & Edi'Vibz", 2026, '5AGNs0W1DKuYWzGa9ilP1K', '9b4nzWjMNvc'),
    ],
    streams: [4_020_901, 3_170_016, 2_019_437],
  },
  {
    month: 7,
    songs: [
      song('Dai Dai', 'Shakira & Burna Boy', 2026, '0kosUz0jePvjiz4ctmR6wL', 'fcnDmrtj6Sk'),
      song('Det ligger nåt i luften', 'Bolaget', 2026, '4okV0gcEkY1BlqQNDvaQCw', '81EOq-abbOw'),
      song('Kygo Jo', 'Kygo, Flow Kingz & JMK feat. Lyng', 2026, '3ExrDwHbhBZYurE2AOC1rL', 'zqF4VeAjoNg'),
    ],
    streams: [3_266_165, 1_614_975, 1_454_664],
  },
  {
    month: 8,
    songs: [
      song('Tänk om', 'Victor Leksell & Molly Sandén', 2026, '1HUiVQFHxfb3ZYoFletQV0', 'i8AmPn904TE'),
      song('Matadoren', 'Yasin', 2026, '7csipHDyLCVoXOhbuQa3Iq', 'nyc4nEE-og4'),
      song("Choosin' Texas", 'Ella Langley', 2025, '7scFxt9VhL4FJwuPSfRlfN', 'hLOheGDwD_0'),
    ],
    streams: [2_272_052, 1_773_087, 1_442_319],
  },
  {
    month: 9,
    songs: [
      song('Om du frågar Nooshi', 'Fröken Snusk, Rasmus Gozzi & Louise Andersson Bodin', 2026, '7wKrYt6EUpRLhWQVNNjjsn', 'mvVTFpKK8nk'),
      song('Azalea', 'Victor Leksell', 2026, '0Dkp8CfJx2xSEaIuX8F2hx', 'J1Rxp63vdEo'),
      song('Happiness Is So Sad', 'Swedish House Mafia & Lykke Li', 2026, '5Vz9XUiw2emOIRLobTMEkD', 'bkeYOAbPCYg'),
    ],
    streams: [2_852_574, 1_538_265, 1_368_184],
  },
  {
    month: 10,
    songs: [
      song('Housewife', 'Tate McRae', 2026, '2sFepQNyl1WjpROruP8bJ0', 'DPEodkHzH-s'),
      song('Tuffe Lisa', 'MadMaxCUX', 2026, '32XAMAoazi8CHNnXWLC9bJ', 'DcZ7bW2bb1Q'),
      song('Patient Zero', 'Taylor Swift', 2026, '11hcBLPtbMp4aQI6zGQLub', 'BpR280fXISA'),
    ],
    streams: [1_575_636, 1_326_505, 1_044_616],
  },
  {
    month: 11,
    songs: [
      song('Mayday', 'Keisha', 2026, '7vIfj1zbmxoJpfByPsLAfa', 'rTDcKNMWDss'),
      song('Babydoll', 'Jamie Miller', 2026, '1o9mAOmNm3wT2NdyGV1Ard', 'HQoB61gvVOw'),
      song('Superman', 'Anis Don Demina feat. Pontus', 2026, '47XWjDpf3JyAs6GIks6qIB', 'zox7UYTdBic'),
    ],
    streams: [3_164_658, 2_606_043, 1_795_515],
  },
  {
    month: 12,
    songs: [
      song('Last Christmas', 'Wham!', 1984, '2FRnf9qhLbvw8fu4IBXx78', 'bwNV7TAWN3M'),
      song('All I Want for Christmas Is You', 'Mariah Carey', 1994, '0bYg9bo50gSsH3LtXe2SQn', 'rNp4aBz9Jww'),
      song("Rockin' Around the Christmas Tree", 'Brenda Lee', 1958, '2EjXfH91m7f8HiJN1yQg97', 'RLpr0zVFwMg'),
    ],
    streams: [4_469_377, 4_010_236, 2_287_162],
  },
];
