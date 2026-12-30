/**
 * Which music videos show the answer in the picture: the song's name, the
 * artist, the year, or the film, show, game or musical it is from. Those are
 * covered until the answer, and the cover says why.
 *
 * The videos that have been looked at are in src/data/catalog/videoAnswers.json,
 * by YouTube id, so songs that get their video from the daily job are covered too.
 */
import LOOKED_AT from '../data/catalog/videoAnswers.json';

export interface VideoAnswers {
  /** Shown the whole time: a still picture, such as a record cover, with the names on it. */
  whole: readonly string[];
  /** Shown in the video's first 5 seconds. */
  opening: readonly string[];
  /** Looked at, and doesn't show the answer, whatever `youtubeShowsTitle` says. */
  clear: readonly string[];
}

const sets = ({ whole, opening, clear }: VideoAnswers) => ({ whole: new Set(whole), opening: new Set(opening), clear: new Set(clear) });
const lookedAt = sets(LOOKED_AT);

/**
 * The picture gives the song away as it starts playing. `fromStart`: the song
 * plays from its beginning, so the video's first seconds are seen.
 */
export function givesAway(
  video: { youtubeId?: string; youtubeShowsTitle?: boolean },
  fromStart: boolean,
  known: { [K in keyof VideoAnswers]: ReadonlySet<string> } = lookedAt,
): boolean {
  const id = video.youtubeId;
  if (!id) return false;
  if (known.whole.has(id)) return true;
  if (fromStart && known.opening.has(id)) return true;
  return !!video.youtubeShowsTitle && !known.clear.has(id);
}
