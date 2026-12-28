/**
 * Where the music comes from: Spotify, YouTube's sound without a picture, or
 * music videos. The host picks it before the game (Setup) and can switch
 * during it (Game), on the TV screen too.
 */
import type { Song } from '../game/engine';
import type { PlaybackKind } from '../spotify/playback';

export type Sound = 'spotify' | 'youtube' | 'video';
export const SOUNDS: Sound[] = ['spotify', 'youtube', 'video'];

/** Whether the host wants music videos: null until chosen, and then only the TV screen shows them. */
export type Videos = 'on' | 'off' | null;
const KEY = 'mq.sound';
/** What was saved before the choice covered the TV screen: only "on" was a choice for both screens. */
const OLD_KEY = 'mq.videos';

export function savedVideos(): Videos {
  const saved = localStorage.getItem(KEY);
  if (saved === 'on' || saved === 'off') return saved;
  return localStorage.getItem(OLD_KEY) === 'on' ? 'on' : null;
}
export const saveVideos = (videos: 'on' | 'off') => localStorage.setItem(KEY, videos);

export const showsVideos = (videos: Videos, tv: boolean) => (videos ? videos === 'on' : tv);

export const soundOf = (mode: PlaybackKind, videoMode: boolean): Sound => (videoMode ? 'video' : mode === 'youtube' ? 'youtube' : 'spotify');

/** Whether the song can be played from there. Without a login, Spotify only plays songs with a known id. */
export const playsFrom = (sound: Sound, song: Pick<Song, 'spotifyId' | 'youtubeId'>, loggedIn: boolean) =>
  sound === 'spotify' ? loggedIn || !!song.spotifyId : !!song.youtubeId;
