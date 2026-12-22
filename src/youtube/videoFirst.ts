/**
 * Music videos on the game screen: a song with a music video plays as the
 * video (with its own sound), and any other song with the usual player, so
 * nothing is skipped. See "The TV screen" in README.md.
 */
import type { Song } from '../game/engine';
import { SongNotFoundError, type Playback, type PlaybackKind, type StartAt } from '../spotify/playback';

export function videoFirst(video: Playback, usual: Playback): Playback {
  let active = usual;
  let state: (playing: boolean) => void = () => {};
  let progress: Parameters<Playback['onProgress']>[0] = () => {};
  let unavailable: (error: SongNotFoundError) => void = () => {};
  // Each player reports only while it is the one playing.
  for (const p of [video, usual]) {
    p.onStateChange((playing) => p === active && state(playing));
    p.onProgress((pr) => p === active && progress(pr));
    p.onUnavailable?.((e) => p === active && unavailable(e));
  }
  return {
    get kind(): PlaybackKind {
      return active.kind;
    },
    get video() {
      return active === video;
    },
    async prepare(song: Song, startAt?: StartAt) {
      await active.pause().catch(() => {});
      if (song.youtubeId) {
        try {
          await video.prepare(song, startAt);
          active = video;
          return;
        } catch (e) {
          // A video that is gone or blocked: the song still plays the usual way.
          if (!(e instanceof SongNotFoundError)) throw e;
        }
      }
      active = usual;
      await usual.prepare(song, startAt);
    },
    play: () => active.play(),
    pause: () => active.pause(),
    stop: () => active.stop(),
    seek: (ms) => active.seek(ms),
    onStateChange(cb) {
      state = cb;
    },
    onProgress(cb) {
      progress = cb;
    },
    onUnavailable(cb) {
      unavailable = cb;
    },
    // Only when the player playing now can be turned down (Spotify's embed can't).
    get setVolume() {
      return active.setVolume?.bind(active);
    },
    destroy() {
      video.destroy();
      usual.destroy();
    },
  };
}
