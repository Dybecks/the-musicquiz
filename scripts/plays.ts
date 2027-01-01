/** Reads the numbers off kworb.net's pages, for scripts/song-plays.ts. */

const letters = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&quot;/g, '')
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}]/gu, '');

const artistKey = (name: string) => letters(name.replace(/^the /i, ''));

/** The names to look an artist up by: as written, then each of those who made the song together. */
export const artistKeys = (artist: string): string[] => [
  ...new Set([artist, ...artist.split(/ feat\.? | ft\.? | featuring | & |, | x | och | and | with /i)].map(artistKey).filter(Boolean)),
];

/** Another recording than the hit, by what stands after the title. A mix named by its year ("2024 Remix") is the original cleaned up. */
const OTHER = /\b(live|remix|rmx|acoustic|unplugged|instrumental|karaoke|demo|cover|taylor's|sped up|slowed|orchestral|piano|a cappella|acapella|session|sessions|rehearsal|take \d+|reprise|re-?recorded|commentary|interlude|dub|remixed|megamix|medley|mashup|extended)\b/i;
const isOther = (rest: string) => OTHER.test(rest.replace(/\b(19|20)\d\d (stereo )?(re)?mix\b/gi, ''));

/** A title without what says which release it is: "Heroes - 2017 Remaster" and "Heroes" are one song, "Heroes - Live" is another. */
export const titleKey = (title: string): string =>
  letters(
    title
      .replace(/\s*[([](feat\.?|ft\.?|with) [^)\]]*[)\]]/gi, '')
      .replace(/\s*[([][^)\]]*\b(remaster(ed)?|single version|album version|radio edit)\b[^)\]]*[)\]]/gi, '')
      .replace(/\s+[-–] [^-–]*\b(remaster(ed)?|single version|album version|radio edit|original mix)\b.*$/i, (rest) => (isOther(rest) ? rest : '')),
  );

/** kworb's artists by name (see artistKeys). Two artists can share a name. */
export function parseArtists(html: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [, id, name] of html.matchAll(/artist\/(\w+)_songs\.html">([^<]+)</g)) out.set(artistKey(name), [...(out.get(artistKey(name)) ?? []), id]);
  return out;
}

export interface Listed {
  id: string;
  title: string;
  streams: number;
}

const count = (text: string) => Number(text.replace(/,/g, ''));

export const parseSongs = (html: string): Listed[] =>
  [...html.matchAll(/track\/(\w+)"[^>]*>([^<]*)<\/a><\/div><\/td><td>([\d,]+)</g)].map(([, id, title, streams]) => ({ id, title, streams: count(streams) }));

/** The title alone, without a dash or brackets after it: "What Is Love - 7\" Mix" is "What Is Love". */
const bareTitle = (title: string) => title.replace(/&#0?39;|’/g, "'").replace(/,? Pts?\. .*$/, '').replace(/\s+[-–] .*$/, '').replace(/(?<=\S)\s*[([].*$/, '');

/**
 * The streams of a song: of its own track, or of another release of the same recording by the same
 * artist when that has more. Spotify counts some releases apart, and the one in the catalogue isn't always the big one.
 */
export function streamsOf(song: { id: string; title: string }, list: readonly Listed[]): number | null {
  const key = titleKey(song.title);
  const bare = letters(bareTitle(song.title));
  const own = bare === key;
  const rest = (title: string) => title.replace(/&#0?39;|’/g, "'").slice(bareTitle(title).length);
  const same = (s: Listed) => s.id === song.id || titleKey(s.title) === key || (own && letters(bareTitle(s.title)) === bare && !isOther(rest(s.title)));
  return Math.max(0, ...list.filter(same).map((s) => s.streams)) || null;
}

/** All views so far on a video's page (the table there is views a day). */
export function parseVideo(html: string): number | null {
  const total = /Total views: ([\d,]+)/.exec(html);
  return total ? count(total[1]) : null;
}
