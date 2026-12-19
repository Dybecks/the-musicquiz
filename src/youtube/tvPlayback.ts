/**
 * The TV screen's player: songs with a music video (`youtubeId`) play as the
 * video, with its own sound, and the rest play as usual (`base`). Spotify is
 * then not asked anything for the songs with a video. A video that can't be
 * played (removed, blocked) falls back to the usual player.
 */
import type { Playback } from '../spotify/playback';

const quietly = (p: Promise<unknown>) => p.catch(() => {});

export function withVideos(base: Playback, video: Playback): Playback {
  let active: Playback = base;
  let listener: (playing: boolean) => void = () => {};
  let progress: Parameters<Playback['onProgress']>[0] = () => {};
  for (const p of [base, video]) {
    // Only the player in use reports: the other one is paused.
    p.onStateChange((playing) => p === active && listener(playing));
    p.onProgress((pr) => p === active && progress(pr));
  }
  /** Which player the song being loaded uses; a newer song wins. */
  let loading = 0;

  return {
    get kind() {
      return active.kind;
    },
    async prepare(song) {
      const mine = ++loading;
      if (song.youtubeId) {
        if (active === base) await quietly(base.stop());
        try {
          await video.prepare(song);
          if (mine === loading) active = video;
          return;
        } catch {
          // No video after all: the usual player.
        }
      }
      if (active === video) await quietly(video.stop());
      if (mine === loading) active = base;
      await base.prepare(song);
    },
    play: () => active.play(),
    pause: () => active.pause(),
    stop: () => active.stop(),
    seek: (ms) => active.seek(ms),
    onStateChange(cb) {
      listener = cb;
    },
    onProgress(cb) {
      progress = cb;
    },
    setVolume(volume) {
      base.setVolume?.(volume);
      video.setVolume?.(volume);
    },
    destroy() {
      base.destroy();
      video.destroy();
    },
  };
}
