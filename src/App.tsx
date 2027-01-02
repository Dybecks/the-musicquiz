import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { createGame, type GameState } from './game/engine';
import { loadGame, saveGame } from './game/savedGame';
import { getProfile, premiumStatus, RateLimitError, spotifyBlockedUntil, type SpotifyProfile } from './spotify/api';
import { handleRedirect, isLoggedIn, login, LoginRenewalError, logout, takeAfterLogin } from './spotify/auth';
import { loadPersonalDeck } from './spotify/listening';
import type { PersonalDeck } from './spotify/personalDeck';
import type { PlaybackKind } from './spotify/playback';
import type { SetupValues } from './components/Setup';
import { StartPage } from './components/StartPage';
import { Backdrop, BackdropFold } from './components/backdrop/Backdrop';
import { useBackdropMusic } from './components/backdrop/choice';
import { Eve } from './components/newyear/Eve';
import { isNewYearSeason } from './components/newyear/partyDays';
import { Game } from './components/Game';
import { createDuelGame } from './game/duel';
import { createNewYearGame } from './game/newYear';
import { Remote, savedRemote, type RemoteGame } from './components/Remote';
import { HOST_ID, isValidCode, lobbyTeams, normalizeCode, renameLobbyTeam } from './multiplayer/protocol';
import { useHostRoom } from './multiplayer/useHostRoom';
import { SharePanel } from './components/SharePanel';
import { useTopOfPage } from './components/useTopOfPage';
import { RoomCode } from './components/RoomCode';
import { mergeSongs } from './spotify/personalDeck';
import { msg, useSoloTexts, useT } from './i18n';
import { LanguagePicker } from './i18n/LanguagePicker';
import { errorMessage } from './lib/errors';
import { readJson, readStored, writeJson, writeStored } from './lib/storage';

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

/** The New Year quiz, with its songs: only for those who play it. */
const NewYearGame = lazy(() => import('./components/newyear/NewYearGame').then((m) => ({ default: m.NewYearGame })));

/** The streaming duel, only for those who play it. */
const DuelGame = lazy(() => import('./components/duel/DuelGame').then((m) => ({ default: m.DuelGame })));

const MODE_KEY = 'mq.mode';
/** The game being set up is the New Year quiz: kept, as Spotify's login leaves the page. */
const NEW_YEAR_KEY = 'mq.newYear';
/** Where speaker choices were saved before the game stopped offering speakers. */
const OLD_SPEAKER_KEYS = ['mq.speaker', 'mq.sonos'];
for (const key of OLD_SPEAKER_KEYS) writeStored(key, null);
/** Everyone for themselves ('1') or teams, and the players without a phone in that game. */
const SOLO_KEY = 'mq.solo';
const SOLO_PLAYERS_KEY = 'mq.soloPlayers';
const PROFILE_KEY = 'mq.profile';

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
  /** This phone follows a game that has started. */
  const [remotePlaying, setRemotePlaying] = useState<RemoteGame>(null);
  /** The background its host's music brings. */
  const [remoteBackdrop, setRemoteBackdrop] = useState<string>();
  const [party] = useState(() => isNewYearSeason());
  const [game, setGame] = useState<GameState | null>(loadGame);
  const [mode, setMode] = useState<PlaybackKind>(() => readJson<PlaybackKind>(MODE_KEY) ?? 'embed');
  const [profile, setProfile] = useState<SpotifyProfile | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [personal, setPersonal] = useState<PersonalDeck | null>(loadPersonalDeck);
  const [returnedFromLogin, setReturnedFromLogin] = useState(false);
  const [hosting, setHosting] = useState(returningFromSpotify);
  const [newYear, setNewYearState] = useState(() => isNewYearSeason() && readStored(NEW_YEAR_KEY) === '1');
  const setNewYear = (on: boolean) => {
    writeStored(NEW_YEAR_KEY, on ? '1' : null);
    setNewYearState(on);
  };
  /** "Play again": setup opens at the players, with the same music. */
  const [again, setAgain] = useState(false);
  // The teams typed in setup, so phones can join a team before the game starts.
  const [teamNames, setTeamNames] = useState<string[]>(() => readJson<string[]>('mq.players') ?? [msg().app.defaultTeam(1), msg().app.defaultTeam(2)]);
  /** Everyone for themselves: whoever joins on a phone is a player, and these are the ones without a phone. */
  const [solo, setSoloState] = useState(() => readStored(SOLO_KEY) === '1');
  const [soloNames, setSoloNamesState] = useState<string[]>(() => readJson<string[]>(SOLO_PLAYERS_KEY) ?? []);
  const setSolo = (on: boolean) => {
    writeStored(SOLO_KEY, on ? '1' : null);
    setSoloState(on);
  };
  const setSoloNames = (names: string[]) => {
    writeJson(SOLO_PLAYERS_KEY, names);
    setSoloNamesState(names);
  };
  useSoloTexts(!remote && (game ? !!game.solo : solo));
  const lobby = useMemo(() => (solo ? lobbyTeams(soloNames, 's') : lobbyTeams(teamNames)), [solo, soloNames, teamNames]);
  // A team renamed from a phone (or by the host): in the game, and in setup for the next one.
  const renameTeam = useCallback((teamId: string, name: string) => {
    setGame((g) => (g ? { ...g, players: g.players.map((p) => (p.id === teamId ? { ...p, name } : p)) } : g));
    setTeamNames((cur) => {
      const next = renameLobbyTeam(cur, teamId, name);
      writeJson('mq.players', next);
      return next;
    });
  }, []);
  // The game code shows in the header only while choosing players and during the game.
  const [onPlayersStep, setOnPlayersStep] = useState(false);
  const [settingsPlace, setSettingsPlace] = useState<HTMLElement | null>(null);
  const host = useHostRoom(game, setGame, lobby, renameTeam, !remote, solo);
  /** Who plays if the game starts now, when it is everyone for themselves: not those whose phone is gone. */
  const soloRoster = host.teams.filter((p) => !host.room?.members.some((m) => m.id === p.id && !m.connected));

  const refreshProfile = useCallback(async () => {
    if (!isLoggedIn()) {
      setProfile(null);
      return;
    }
    try {
      const p = await getProfile();
      writeJson(PROFILE_KEY, p);
      setProfile(p);
    } catch (e) {
      // While Spotify's request limit is used up, or it can't renew the login
      // right now, the login still holds: keep the profile from last time
      // instead of logging the host out.
      const saved = e instanceof RateLimitError || e instanceof LoginRenewalError ? readJson<SpotifyProfile>(PROFILE_KEY) : null;
      setProfile(saved);
      if (!saved || e instanceof LoginRenewalError) setAuthMessage(errorMessage(e));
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

  useEffect(() => saveGame(game), [game]);

  // A new page starts at its top: the game used to open scrolled past the scores, as far down as the start button was.
  useTopOfPage(remote ? 'remote' : game ? 'game' : hosting ? 'setup' : 'start');

  const start = async (values: SetupValues) => {
    // Loaded in setup already (Setup.tsx checks that there are songs enough).
    const plays = values.gameMode === 'duel' ? await import('./data/plays') : null;
    writeJson(MODE_KEY, values.mode);
    setMode(values.mode);
    // Songs the phones sent from their Spotify join the deck.
    const songs = mergeSongs(values.songs, host.takePending());
    if (plays) {
      const { measure } = values;
      const players = solo ? soloRoster : lobbyTeams(values.players);
      const duel = createDuelGame({ players, songs: plays.countedSongs(songs, measure), measure, asOf: plays.PLAYS_AS_OF, targetCards: values.targetCards, solo });
      if (duel) setGame({ ...duel, backdrop: values.backdrop });
      return;
    }
    setGame({ ...createGame({ playerNames: values.players, ...(solo ? { solo, playerIds: soloRoster.map((p) => p.id) } : {}), targetCards: values.targetCards, songs, order: 'decades', mode: values.gameMode, extras: values.extras, start: values.songStart, sameCard: values.sameCard, takeTurns: values.takeTurns, answerSeconds: values.answerSeconds, wrongCosts: values.wrongCosts }), refill: values.refill, backdrop: values.backdrop });
  };

  const startNewYear = async (playback: PlaybackKind) => {
    const { CHART_2026 } = await import('./data/newYear2026');
    writeJson(MODE_KEY, playback);
    setMode(playback);
    const players = solo ? soloRoster : lobbyTeams(teamNames);
    setGame(createNewYearGame({ players, chart: CHART_2026, solo }));
  };
  const playAgain = () => {
    setAgain(true);
    host.repeatSongs();
    setHosting(true);
    setGame(null);
  };

  useBackdropMusic(remote ? remoteBackdrop : game?.backdrop);
  /** New Year has a sky of its own: on the pages before a game, and in its quiz. */
  const eve = remote ? party && !remotePlaying : !game && (party || (hosting && newYear));
  const ownSky = eve || (remote ? remotePlaying === 'newYear' : !!game?.newYear);

  return (
    <div className="app">
      {eve && <Eve />}
      {!ownSky && <Backdrop />}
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
        <Remote initialCode={remote.code} onLeave={() => setRemote(null)} onPlaying={setRemotePlaying} onBackdrop={setRemoteBackdrop} profile={profile} />
      ) : game?.newYear ? (
        <Suspense fallback={null}>
          <NewYearGame
            state={game}
            mode={mode}
            onModeChange={setMode}
            onChange={setGame}
            onQuit={() => {
              setHosting(false);
              setGame(null);
            }}
            onPlayAgain={playAgain}
            host={host}
            settingsPlace={settingsPlace}
          />
        </Suspense>
      ) : game?.duel ? (
        <Suspense fallback={null}>
          <DuelGame
            state={game}
            mode={mode}
            onModeChange={setMode}
            onChange={setGame}
            onQuit={() => {
              setHosting(false);
              setGame(null);
            }}
            onPlayAgain={playAgain}
            host={host}
            settingsPlace={settingsPlace}
          />
        </Suspense>
      ) : game ? (
        <Game
          state={game}
          mode={mode}
          onModeChange={(m) => {
            writeJson(MODE_KEY, m);
            setMode(m);
          }}
          spotifyMode={isLoggedIn() && !spotifyBlockedUntil() && premiumStatus(profile) !== 'no' ? 'premium' : 'embed'}
          onChange={setGame}
          onQuit={() => {
            setHosting(false);
            setGame(null);
          }}
          onPlayAgain={playAgain}
          host={host}
          settingsPlace={settingsPlace}
        />
      ) : !hosting ? (
        <StartPage
          onHost={() => {
            setNewYear(false);
            setAgain(false);
            setHosting(true);
          }}
          onNewYear={() => {
            setNewYear(true);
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
            newYear={newYear}
            onStartNewYear={(playback) => void startNewYear(playback)}
            returnedFromLogin={returnedFromLogin}
            onReturnHandled={() => setReturnedFromLogin(false)}
            onLogin={(extraScopes) =>
              login({ extraScopes, afterLogin: 'music' }).catch((e) => setAuthMessage(errorMessage(e)))
            }
            onPersonalChange={setPersonal}
            onLogout={() => {
              logout();
              setProfile(null);
            }}
            onStart={(values) => void start(values)}
            onBack={() => setHosting(false)}
            players={teamNames}
            onPlayersChange={(names) => setTeamNames((cur) => (cur.join('\n') === names.join('\n') ? cur : names))}
            solo={solo}
            onSoloChange={setSolo}
            soloNames={soloNames}
            onSoloNamesChange={setSoloNames}
            soloRoster={soloRoster}
            phones={host.room?.members.filter((m) => m.id !== HOST_ID && m.connected).length ?? 0}
            invite={<SharePanel host={host} lobby />}
            onPlayersStep={setOnPlayersStep}
          />
        </Suspense>
      )}
      {/* During a game the host has it behind the gear. */}
      {!ownSky && (remote || !game) && <BackdropFold />}
    </div>
  );
}
