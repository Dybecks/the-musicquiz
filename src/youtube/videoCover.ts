/**
 * When the music video is covered while the teams guess. YouTube's embedded
 * player shows the video's title and suggested videos when it isn't playing,
 * and many official videos show the artist and the song's name in a corner in
 * their first seconds and their credits or end screen in the last.
 */

/** The first seconds of a video, covered: many show the names in a corner then. */
export const OPENING_MS = 12_000;
/** The last seconds of a video, covered: credits, and YouTube's end screen with other videos. */
export const CLOSING_MS = 20_000;

export interface CoverInput {
  /** Shown all the time, unless the game mode waits for the answer or the picture gives the song away. */
  always?: boolean;
  /** The host asked to see this song's video although it gives the song away. */
  anyway?: boolean;
  /** The teams are guessing (the answer isn't shown yet). */
  guessing: boolean;
  /** The video waits for the answer: chosen so, or the game mode asks for the song's name. */
  atAnswer: boolean;
  /** The picture gives the song away where it starts playing (see givesAway in videoAnswers.ts). */
  showsTitle?: boolean;
  playing: boolean;
  positionMs: number;
  /** 0 while unknown. */
  durationMs: number;
}

/** Why the video is covered now, to say so on the cover; null when it shows. */
export type CoverReason = 'answer' | 'title' | 'paused' | 'opening' | 'closing';

export function coverReason({ always, anyway, guessing, atAnswer, showsTitle, playing, positionMs, durationMs }: CoverInput): CoverReason | null {
  if (!guessing) return null;
  if (atAnswer) return 'answer';
  if (showsTitle && !anyway) return 'title';
  if (always) return null;
  if (!playing) return 'paused';
  if (positionMs < OPENING_MS) return 'opening';
  return durationMs > 0 && durationMs - positionMs < CLOSING_MS ? 'closing' : null;
}

export const videoCovered = (input: CoverInput): boolean => coverReason(input) !== null;

/** Whole seconds until the opening cover lifts, at least 1. */
export const secondsToVideo = (positionMs: number): number => Math.max(1, Math.ceil((OPENING_MS - positionMs) / 1000));
