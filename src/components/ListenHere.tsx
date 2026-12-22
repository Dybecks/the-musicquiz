import { useEffect, useRef, useState } from 'react';
import type { Audio } from '../multiplayer/protocol';
import { createEmbedPlayback, type Playback } from '../spotify/playback';
import { createYouTubePlayback } from '../youtube/playback';
import { useT } from '../i18n';

/** Further apart than this from the host, and the song jumps to where the host is. */
const DRIFT_MS = 2000;
/** A Spotify embed without a login plays a clip about this long, not the whole song. */
const PREVIEW_MS = 31000;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const VOLUME_KEY = 'mq.listenVolume';
function savedVolume(): number {
  const v = Number(localStorage.getItem(VOLUME_KEY));
  return localStorage.getItem(VOLUME_KEY) !== null && v >= 0 && v <= 1 ? v : 1;
}

type Kind = 'spotify' | 'youtube';

/**
 * A phone that plays the music itself, for example when the players are on a
 * video call and can't hear the host's speaker. It follows what the host sends
 * (see the 'audio' message in protocol.ts): the song, play and pause, and where
 * in the song the host is. The player is hidden like the host's, since it shows
 * the title.
 */
export function ListenHere({ audio }: { audio: Audio | null }) {
  const t = useT();
  const tr = t.remote;
  const mount = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [showPlayer, setShowPlayer] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  /** 0 to 1, kept for next time. */
  const [volume, setVolume] = useState(savedVolume);
  const [canSetVolume, setCanSetVolume] = useState(false);

  /** Everything the player needs between renders. */
  const s = useRef({
    player: null as Playback | null,
    kind: null as Kind | null,
    loaded: null as string | null,
    playing: false,
    pos: 0,
    durationMs: 0,
    at: performance.now(),
    /** The last message from the host, and when it arrived. */
    audio: null as Audio | null,
    got: 0,
    /** One step at a time, so a quick pause after play doesn't overtake it. */
    chain: Promise.resolve() as Promise<unknown>,
    gone: false,
  }).current;

  const here = () => s.pos + (s.playing ? performance.now() - s.at : 0);
  const hostAt = () => (s.audio ? s.audio.positionMs + (s.audio.playing ? performance.now() - s.got : 0) : 0);
  /** A 30-second clip can't follow the host's spot in the whole song. */
  const isPreview = () => s.kind === 'spotify' && s.durationMs > 0 && s.durationMs <= PREVIEW_MS;

  const makePlayer = async (k: Kind) => {
    s.player?.destroy();
    s.player = null;
    s.loaded = null;
    const p = k === 'youtube' ? await createYouTubePlayback(mount.current!) : await createEmbedPlayback(mount.current!);
    if (s.gone) {
      p.destroy();
      return null;
    }
    p.onStateChange((on) => {
      if (on !== s.playing) Object.assign(s, { pos: here(), at: performance.now() });
      s.playing = on;
      setPlaying(on);
      if (on) setBlocked(false);
    });
    p.onProgress(({ positionMs, durationMs }) => {
      Object.assign(s, { pos: positionMs, at: performance.now(), durationMs });
      setPreview(isPreview());
    });
    s.player = p;
    s.kind = k;
    setKind(k);
    p.setVolume?.(savedVolume());
    setCanSetVolume(!!p.setVolume);
    return p;
  };

  /** Brings this player in line with the host's last message. */
  const follow = async () => {
    const a = s.audio;
    const k: Kind | null = a?.youtubeId ? 'youtube' : a?.spotifyId ? 'spotify' : null;
    if (!a || !k) {
      await s.player?.pause();
      return;
    }
    let p = s.player;
    if (!p || s.kind !== k) {
      setLoading(true);
      p = await makePlayer(k);
      if (!p) return;
    }
    const id = a.youtubeId ?? a.spotifyId!;
    if (s.loaded !== id) {
      setLoading(true);
      setError(null);
      setPreview(false);
      Object.assign(s, { pos: 0, durationMs: 0, at: performance.now() });
      try {
        // Start where the host is (when it starts), not at the beginning and then jump there.
        // A 30-second clip can't follow the host's spot in the whole song.
        const startAt = (durationMs: number) => (k === 'spotify' && durationMs > 0 && durationMs <= PREVIEW_MS ? 0 : hostAt());
        await p.prepare({ id, title: '', artist: '', year: 0, ...(k === 'youtube' ? { youtubeId: id } : { spotifyId: id }) }, startAt);
        s.loaded = id;
      } catch (e) {
        setError(message(e));
        return;
      } finally {
        setLoading(false);
      }
    }
    if (!a.playing) {
      if (s.playing) await p.pause();
      return;
    }
    if (!s.playing) {
      await p.play();
      // The player needs a moment before it can jump.
      await wait(700);
      if (s.audio !== a) return;
      if (!isPreview() && Math.abs(here() - hostAt()) > DRIFT_MS) await p.seek(hostAt());
      return;
    }
    if (!isPreview() && Math.abs(here() - hostAt()) > DRIFT_MS) await p.seek(hostAt());
  };

  const queue = () => {
    s.chain = s.chain.then(follow).catch((e) => setError(message(e)));
  };

  useEffect(() => {
    s.audio = audio;
    s.got = performance.now();
    queue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio]);

  useEffect(() => {
    s.gone = false;
    return () => {
      s.gone = true;
      s.player?.destroy();
      Object.assign(s, { player: null, kind: null, loaded: null, playing: false });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Asked to play, but the browser wouldn't start it: say so, and offer a tap.
  const shouldPlay = !!audio?.playing && !error && !loading;
  useEffect(() => {
    if (!shouldPlay || playing) return setBlocked(false);
    const timer = setTimeout(() => setBlocked(true), 3000);
    return () => clearTimeout(timer);
  }, [shouldPlay, playing]);

  const status = error
    ? tr.listenError(error)
    : loading
      ? tr.listenLoading
      : !audio
        ? tr.listenWaiting
        : blocked
          ? tr.listenBlocked
          : playing
            ? tr.listenPlaying
            : audio.playing
              ? tr.listenLoading
              : tr.listenPaused;

  return (
    <section className="panel listen-here">
      <h2>{tr.listenTitle}</h2>
      <div className="now-playing">
        <div className={`vinyl mini ${playing ? 'spinning' : ''}`} aria-hidden>
          ♪
        </div>
        <span className="hint">{status}</span>
        {blocked && (
          <button
            className="primary"
            onClick={() => {
              // Inside the tap, so the browser allows the sound.
              void s.player?.play().catch(() => {});
              queue();
            }}
          >
            {tr.listenTap}
          </button>
        )}
      </div>
      {preview && <p className="hint">{tr.listenPreview}</p>}
      {kind &&
        (canSetVolume ? (
          <label className="listen-volume">
            <span aria-hidden>🔈</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              aria-label={tr.listenVolume}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                setVolume(v);
                localStorage.setItem(VOLUME_KEY, String(v));
                s.player?.setVolume?.(v);
              }}
            />
            <span aria-hidden>🔊</span>
          </label>
        ) : (
          <p className="hint">{tr.listenVolumeButtons}</p>
        ))}
      {kind && (
        <p className="hint">
          <button className="link" onClick={() => setShowPlayer((v) => !v)} aria-pressed={showPlayer}>
            {showPlayer ? tr.hidePlayer : tr.showPlayer}
          </button>
        </p>
      )}
      <div className={`listen-embed ${showPlayer ? 'open' : ''}`} aria-hidden={!showPlayer}>
        {showPlayer && <p className="hint embed-note">{kind === 'youtube' ? t.game.youtubeShowsTitle : t.game.spotifyShowsTitle}</p>}
        <div ref={mount} className="embed-host" />
      </div>
    </section>
  );
}
