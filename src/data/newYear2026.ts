import type { Song } from '../game/engine';

/**
 * The songs of the New Year quiz: three big hits for each month of 2026 in Sweden, the most
 * played first.
 *
 * From Sverigetopplistan's weekly singles chart (streams, sverigetopplistan.se/chart/41), read
 * 2026-12-31. A week counts for the month most of its days are in; a song is ranked by its
 * places over the month's weeks. Children's music (Humlan Djojj, Babblarna) is left out, and a
 * song is only in one month, so a hit that stayed for months is left out of the others. The
 * three are picked so that their order is clear, which means they are not always the exact top
 * three: 'Beauty and a Beat' and 'Billie Jean' were also big in May, 'Great
 * Expectation' in August and 'Storm II' in October.
 */
export interface ChartMonth {
  /** 1 = January. */
  month: number;
  /** No. 1, no. 2 and no. 3. */
  songs: Song[];
}

const song = (title: string, artist: string, year: number, spotifyId: string, youtubeId: string): Song => ({ id: `sp:${spotifyId}`, title, artist, year, spotifyId, youtubeId });

/** Plays at the welcome and for the winner. */
export const GREETING_SONG: Song = song('Happy New Year', 'ABBA', 1980, '4oUfwAQJZGPufJHHzUNByB', '3Uo0JAUWijM');

export const CHART_2026: ChartMonth[] = [
  {
    month: 1,
    songs: [
      song('Lush Life', 'Zara Larsson', 2015, '1rIKgCH4H52lrvDcz50hS8', 'tD4HCZe-tew'),
      song('The Fate of Ophelia', 'Taylor Swift', 2025, '1dosSsKwYF7hoQA2kuu6wI', 'ko70cExuzZM'),
      song('End of Beginning', 'Djo', 2022, '6491IiPC0Xu2Tng8DgQPhq', 'xy3AcmW0lrQ'),
    ],
  },
  {
    month: 2,
    songs: [
      song('Iconic', 'A*Teens', 2026, '5FjvINvxiM03aNN7o1nUVc', '6InB7fvgD8o'),
      song('Berusade ord', 'noll2', 2026, '0RxBz475eVWbDQQwcY7DNa', 'gzq3SRwNQ58'),
      song('Copacabana Boy', 'Junior Lerin', 2026, '36WOwjDaRzxOK1eE6XqdWf', '9o4qa-lxU2c'),
    ],
  },
  {
    month: 3,
    songs: [
      song('My System', 'Felicia', 2026, '1XmLPHkuv95o5NUodggzfv', 'hQt-ZCGVVW4'),
      song('Delulu', 'Lilla Al-Fadji', 2026, '30xAneAHxuzOE7MPZ1mssU', 'DRiL2wizEEk'),
      song("Viva l'amor", 'Medina', 2026, '7AfJuBQaZQxmKDofbP73TT', '563bQMyaKt8'),
    ],
  },
  {
    month: 4,
    songs: [
      song('Stateside', 'PinkPantheress & Zara Larsson', 2025, '5UBfLYnkImP1RKMMy4TGs8', 'lIxQe1R5hs0'),
      song('Dracula', 'Tame Impala & Jennie', 2026, '1NXbNEAcPvY5G1xvfN57aA', '0UPDBODtxzw'),
      song('iloveitiloveitiloveit', 'Bella Kay', 2026, '4ek0oGBCJal4Gxz8zEnMjn', 'GAKyAs1Yroo'),
    ],
  },
  {
    month: 5,
    songs: [
      song('Bangaranga', 'Dara', 2026, '6SvlfrQYzUsW5UQUpUpy26', 'J3oGYo_mekw'),
      song('Leva för alltid', 'Thomas Stenström', 2026, '4JlRBcVoFWmaGb7rNmv82G', 'U67Ahq4FUXQ'),
      song('Liekinheitin', 'Linda Lampenius & Pete Parkkonen', 2026, '0k2NxIVax5tnGSCeruFyEL', '9bfwNIYb96Q'),
    ],
  },
  {
    month: 6,
    songs: [
      song('När vi gräver guld i USA', 'Tjuvjakt, Simon Strömstedt & Julia Glenmark', 2026, '3vKjA3z6VhX5A6kppUOkHV', 'O4BGzrPYgIw'),
      song('Atom', 'Victor Leksell & Lovet', 2026, '24j5pHISv4r7Au45ueiZ8r', 'TuQhrHyzKWw'),
      song('Vi är gul och blå', "Rasmus Gozzi, Fröken Snusk & Edi'Vibz", 2026, '3Wr0BBDDsetzCM6qFcQ0TF', '9b4nzWjMNvc'),
    ],
  },
  {
    month: 7,
    songs: [
      song('Dai Dai', 'Shakira & Burna Boy', 2026, '0kosUz0jePvjiz4ctmR6wL', 'fcnDmrtj6Sk'),
      song('Det ligger nåt i luften', 'Bolaget', 2026, '4okV0gcEkY1BlqQNDvaQCw', '81EOq-abbOw'),
      song('Kygo Jo', 'Kygo, Flow Kingz & JMK feat. Lyng', 2026, '3ExrDwHbhBZYurE2AOC1rL', 'zqF4VeAjoNg'),
    ],
  },
  {
    month: 8,
    songs: [
      song('Tänk om', 'Victor Leksell & Molly Sandén', 2026, '1HUiVQFHxfb3ZYoFletQV0', 'i8AmPn904TE'),
      song('Matadoren', 'Yasin', 2026, '7rorbMNPjLsuK2kNA8gVw3', 'nyc4nEE-og4'),
      song("Choosin' Texas", 'Ella Langley', 2025, '5KOQfgKcyu5pV5lZXfcAGh', 'hLOheGDwD_0'),
    ],
  },
  {
    month: 9,
    songs: [
      song('Om du frågar Nooshi', 'Fröken Snusk, Rasmus Gozzi & Louise Andersson Bodin', 2026, '7wKrYt6EUpRLhWQVNNjjsn', 'mvVTFpKK8nk'),
      song('Azalea', 'Victor Leksell', 2026, '0Dkp8CfJx2xSEaIuX8F2hx', 'J1Rxp63vdEo'),
      song('Happiness Is So Sad', 'Swedish House Mafia & Lykke Li', 2026, '5Vz9XUiw2emOIRLobTMEkD', 'bkeYOAbPCYg'),
    ],
  },
  {
    month: 10,
    songs: [
      song('Housewife', 'Tate McRae', 2026, '2sFepQNyl1WjpROruP8bJ0', 'DPEodkHzH-s'),
      song('Tuffe Lisa', 'MadMaxCUX', 2026, '32XAMAoazi8CHNnXWLC9bJ', 'DcZ7bW2bb1Q'),
      song('Patient Zero', 'Taylor Swift', 2026, '49JeKZqejPtqJKpK7x9Ew4', 'BpR280fXISA'),
    ],
  },
  {
    month: 11,
    songs: [
      song('Mayday', 'Keisha', 2026, '40juemskqjsUrZwLaKxoV6', 'rTDcKNMWDss'),
      song('Babydoll', 'Jamie Miller', 2026, '1o9mAOmNm3wT2NdyGV1Ard', 'HQoB61gvVOw'),
      song('Superman', 'Anis Don Demina feat. Pontus', 2026, '47XWjDpf3JyAs6GIks6qIB', 'zox7UYTdBic'),
    ],
  },
  {
    month: 12,
    songs: [
      song('Last Christmas', 'Wham!', 1984, '77nF1t4qesuOJRd8lbIzNX', 'bwNV7TAWN3M'),
      song('All I Want for Christmas Is You', 'Mariah Carey', 1994, '0bYg9bo50gSsH3LtXe2SQn', 'rNp4aBz9Jww'),
      song("Rockin' Around the Christmas Tree", 'Brenda Lee', 1958, '3KG7C1Tf1deePbHPLN9egJ', 'RLpr0zVFwMg'),
    ],
  },
];
