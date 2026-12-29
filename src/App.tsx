import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { createGame, type GameState } from './game/engine';
import { getProfile, premiumStatus, RateLimitError, spotifyBlockedUntil, type SpotifyProfile } from './spotify/api';
import { handleRedirect, isLoggedIn, login, LoginRenewalError, logout, takeAfterLogin } from './spotify/auth';
import { loadPersonalDeck } from './spotify/listening';
import type { PersonalDeck } from './spotify/personalDeck';
import type { PlaybackKind } from './spotify/playback';
import type { SetupValues } from './components/Setup';
import { StartPage } from './components/StartPage';
import { Game } from './components/Game';
import { Remote, savedRemote } from './components/Remote';
import { HOST_ID, isValidCode, lobbyTeams, normalizeCode, renameLobbyTeam } from './multiplayer/protocol';
import { useHostRoom } from './multiplayer/useHostRoom';
import { SharePanel } from './components/SharePanel';
import { useTopOfPage } from './components/useTopOfPage';
import { RoomCode } from './components/RoomCode';
import { mergeSongs } from './spotify/personalDeck';
import { msg, useT } from './i18n';
import { LanguagePicker } from './i18n/LanguagePicker';

/**
 * The setup screens bring the whole song catalogue, so they load after the
 * first page (see "What loads when" in README.md). A page left open while a
 * new version was published can't find its own files any more: reload once.
 */
const RELOADED_KEY = 'mq.reloaded';
const Setup = lazy(() =>
  import('./components/Setup').then(
    (m) => {
      sessionStorage.removeItem(RELOADED_KEY);
      return { default: m.Setup };
    },
    (e) => {
      if (sessionStorage.getItem(RELOADED_KEY)) throw e;
      sessionStorage.setItem(RELOADED_KEY, '1');
      window.location.reload();
      return new Promise<never>(() => {});
    },
  ),
);
/** Fetched ahead for a host, so the next screens and the first fun fact are there when needed. */
const loadAhead = () => {
  void import('./components/Setup').catch(() => {});
  void import('./data/facts').catch(() => {});
};

const GAME_KEY = 'mq.game';
const MODE_KEY = 'mq.mode';
/** Where speaker choices were saved before the game stopped offering speakers. */
const OLD_SPEAKER_KEYS = ['mq.speaker', 'mq.sonos'];
try {
  for (const key of OLD_SPEAKER_KEYS) localStorage.removeItem(key);
} catch {
  /* nothing to tidy */
}
const PROFILE_KEY = 'mq.profile';

function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/**
 * Finishes a Spotify login once per page load (React may run effects twice),
 * and says what was asked to happen after it.
 */
let startup: Promise<{ err: string | null; after: string | null }> | null = null;
function finishLogin() {
  startup ??= (async () => {
    const err = await handleRedirect().catch((e) => String(e));
    const after = takeAfterLogin();
    return { err, after };
  })();
  return startup;
}

/** The page was opened by Spotify's login: carry on with setup rather than show the first page. */
const returningFromSpotify = () => {
  const params = new URLSearchParams(window.location.search);
  return params.has('state') && (params.has('code') || params.has('error'));
};

/** A `?join=CODE` link opens the join screen; the parameter is then removed from the address. */
function codeFromLink(): string | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('join');
  if (raw === null) return null;
  params.delete('join');
  const query = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  const code = normalizeCode(raw);
  return isValidCode(code) ? code : '';
}

export function App() {
  const t = useT();
  // Joining someone else's game: from a link, or carrying on after a reload.
  const [remote, setRemote] = useState<{ code?: string } | null>(() => {
    const code = codeFromLink();
    if (code !== null) return { code: code || undefined };
    return savedRemote() ? {} : null;
  });
  const [game, setGame] = useState<GameState | null>(() => loadJson<GameState>(GAME_KEY));
  const [mode, setMode] = useState<PlaybackKind>(() => loadJson<PlaybackKind>(MODE_KEY) ?? 'embed');
  const [profile, setProfile] = useState<SpotifyProfile | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [personal, setPersonal] = useState<PersonalDeck | null>(loadPersonalDeck);
  const [returnedFromLogin, setReturnedFromLogin] = useState(false);
  const [hosting, setHosting] = useState(returningFromSpotify);
  /** "Play again": setup opens at the players, with the same music. */
  const [again, setAgain] = useState(false);
  // The teams typed in setup, so phones can join a team before the game starts.
  const [teamNames, setTeamNames] = useState<string[]>(() => loadJson<string[]>('mq.players') ?? [msg().app.defaultTeam(1), msg().app.defaultTeam(2)]);
  const lobby = useMemo(() => lobbyTeams(teamNames), [teamNames]);
  // A team renamed from a phone (or by the host): in the game, and in setup for the next one.
  const renameTeam = useCallback((teamId: string, name: string) => {
    setGame((g) => (g ? { ...g, players: g.players.map((p) => (p.id === teamId ? { ...p, name } : p)) } : g));
    setTeamNames((cur) => {
      const next = renameLobbyTeam(cur, teamId, name);
      try {
        localStorage.setItem('mq.players', JSON.stringify(next));
      } catch {
        /* not remembered */
      }
      return next;
    });
  }, []);
  // The game code shows in the header only while choosing players and during the game.
  const [onPlayersStep, setOnPlayersStep] = useState(false);
  const [settingsPlace, setSettingsPlace] = useState<HTMLElement | null>(null);
  const host = useHostRoom(game, setGame, lobby, renameTeam, !remote);

  const refreshProfile = useCallback(async () => {
    if (!isLoggedIn()) {
      setProfile(null);
      return;
    }
    try {
      const p = await getProfile();
      localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
      setProfile(p);
    } catch (e) {
      // While Spotify's request limit is used up, or it can't renew the login
      // right now, the login still holds: keep the profile from last time
      // instead of logging the host out.
      const saved = e instanceof RateLimitError || e instanceof LoginRenewalError ? loadJson<SpotifyProfile>(PROFILE_KEY) : null;
      setProfile(saved);
      if (!saved || e instanceof LoginRenewalError) setAuthMessage(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const { err, after } = await finishLogin();
      if (err) setAuthMessage(err);
      if ((after === 'music' || after === 'start') && !err) setReturnedFromLogin(true);
      await refreshProfile();
      setAuthChecked(true);
    })();
  }, [refreshProfile]);

  useEffect(() => {
    if (!remote) loadAhead();
  }, [remote]);

  useEffect(() => {
    if (game) localStorage.setItem(GAME_KEY, JSON.stringify(game));
    else localStorage.removeItem(GAME_KEY);
  }, [game]);

  // A new page starts at its top: the game used to open scrolled past the scores, as far down as the start button was.
  useTopOfPage(remote ? 'remote' : game ? 'game' : hosting ? 'setup' : 'start');

  const start = (values: SetupValues) => {
    localStorage.setItem(MODE_KEY, JSON.stringify(values.mode));
    setMode(values.mode);
    // Songs the phones sent from their Spotify join the deck.
    const songs = mergeSongs(values.songs, host.takePending());
    setGame({ ...createGame({ playerNames: values.players, targetCards: values.targetCards, songs, order: 'decades', mode: values.gameMode, start: values.songStart, sameCard: values.sameCard, takeTurns: values.takeTurns }), refill: values.refill });
  };

  return (
    <div className="app">
      <header className="brand">
        <span className="brand-mark">♪</span> <span className="brand-name">{t.app.name}</span>
        {!remote &&
          (game || onPlayersStep) &&
          (host.room ? (
            <RoomCode code={host.room.code} small />
          ) : (
            <button className="room-code small share-pill" onClick={host.share}>
              {t.share.shareCode}
            </button>
          ))}
        <LanguagePicker />
        {/* The game puts its settings here (Game.tsx). */}
        <span className="settings-place" ref={setSettingsPlace} />
      </header>
      {remote ? (
        <Remote initialCode={remote.code} onLeave={() => setRemote(null)} profile={profile} />
      ) : game ? (
        <Game
          state={game}
          mode={mode}
          onModeChange={(m) => {
            localStorage.setItem(MODE_KEY, JSON.stringify(m));
            setMode(m);
          }}
          spotifyMode={isLoggedIn() && !spotifyBlockedUntil() && premiumStatus(profile) !== 'no' ? 'premium' : 'embed'}
          onChange={setGame}
          onQuit={() => {
            setHosting(false);
            setGame(null);
          }}
          onPlayAgain={() => {
            setAgain(true);
            host.repeatSongs();
            setHosting(true);
            setGame(null);
          }}
          host={host}
          settingsPlace={settingsPlace}
        />
      ) : !hosting ? (
        <StartPage
          onHost={() => {
            setAgain(false);
            setHosting(true);
          }}
          onJoin={() => setRemote({})} />
      ) : !authChecked ? (
        <p className="hint center">{t.app.checkingLogin}</p>
      ) : (
        <Suspense
          fallback={
            <p className="hint center" role="status">
              {t.setup.loading}
            </p>
          }
        >
          <Setup
            profile={profile}
            authMessage={authMessage}
            personal={personal}
            again={again}
            returnedFromLogin={returnedFromLogin}
            onReturnHandled={() => setReturnedFromLogin(false)}
            onLogin={(extraScopes) =>
              login({ extraScopes, afterLogin: 'music' }).catch((e) => setAuthMessage(e instanceof Error ? e.message : String(e)))
            }
            onPersonalChange={setPersonal}
            onLogout={() => {
              logout();
              setProfile(null);
            }}
            onStart={start}
            onBack={() => setHosting(false)}
            players={teamNames}
            onPlayersChange={(names) => setTeamNames((cur) => (cur.join('\n') === names.join('\n') ? cur : names))}
            phones={host.room?.members.filter((m) => m.id !== HOST_ID && m.connected).length ?? 0}
            invite={<SharePanel host={host} lobby />}
            onPlayersStep={setOnPlayersStep}
          />
        </Suspense>
      )}
    </div>
  );
}
