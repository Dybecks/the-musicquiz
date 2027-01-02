import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ANSWER_SECONDS, EXTRAS, GAME_MODES, SONG_STARTS, extrasOf, modeOf, usesStars, type Extra, type GameMode, type Song, type SongStart } from '../game/engine';
import { onSpotifyWait, premiumStatus, spotifyBlockedUntil, type SpotifyProfile } from '../spotify/api';
import { BUILT_IN_CLIENT_ID, getClientIdOverride, hasScopes, redirectUri, setClientId } from '../spotify/auth';
import type { PlaybackKind } from '../spotify/playback';
import { DECKS, chooseSongs, deckSongs, genreSongs, normalizeDecks, parseSavedDecks, playableSongs, toggleDeck, type DeckId } from '../data/decks';
import {
  MAX_GENRES,
  PLAYLIST_SCOPES,
  SEARCH_GENRES,
  newPlaylistPlan,
  startList,
  type RefillPlan,
  fetchPlaylists,
  savePersonalDeck,
  songsFromLinks,
  type BuildProgress,
  type PlaylistSummary,
} from '../spotify/listening';
import { hostContributor, personalSongs, summarize, type PersonalDeck } from '../spotify/personalDeck';
import { BUILT_IN_YOUTUBE_KEY, fetchPlaylist, getYouTubeKeyOverride, playlistIdFrom, setYouTubeKeyOverride, youTubeKey } from '../youtube/api';
import { candidateSongs, findYears, toCandidates, type YouTubeCandidate } from '../youtube/years';
import { locale, msg, useT } from '../i18n';
import { Rich } from '../i18n/Rich';
import { Choice } from './Choice';
import { ModePicker } from './ModePicker';
import { useTopOfPage } from './useTopOfPage';
import { PasteLinks } from './PasteLinks';
import { EveTitle } from './newyear/Eve';
import { isNewYearSeason } from './newyear/partyDays';
import { LEAST_PAIRS, MEASURES, makePairs, type Measure } from '../game/duel';
import { saveVideos, savedVideos, showsVideos } from './sound';
import { TARGET_KEY, savedTarget } from './StartPage';
import { MAX_TEAM_NAME, type Team } from '../multiplayer/protocol';
import { errorMessage } from '../lib/errors';
import { readJson, readStored, writeJson, writeStored } from '../lib/storage';
import { minutesSeconds } from '../lib/time';
import { ChoiceChips } from './ChoiceChips';
import type { BackdropKind } from './backdrop/choice';
import { backdropOfDecks, backdropOfGenres } from './backdrop/music';

export interface SetupValues {
  players: string[];
  targetCards: number;
  gameMode: GameMode;
  /** What is added to the mode. */
  extras: Extra[];
  /** Where songs start playing (not used in mode 'intro'). */
  songStart: SongStart;
  /** Mode 'shared': every team begins with the same card. */
  sameCard: boolean;
  /** Mode 'shared': the teams place one after another, instead of all at once. */
  takeTurns: boolean;
  /** Mode 'buzz': seconds to say the answer after a buzz; 0 is no limit. */
  answerSeconds: number;
  /** Mode 'buzz': a wrong answer costs a point. */
  wrongCosts: boolean;
  mode: PlaybackKind;
  songs: Song[];
  /** Where to fetch more songs from while playing (own lists). */
  refill?: RefillPlan;
  /** What the streaming duel counts. */
  measure: Measure;
  /** The background that goes with the music, if any. */
  backdrop?: BackdropKind;
}

interface Props {
  profile: SpotifyProfile | null;
  authMessage: string | null;
  personal: PersonalDeck | null;
  /** Playing again: straight to the players, when the music from last time is still there. */
  again?: boolean;
  /** Set when the host just came back from logging in: carry on with the music. */
  returnedFromLogin: boolean;
  onReturnHandled: () => void;
  onLogin: (extraScopes: string[]) => void;
  onLogout: () => void;
  onPersonalChange: (deck: PersonalDeck | null) => void;
  onStart: (values: SetupValues) => void;
  /** The New Year quiz: its music and rules are given, so only the sound and the players are asked for. */
  newYear: boolean;
  onStartNewYear: (mode: PlaybackKind) => void;
  /** Back to the first page (host or join). */
  onBack: () => void;
  /** The players or teams, which phones can rename before the start. */
  players: string[];
  /** The players or teams as they are typed, so phones can pick a team before the start. */
  onPlayersChange: (names: string[]) => void;
  /** Everyone for themselves, instead of teams. */
  solo: boolean;
  onSoloChange: (solo: boolean) => void;
  /** Then: the players without a phone, as they are typed. */
  soloNames: string[];
  onSoloNamesChange: (names: string[]) => void;
  /** Then: everyone who plays if the game starts now, with and without a phone. */
  soloRoster: Team[];
  /** Inviting phones (the share panel), shown with the players. */
  invite: ReactNode;
  /** How many phones have joined. */
  phones: number;
  /** Says whether the players step is showing: the game code is only shown there (and in the game). */
  onPlayersStep?: (showing: boolean) => void;
}

/** Whether the host plays with a Spotify login, without one, or from YouTube. */
type Account = 'login' | 'guest' | 'youtube';
/** Where the songs come from. */
type Source = 'ready' | 'own';
type Step = 'account' | 'source' | 'ready' | 'own' | 'genres' | 'playlists' | 'links' | 'youtube' | 'ytreview' | 'building' | 'players';

const PLAYERS_KEY = 'mq.players';
const GAME_MODE_KEY = 'mq.gameMode';
const EXTRAS_KEY = 'mq.extras';
const SONG_START_KEY = 'mq.songStart';
const SAME_CARD_KEY = 'mq.sameCard';
const TAKE_TURNS_KEY = 'mq.takeTurns';
const ANSWER_SECONDS_KEY = 'mq.answerSeconds';
const WRONG_COSTS_KEY = 'mq.wrongCosts';
const YEAR_QUIZ_KEY = 'mq.yearQuiz';
const MEASURE_KEY = 'mq.measure';
const DECK_KEY = 'mq.deck';
const ACCOUNT_KEY = 'mq.account';
const SOURCE_KEY = 'mq.source';
const GENRES_KEY = 'mq.ownGenres';
const YEARS_KEY = 'mq.ownYears';
const PLAYLISTS_KEY = 'mq.ownPlaylists';
/** Set by App.tsx when a game starts. */
const PLAYED_KEY = 'mq.mode';
const TV_KEY = 'mq.tv';
const YT_LINK_KEY = 'mq.youtubePlaylist';
/** Who a list belongs to when it was built without a login. */
const GUEST_ID = 'guest';
/** Who a list from a YouTube playlist belongs to. */
const YOUTUBE_ID = 'youtube';

const THIS_YEAR = new Date().getFullYear();
const FIRST_YEAR = 1950;

function loadJson<T>(key: string, fallback: T, valid: (v: unknown) => boolean = () => true): T {
  const v = readJson<T>(key);
  return v !== null && valid(v) ? v : fallback;
}

function loadAccount(): Account | null {
  const saved = readStored(ACCOUNT_KEY);
  return saved === 'login' || saved === 'guest' || saved === 'youtube' ? saved : null;
}

/** Whether the music chosen last time can be used right away: still logged in when it needs that, and the own list still here. */
function canRepeat(account: Account | null, source: Source, profile: SpotifyProfile | null, personal: PersonalDeck | null): boolean {
  if (!account || (account === 'login' && !profile)) return false;
  if (source === 'ready') return true;
  const owner = hostContributor(personal);
  const ownerId = account === 'youtube' ? YOUTUBE_ID : profile && account === 'login' ? profile.id : GUEST_ID;
  return !!owner && owner.userId === ownerId && personalSongs(personal).length > 0;
}

const clampYear = (y: number) => Math.max(FIRST_YEAR, Math.min(THIS_YEAR, Math.round(y)));
const decadesLabel = (from: number, to: number) => (from === to ? String(from) : `${from}–${to}`);

export function Setup(props: Props) {
  const t = useT();
  const ts = t.setup;
  const { profile, authMessage, personal, onLogout } = props;
  const [videos, setVideos] = useState(savedVideos);
  /** The game opens as the TV screen (Game.tsx keeps the same choice). */
  const [tvScreen, setTvScreen] = useState(() => readStored(TV_KEY) === 'on');
  const pickScreen = (on: boolean) => {
    writeStored(TV_KEY, on ? 'on' : 'off');
    setTvScreen(on);
  };
  /** Outside New Year the quiz is picked among the game modes, instead of on the first page. */
  const [yearQuizMode, setYearQuizMode] = useState(() => readStored(YEAR_QUIZ_KEY) === '1');
  const [season] = useState(() => isNewYearSeason());
  const pickYearQuiz = (on: boolean) => {
    writeStored(YEAR_QUIZ_KEY, on ? '1' : null);
    setYearQuizMode(on);
  };
  const pickMode = (picked: GameMode) => {
    pickYearQuiz(false);
    setGameMode(picked);
  };
  /** The New Year quiz is what starts, from the first page or as a mode. */
  const yearQuiz = props.newYear || (yearQuizMode && !season);
  const [account, setAccountState] = useState<Account | null>(loadAccount);
  const [source, setSourceState] = useState<Source>(() => (readStored(SOURCE_KEY) === 'own' ? 'own' : 'ready'));
  const [step, setStep] = useState<Step>(() => {
    if (props.returnedFromLogin && loadAccount() === 'login') return props.newYear ? 'players' : 'source';
    if (props.newYear) return props.again ? 'players' : 'account';
    return props.again && canRepeat(loadAccount(), readStored(SOURCE_KEY) === 'own' ? 'own' : 'ready', profile, personal) ? 'players' : 'account';
  });
  /** This browser has been through setup before: offer the same music again. */
  const [playedBefore] = useState(() => readStored(PLAYED_KEY) !== null);
  const [players, setPlayers] = useState<string[]>(() => loadJson(PLAYERS_KEY, [msg().app.defaultTeam(1), msg().app.defaultTeam(2)], (v) => Array.isArray(v) && v.length > 0));
  const [target, setTarget] = useState<number>(savedTarget);
  const [gameMode, setGameMode] = useState<GameMode>(() => modeOf({ mode: loadJson<GameMode>(GAME_MODE_KEY, 'classic') }));
  // The New Year quiz and the streaming duel have one screen for everybody, with videos only when asked for.
  const duel = !yearQuiz && gameMode === 'duel';
  const oneScreen = yearQuiz || duel;
  const videoMode = showsVideos(videos, tvScreen && !oneScreen);
  const [measure, setMeasure] = useState<Measure>(() => loadJson<Measure>(MEASURE_KEY, 'spotify', (v) => MEASURES.includes(v as Measure)));
  /** How often the songs have been played: only fetched for the duel. */
  const [plays, setPlays] = useState<typeof import('../data/plays') | null>(null);
  useEffect(() => {
    if (duel && !plays) import('../data/plays').then(setPlays, () => {});
  }, [duel, plays]);
  /** Every extra picked: those the mode can't have are kept for when it can again. */
  const [chosenExtras, setChosenExtras] = useState<Extra[]>(() => {
    // Each extra used to be a mode of its own.
    const old = loadJson<GameMode | Extra>(GAME_MODE_KEY, 'classic');
    if (!GAME_MODES.includes(old as GameMode)) return extrasOf({ mode: old });
    return loadJson<Extra[]>(EXTRAS_KEY, [], Array.isArray).filter((e) => EXTRAS.includes(e));
  });
  const rules = { mode: gameMode, extras: chosenExtras };
  const extras = extrasOf(rules);
  const [songStart, setSongStart] = useState<SongStart>(() => loadJson<SongStart>(SONG_START_KEY, 'beginning', (v) => SONG_STARTS.includes(v as SongStart)));
  const [sameCard, setSameCard] = useState<boolean>(() => loadJson<boolean>(SAME_CARD_KEY, true, (v) => typeof v === 'boolean'));
  const [takeTurns, setTakeTurns] = useState<boolean>(() => loadJson<boolean>(TAKE_TURNS_KEY, false, (v) => typeof v === 'boolean'));
  const [answerSeconds, setAnswerSeconds] = useState<number>(() => loadJson<number>(ANSWER_SECONDS_KEY, 10, (v) => ANSWER_SECONDS.includes(v as number)));
  const [wrongCosts, setWrongCosts] = useState<boolean>(() => loadJson<boolean>(WRONG_COSTS_KEY, false, (v) => typeof v === 'boolean'));
  const [clientIdOverride, setClientIdOverride] = useState(getClientIdOverride);
  const clientId = clientIdOverride.trim() || BUILT_IN_CLIENT_ID;
  const [error, setError] = useState<string | null>(null);
  const [decks, setDecks] = useState<DeckId[]>(() => parseSavedDecks(readStored(DECK_KEY)));
  const [genres, setGenres] = useState<string[]>(() => loadJson(GENRES_KEY, ['pop', 'rock'], Array.isArray));
  const [years, setYears] = useState<[number, number]>(() => loadJson(YEARS_KEY, [1970, THIS_YEAR], (v) => Array.isArray(v) && v.length === 2));
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [playlistTotal, setPlaylistTotal] = useState(0);
  const [picked, setPicked] = useState<string[]>(() => loadJson(PLAYLISTS_KEY, [], Array.isArray));
  const [listBusy, setListBusy] = useState(false);
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [buildReturn, setBuildReturn] = useState<Step>('own');
  const buildId = useRef(0);
  const [ytLink, setYtLink] = useState(() => readStored(YT_LINK_KEY) ?? '');
  const [ytKey, setYtKey] = useState(getYouTubeKeyOverride);
  const [ytTitle, setYtTitle] = useState('');
  const [candidates, setCandidates] = useState<YouTubeCandidate[]>([]);
  const [waitUntil, setWaitUntil] = useState(0);

  const [now, setNow] = useState(() => Date.now());

  // When Spotify asks the game to pause, the loading screen counts down and
  // carries on by itself.
  useEffect(() => onSpotifyWait(setWaitUntil), []);
  const waiting = waitUntil > now;
  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    setNow(Date.now());
    return () => clearInterval(timer);
  }, [waitUntil]);
  const secondsLeft = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const waitNotice = waiting && (
    <p className="info warn-info" role="status">
      <span aria-hidden="true">⏳</span>
      <span>
        {ts.spotifyPause}{' '}
        <strong>{secondsLeft >= 60 ? minutesSeconds(secondsLeft) : ts.seconds(secondsLeft)}</strong>.
      </span>
    </p>
  );

  useEffect(() => {
    writeJson(PLAYERS_KEY, players);
    props.onPlayersChange(players);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players]);
  // A team renamed from a phone.
  useEffect(() => {
    setPlayers((cur) => (cur.join('\n') === props.players.join('\n') ? cur : props.players));
  }, [props.players]);
  useEffect(() => writeStored(TARGET_KEY, String(target)), [target]);
  useEffect(() => writeJson(GAME_MODE_KEY, gameMode), [gameMode]);
  useEffect(() => writeJson(EXTRAS_KEY, chosenExtras), [chosenExtras]);
  useEffect(() => writeJson(SONG_START_KEY, songStart), [songStart]);
  useEffect(() => writeJson(SAME_CARD_KEY, sameCard), [sameCard]);
  useEffect(() => writeJson(TAKE_TURNS_KEY, takeTurns), [takeTurns]);
  useEffect(() => writeJson(ANSWER_SECONDS_KEY, answerSeconds), [answerSeconds]);
  useEffect(() => writeJson(WRONG_COSTS_KEY, wrongCosts), [wrongCosts]);
  useEffect(() => writeJson(MEASURE_KEY, measure), [measure]);

  useEffect(() => {
    if (props.returnedFromLogin) props.onReturnHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setAccount = (a: Account) => {
    setAccountState(a);
    writeStored(ACCOUNT_KEY, a);
  };
  const setSource = (s: Source) => {
    setSourceState(s);
    writeStored(SOURCE_KEY, s);
  };
  const { onPlayersStep } = props;
  useEffect(() => {
    onPlayersStep?.(step === 'players');
  }, [step, onPlayersStep]);
  useTopOfPage(step);
  const go = (s: Step) => {
    setError(null);
    setStep(s);
  };

  const useLogin = account === 'login';
  const loggedIn = useLogin && !!profile;
  const canReadPlaylists = loggedIn && hasScopes(PLAYLIST_SCOPES);
  const premium = premiumStatus(profile);
  // The music plays the way step 1 decided: in the browser with a (Premium)
  // login, otherwise through the hidden Spotify player.
  // While Spotify's request limit is used up, play through the hidden player,
  // which needs no requests for songs with a known Spotify link.
  const blockedUntil = spotifyBlockedUntil();
  const canAsk = loggedIn && !blockedUntil;
  const fromYouTube = account === 'youtube';
  const mode: PlaybackKind = fromYouTube ? 'youtube' : canAsk && premium !== 'no' ? 'premium' : 'embed';
  const owner = hostContributor(personal);
  // Without a login, a list built by genre belongs to this browser; a YouTube list belongs to YouTube play.
  const ownerId = fromYouTube ? YOUTUBE_ID : loggedIn ? profile!.id : GUEST_ID;
  const ownList = owner && owner.userId === ownerId ? owner : undefined;
  const ownSongs = ownList ? personalSongs(personal) : [];
  const { solo } = props;
  const names = solo ? props.soloRoster.map((p) => p.name) : players.map((p) => p.trim()).filter(Boolean);
  /** The names typed here: the teams, or the players without a phone. */
  const typed = solo ? props.soloNames : players;
  const setTyped = solo ? props.onSoloNamesChange : setPlayers;

  const activeDecks = normalizeDecks(decks);
  const deckKey = activeDecks.join();
  // Kept while nothing changed: with every song in it, the list is long.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const readySongs = useMemo(() => chooseSongs({ decks: activeDecks, mode, loggedIn: canAsk }), [deckKey, mode, canAsk]);
  const ownSource = source === 'own';
  const songs = ownSource ? ownSongs : readySongs;

  const pickDeck = (id: DeckId) => {
    const next = toggleDeck(activeDecks, id);
    setDecks(next);
    writeJson(DECK_KEY, next);
  };

  const deckCount = (id: DeckId) => {
    const all = deckSongs(id).length;
    const playable = playableSongs(deckSongs(id), mode, canAsk).length;
    return ts.deckCount(playable, all);
  };

  // ---- Building the host's own list ----

  const finishBuild = (
    id: number,
    built: Song[],
    label: string,
    from: Step,
    sources: PersonalDeck['contributors'][number]['sources'],
    note: string | null,
    plan: RefillPlan | null,
  ) => {
    if (id !== buildId.current) return; // cancelled
    setProgress(null);
    if (built.length < 5) {
      setError(note ?? (from === 'ytreview' ? msg().setup.tooFewSongs : msg().setup.tooFewFound(built.length, from === 'genres')));
      setStep(from);
      return;
    }
    const deck = savePersonalDeck({
      role: 'host',
      userId: ownerId,
      name: (!fromYouTube && loggedIn && profile!.display_name) || msg().app.you,
      sources,
      builtAt: new Date().toISOString(),
      label,
      songs: built,
      plan: plan ?? undefined,
      ...(from === 'genres' ? { genres } : {}),
    });
    props.onPersonalChange(deck);
    setSource('own');
    setStep('players');
    setError(note);
  };

  const failBuild = (id: number, e: unknown, from: Step) => {
    if (id !== buildId.current) return;
    setProgress(null);
    setError(errorMessage(e));
    setStep(from);
  };

  const buildGenres = () => {
    const id = ++buildId.current;
    const [from, to] = years;
    const label = `${SEARCH_GENRES.filter((g) => genres.includes(g.id)).map((g) => g.label).join(', ')} · ${decadesLabel(from, to)}`;
    setBuildReturn('genres');
    // From the game's own catalogue: no Spotify requests.
    finishBuild(id, playableSongs(genreSongs(genres, from, to), mode, canAsk), label, 'genres', [], null, null);
  };

  const chosenPlaylists = (playlists ?? []).filter((p) => picked.includes(p.id));
  const buildPlaylists = () => {
    if (!profile) return;
    const id = ++buildId.current;
    const label = chosenPlaylists.map((p) => p.name).join(', ');
    setBuildReturn('playlists');
    go('building');
    startList(newPlaylistPlan(chosenPlaylists), setProgress).then(
      ({ songs: built, plan, note }) => finishBuild(id, built, label, 'playlists', ['playlists'], note, plan),
      (e) => failBuild(id, e, 'playlists'),
    );
  };

  // ---- A YouTube playlist ----

  const ytId = playlistIdFrom(ytLink);
  const readYouTube = () => {
    if (!ytId) return setError(ts.ytBadLink);
    const id = ++buildId.current;
    const cancelled = () => id !== buildId.current;
    writeStored(YT_LINK_KEY, ytLink.trim());
    setBuildReturn('youtube');
    go('building');
    setProgress({ label: ts.ytReadingProgress, done: 0, total: 0 });
    fetchPlaylist(ytId, (done, total) => !cancelled() && setProgress({ label: msg().setup.ytReadingProgress, done, total }))
      .then(async (list) => {
        if (cancelled()) return;
        const found = toCandidates(list.videos);
        if (found.length === 0) throw new Error(msg().setup.ytNoSongs);
        setYtTitle(list.title);
        setProgress({ label: msg().setup.ytFindingYears, done: 0, total: found.length });
        const dated = await findYears(
          found,
          (now, done) => !cancelled() && setProgress({ label: msg().setup.ytFindingYears, done, total: now.length }),
          cancelled,
        );
        if (cancelled()) return;
        setProgress(null);
        setCandidates(dated);
        setStep('ytreview');
      })
      .catch((e) => failBuild(id, e, 'youtube'));
  };

  const updateCandidate = (videoId: string, change: Partial<YouTubeCandidate>) =>
    setCandidates((list) => list.map((c) => (c.videoId === videoId ? { ...c, ...change } : c)));

  const useCandidates = () => {
    const id = ++buildId.current;
    finishBuild(id, candidateSongs(candidates), ytTitle || ts.yourSongs, 'ytreview', [], null, null);
  };

  // Pasted song links: catalogue songs cost nothing, others one request each (with a login).
  const buildLinks = (ids: string[]) => {
    const id = ++buildId.current;
    setBuildReturn('links');
    go('building');
    songsFromLinks(ids, canAsk, setProgress).then(
      ({ songs: built, skipped }) => finishBuild(id, built, msg().links.label(built.length), 'links', [], skipped ? msg().links.skipped(skipped) : null, null),
      (e) => failBuild(id, e, 'links'),
    );
  };

  const cancelBuild = () => {
    buildId.current++;
    setProgress(null);
    go(buildReturn);
  };

  const loadPlaylists = async (more = false) => {
    setListBusy(true);
    setError(null);
    try {
      const page = await fetchPlaylists(more ? (playlists?.length ?? 0) : 0);
      setPlaylists(more ? [...(playlists ?? []), ...page.playlists] : page.playlists);
      setPlaylistTotal(page.total);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setListBusy(false);
    }
  };

  // One request lists every playlist, made when the screen opens.
  useEffect(() => {
    if (step === 'playlists' && playlists === null && !listBusy && canReadPlaylists) void loadPlaylists();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const togglePlaylist = (id: string) => {
    const next = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
    setPicked(next);
    writeJson(PLAYLISTS_KEY, next);
  };

  const toggleGenre = (id: string) => {
    const next = genres.includes(id) ? genres.filter((g) => g !== id) : genres.length >= MAX_GENRES ? genres : [...genres, id];
    setGenres(next);
    writeJson(GENRES_KEY, next);
  };
  const setYear = (i: 0 | 1, value: number) => {
    const next: [number, number] = [...years];
    next[i] = value;
    setYears(next);
  };
  const commitYears = () => {
    let [from, to] = years.map(clampYear) as [number, number];
    if (from > to) [from, to] = [to, from];
    setYears([from, to]);
    writeJson(YEARS_KEY, [from, to]);
  };

  // ---- Start ----

  const start = () => {
    setError(null);
    if (names.length === 0) return setError(ts.addPlayer);
    if (yearQuiz) return props.onStartNewYear(mode);
    if (songs.length < names.length + 1) return setError(ts.tooFewSongs);
    if (duel && !plays) return setError(ts.loading);
    if (duel && makePairs(plays!.countedSongs(songs, measure)).length < LEAST_PAIRS) return setError(t.duel.tooFew[measure]);
    props.onStart({
      players: names,
      targetCards: target,
      gameMode,
      extras,
      songStart,
      sameCard,
      takeTurns,
      answerSeconds,
      wrongCosts,
      measure,
      mode,
      songs,
      refill: ownSource ? (ownList?.plan as RefillPlan | undefined) : undefined,
      backdrop: ownSource ? backdropOfGenres(ownList?.genres ?? []) : backdropOfDecks(activeDecks),
    });
  };

  // ---- Shared bits ----

  /** What the music is, in a few words. */
  const what = ownSource
    ? ownList?.label ?? ts.ownList
    : activeDecks
        .map((id) => t.decks[id].title)
        .filter(Boolean)
        .join(', ');
  const steps = props.newYear ? [ts.steps[0], ts.steps[2]] : ts.steps;
  const stepIndex = step === 'account' ? 0 : step === 'players' ? steps.length - 1 : 1;
  const stepBar = (
    <>
    {props.newYear && <EveTitle />}
    <ol className="steps" aria-label={ts.stepsLabel}>
      {steps.map((label, i) => (
        <li key={label} className={i === stepIndex ? 'current' : i < stepIndex ? 'done' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
          <span className="num">{i < stepIndex ? '✓' : i + 1}</span> {label}
        </li>
      ))}
    </ol>
    </>
  );
  const back = (to: Step, label = ts.back) => (
    <p>
      <button className="link" onClick={() => go(to)}>
        ← {label}
      </button>
    </p>
  );
  const errorLine = error && (
    <p className="warn center">
      <Rich text={error} />
    </p>
  );

  // The game ships with its own Spotify app, so the Client ID field is tucked
  // away for hosts who want to use their own app instead.
  const clientIdInput = (
    <>
      <label className="field">
        <span>
          {ts.clientIdLabel}
          {BUILT_IN_CLIENT_ID ? ts.clientIdOwn : ''}
        </span>
        <input
          value={clientIdOverride}
          placeholder={ts.clientIdPlaceholder}
          onChange={(e) => {
            setClientIdOverride(e.target.value);
            setClientId(e.target.value);
          }}
        />
      </label>
      <p className="hint">
        {ts.redirectBefore} <code>{redirectUri()}</code> {ts.redirectAfter}
      </p>
    </>
  );
  const clientIdField = BUILT_IN_CLIENT_ID ? (
    <details className="own-app" open={!!clientIdOverride}>
      <summary>{ts.ownApp}</summary>
      {clientIdInput}
    </details>
  ) : (
    clientIdInput
  );

  // ---- Step 1: Spotify ----

  if (step === 'account') {
    const needsLogin = useLogin && !canReadPlaylists;
    return (
      <SetupPage stepBar={stepBar}>
        <p>
          <button className="link" onClick={props.onBack}>
            ← {ts.back}
          </button>
        </p>
        {!props.newYear && playedBefore && songs.length > 0 && canRepeat(account, source, profile, personal) && (
          <div className="choices">
            <Choice icon="↺" title={ts.sameAsLast} detail={ts.sameAsLastDetail(what, songs.length)} onSelect={() => go('players')} />
          </div>
        )}
        <section className="panel">
          <h2>{ts.loginQuestion}</h2>
          <div className="mode-options" role="radiogroup" aria-label={ts.loginQuestion}>
            <ModeOption
              value="login"
              current={account}
              onSelect={setAccount}
              title={ts.loginTitle}
              detail={ts.loginDetail}
            />
            <ModeOption
              value="guest"
              current={account}
              onSelect={setAccount}
              title={ts.guestTitle}
              detail={ts.guestDetail}
            />
            <ModeOption
              value="youtube"
              current={account}
              onSelect={setAccount}
              title={ts.youtubeTitle}
              detail={ts.youtubeDetail}
              tag={ts.youtubeTag}
            />
          </div>
          {profile && (
            <p className="hint spotify-box">
              <Rich text={ts.loggedInAs(profile.display_name)} />{' '}
              <button className="link" onClick={onLogout}>
                {ts.logOut}
              </button>
            </p>
          )}
          {useLogin && !profile && clientIdField}
          {authMessage && (
            <p className="warn">
              <Rich text={authMessage} />
            </p>
          )}
        </section>

        {needsLogin ? (
          <button className="spotify big" disabled={!clientId.trim()} onClick={() => props.onLogin(PLAYLIST_SCOPES)}>
            {profile ? ts.allowPlaylists : ts.loginTitle}
          </button>
        ) : (
          <button className="primary big" disabled={!account} onClick={() => go(props.newYear ? 'players' : 'source')}>
            {props.newYear ? ts.continue : ts.nextMusic}
          </button>
        )}
      </SetupPage>
    );
  }

  // ---- Step 2: Music ----

  if (step === 'source') {
    return (
      <SetupPage stepBar={stepBar} back={back('account', fromYouTube ? ts.playingWithYouTube : useLogin ? ts.playingWithLogin : ts.playingWithoutLogin)} title={ts.sourceQuestion}>
        <div className="choices" role="radiogroup" aria-label={ts.sourceQuestion}>
          <Choice
            icon="📦"
            title={ts.readyTitle}
            detail={ts.readyDetail}
            selected={source === 'ready'}
            onSelect={() => setSource('ready')}
          />
          <Choice
            icon="🎛️"
            title={ts.ownTitle}
            detail={fromYouTube ? ts.ownDetailYouTube : ts.ownDetail}
            tag={loggedIn || fromYouTube ? undefined : ts.ownTag}
            tagKind="warn"
            selected={source === 'own'}
            onSelect={() => setSource('own')}
          />
        </div>
        <button className="primary big" onClick={() => go(source === 'own' ? 'own' : 'ready')}>
          {ts.continue}
        </button>
      </SetupPage>
    );
  }

  if (step === 'ready') {
    return (
      <SetupPage stepBar={stepBar} back={back('source')} title={ts.pickLists}>
        <p className="hint">{ts.pickListsHint}</p>
        <div className="mode-options deck-options" role="group" aria-label={ts.pickLists}>
          {DECKS.map((d) => (
            <DeckOption key={d.id} title={t.decks[d.id].title} detail={t.decks[d.id].detail} count={deckCount(d.id)} checked={activeDecks.includes(d.id)} onToggle={() => pickDeck(d.id)} />
          ))}
        </div>
        {fromYouTube ? <p className="hint">{ts.youtubeListsHint}</p> : !loggedIn && <p className="hint">{ts.withoutLoginHint}</p>}
        {errorLine}
        <button
          className="primary big"
          disabled={readySongs.length === 0}
          onClick={() => {
            setSource('ready');
            go('players');
          }}
        >
          {ts.continueWith(readySongs.length)}
        </button>
      </SetupPage>
    );
  }

  if (step === 'own') {
    return (
      <SetupPage stepBar={stepBar} back={back('source')} title={ts.howPick}>
        {loggedIn && !fromYouTube && (
          <p className="hint">
            <Rich text={ts.loggedInAs(profile?.display_name ?? '')} />
          </p>
        )}
        <div className="choices">
          <Choice icon="🎸" title={ts.byGenre} detail={ts.byGenreDetail} onSelect={() => go('genres')} />
          {fromYouTube ? (
            <Choice
              icon="📃"
              title={ts.fromYouTubePlaylist}
              detail={ts.fromYouTubePlaylistDetail}
              tag={youTubeKey() ? undefined : ts.needsYouTubeKey}
              tagKind="warn"
              onSelect={() => go('youtube')}
            />
          ) : (
            <>
              <Choice
                icon="📃"
                title={ts.fromPlaylists}
                detail={ts.fromPlaylistsDetail}
                tag={loggedIn ? undefined : ts.playlistsTag}
                tagKind="warn"
                disabled={!loggedIn}
                onSelect={() => go('playlists')}
              />
              <Choice icon="🔗" title={ts.fromLinks} detail={ts.fromLinksDetail} onSelect={() => go('links')} />
            </>
          )}
          {ownList && ownSongs.length > 0 && (
            <Choice
              icon="↺"
              title={ts.lastList}
              detail={ts.lastListDetail(ownList.label ?? ts.yourSongs, ownSongs.length)}
              onSelect={() => {
                setSource('own');
                go('players');
              }}
            />
          )}
        </div>
        {errorLine}
      </SetupPage>
    );
  }

  if (step === 'genres') {
    const [from, to] = years;
    return (
      <SetupPage stepBar={stepBar} back={back('own')} title={ts.genresAndYears}>
        <section className="panel">
          <h2>
            {ts.genres} <span className="muted">{ts.pickGenres(MAX_GENRES)}</span>
          </h2>
          <div className="chips" role="group" aria-label={ts.genres}>
            {SEARCH_GENRES.map((g) => (
              <button
                key={g.id}
                role="checkbox"
                aria-checked={genres.includes(g.id)}
                className={`chip ${genres.includes(g.id) ? 'selected' : ''}`}
                disabled={!genres.includes(g.id) && genres.length >= MAX_GENRES}
                onClick={() => toggleGenre(g.id)}
              >
                {g.label}
              </button>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>{ts.years}</h2>
          <div className="year-range">
            <label className="field">
              <span>{ts.from}</span>
              <input type="number" inputMode="numeric" min={FIRST_YEAR} max={THIS_YEAR} value={from} onChange={(e) => setYear(0, Number(e.target.value))} onBlur={commitYears} />
            </label>
            <label className="field">
              <span>{ts.to}</span>
              <input type="number" inputMode="numeric" min={FIRST_YEAR} max={THIS_YEAR} value={to} onChange={(e) => setYear(1, Number(e.target.value))} onBlur={commitYears} />
            </label>
          </div>
          <div className="chips decade-chips">
            {[1960, 1970, 1980, 1990, 2000, 2010, 2020].map((d) => (
              <button
                key={d}
                className={`chip ${from === d && to === Math.min(d + 9, THIS_YEAR) ? 'selected' : ''}`}
                onClick={() => {
                  setYears([d, Math.min(d + 9, THIS_YEAR)]);
                  writeJson(YEARS_KEY, [d, Math.min(d + 9, THIS_YEAR)]);
                }}
              >
                {ts.decade(d)}
              </button>
            ))}
            <button
              className={`chip ${from === FIRST_YEAR && to === THIS_YEAR ? 'selected' : ''}`}
              onClick={() => {
                setYears([FIRST_YEAR, THIS_YEAR]);
                writeJson(YEARS_KEY, [FIRST_YEAR, THIS_YEAR]);
              }}
            >
              {ts.allYears}
            </button>
          </div>
        </section>
        {errorLine}
        <button className="primary big" disabled={genres.length === 0} onClick={buildGenres}>
          {ts.buildList}
        </button>
      </SetupPage>
    );
  }

  if (step === 'playlists') {
    const songsPicked = chosenPlaylists.reduce((n, p) => n + p.tracks, 0);
    return (
      <SetupPage stepBar={stepBar} back={back('own')} title={ts.yourPlaylists}>
        {!canReadPlaylists ? (
          <>
            <p className="hint">{ts.needPlaylistOk}</p>
            <button className="spotify big" onClick={() => props.onLogin(PLAYLIST_SCOPES)}>
              {ts.allowPlaylists}
            </button>
          </>
        ) : playlists === null ? (
          <>
            {waitNotice}
            <p className="hint" role="status">
              {listBusy ? ts.loadingPlaylists : ''}
            </p>
          </>
        ) : (
          <>
            <p className="hint">{ts.playlistCount(playlistTotal)}</p>
            {playlists.length === 0 && <p className="hint">{ts.noPlaylists}</p>}
            <div className="mode-options deck-options" role="group" aria-label={ts.yourPlaylists}>
              {playlists.map((p) => (
                <DeckOption
                  key={p.id}
                  title={p.name}
                  detail={p.owner ? ts.playlistBy(p.owner) : ''}
                  count={String(p.tracks)}
                  image={p.image}
                  checked={picked.includes(p.id)}
                  onToggle={() => togglePlaylist(p.id)}
                />
              ))}
            </div>
            {playlists.length < playlistTotal && (
              <button className="ghost add" disabled={listBusy} onClick={() => void loadPlaylists(true)}>
                {listBusy ? ts.loading : ts.showMore(playlistTotal - playlists.length)}
              </button>
            )}
            {chosenPlaylists.length > 0 && (
              <p className="info warn-info">
                <span aria-hidden="true">ℹ️</span>
                <span>
                  <Rich text={ts.playlistFetchInfo} />
                </span>
              </p>
            )}
          </>
        )}
        {errorLine}
        {canReadPlaylists && (
          <button className="primary big" disabled={chosenPlaylists.length === 0} onClick={buildPlaylists}>
            {chosenPlaylists.length ? ts.usePlaylists(chosenPlaylists.length, songsPicked) : ts.pickOnePlaylist}
          </button>
        )}
      </SetupPage>
    );
  }

  if (step === 'youtube') {
    const hasKey = !!youTubeKey();
    return (
      <SetupPage stepBar={stepBar} back={back('own')} title={ts.ytTitle}>
        <section className="panel">
          <label className="field">
            <span>{ts.ytLinkLabel}</span>
            <input
              value={ytLink}
              inputMode="url"
              placeholder={ts.ytLinkPlaceholder}
              onChange={(e) => {
                setYtLink(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && ytId && hasKey && readYouTube()}
            />
          </label>
          <p className="hint">{ts.ytLinkHint}</p>
          {!BUILT_IN_YOUTUBE_KEY && !ytKey && <p className="warn">{ts.ytNeedKey}</p>}
          <details className="own-app" open={!BUILT_IN_YOUTUBE_KEY || !!ytKey}>
            <summary>{ts.ytOwnKey}</summary>
            <label className="field">
              <span>
                {ts.ytKeyLabel}
                {BUILT_IN_YOUTUBE_KEY ? ts.ytKeyOwn : ''}
              </span>
              <input
                value={ytKey}
                placeholder={ts.ytKeyPlaceholder}
                onChange={(e) => {
                  setYtKey(e.target.value);
                  setYouTubeKeyOverride(e.target.value);
                }}
              />
            </label>
            <p className="hint">{ts.ytKeyHint}</p>
          </details>
        </section>
        <p className="info warn-info">
          <span aria-hidden="true">ℹ️</span>
          <span>
            <Rich text={ts.ytYearsInfo} />
          </span>
        </p>
        {errorLine}
        <button className="primary big" disabled={!ytLink.trim() || !hasKey} onClick={readYouTube}>
          {ts.ytRead}
        </button>
      </SetupPage>
    );
  }

  if (step === 'ytreview') {
    const kept = candidates.filter((c) => !c.skip);
    const withYear = kept.filter((c) => c.year !== null).length;
    const usable = candidateSongs(candidates).length;
    // Songs without a year first, so they are easy to find.
    const ordered = [...candidates.filter((c) => c.year === null), ...candidates.filter((c) => c.year !== null)];
    const sourceLabel = (c: YouTubeCandidate) =>
      c.source === 'catalogue' ? ts.ytFromCatalogue : c.source === 'musicbrainz' ? ts.ytFromMusicBrainz : c.source === 'spotify' ? ts.ytFromSpotify : ts.ytNoYear;
    return (
      <SetupPage stepBar={stepBar} back={back('youtube')} title={ts.ytReview}>
        <p className="hint">{ts.ytReviewHint}</p>
        <p className="center">
          <Rich text={ts.ytCounts(withYear, kept.length - withYear)} />
        </p>
        <ul className="yt-review">
          {ordered.map((c) => (
            <li key={c.videoId} className={c.skip ? 'skipped' : ''}>
              <input type="checkbox" checked={!c.skip} aria-label={ts.ytKeep(c.title)} onChange={(e) => updateCandidate(c.videoId, { skip: !e.target.checked })} />
              <span className="yt-song">
                <input aria-label={ts.ytSongTitle} value={c.title} onChange={(e) => updateCandidate(c.videoId, { title: e.target.value })} />
                <input aria-label={ts.ytSongArtist} className="muted" value={c.artist} onChange={(e) => updateCandidate(c.videoId, { artist: e.target.value })} />
              </span>
              <span className="yt-year">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1900}
                  max={THIS_YEAR}
                  aria-label={ts.ytYear(c.title)}
                  value={c.year ?? ''}
                  onChange={(e) => {
                    const y = Number.parseInt(e.target.value, 10);
                    updateCandidate(c.videoId, Number.isFinite(y) && y >= 1900 && y <= THIS_YEAR ? { year: y } : { year: null, source: null });
                  }}
                />
                <small className={`tag ${c.year === null ? 'warn' : 'ok'}`}>{sourceLabel(c)}</small>
              </span>
            </li>
          ))}
        </ul>
        {errorLine}
        <button className="primary big" disabled={usable === 0} onClick={useCandidates}>
          {ts.ytUse(usable)}
        </button>
      </SetupPage>
    );
  }

  if (step === 'links') {
    return (
      <SetupPage stepBar={stepBar} back={back('own')} title={t.links.title}>
        <section className="panel">
          <PasteLinks buttonLabel={t.links.use} onIds={buildLinks} />
        </section>
        {errorLine}
      </SetupPage>
    );
  }

  if (step === 'building') {
    return (
      <SetupPage stepBar={stepBar} title={buildReturn === 'genres' ? ts.building : buildReturn === 'youtube' ? ts.ytReading : buildReturn === 'links' ? t.errors.readingSongs : ts.readingPlaylists}>
        {waitNotice}
        <section className="panel">
          <p className="progress" role="status">
            {progress?.label ?? ts.starting}
            <progress value={progress?.done ?? 0} max={progress?.total || 1} />
            {progress && progress.total > 0 && (
              <span className="hint">{ts.progress(progress.done, progress.total)}</span>
            )}
          </p>
        </section>
        <button className="ghost big" onClick={cancelBuild}>
          {ts.cancel}
        </button>
      </SetupPage>
    );
  }

  // ---- Step 3: Players & play ----

  const starts: Record<SongStart, { name: string; detail: string }> = {
    beginning: { name: t.modes.startBeginning, detail: t.modes.startBeginningDetail },
    middle: { name: t.modes.startMiddle, detail: t.modes.startMiddleDetail },
    random: { name: t.modes.startRandom, detail: t.modes.startRandomDetail },
  };
  const summary = summarize(songs);
  return (
    <SetupPage stepBar={stepBar} className="players-step">
      {props.newYear ? (
        <div className="music-summary ny-summary">
          <span>
            <strong>🎆 {t.newYear.setupTitle}</strong> · {t.newYear.setupDetail}
            <span className="big-screen">📺 {t.tv.bestWithTvDetail}</span>
          </span>
          <button className="link" onClick={() => go('account')}>
            {ts.change}
          </button>
        </div>
      ) : (
      <div className="music-summary">
        <span>
          {yearQuiz ? (
            <>
              <strong>{t.newYear.setupTitle}</strong> · {t.newYear.ownMusic}
            </>
          ) : (
            <>
              <strong>{ownSource && ownList?.plan ? ts.songsToStart(songs.length) : ts.songs(songs.length)}</strong> · {what}
            </>
          )}
        </span>
        {!yearQuiz && (
          <button className="link" onClick={() => go(source === 'own' ? 'own' : 'source')}>
            {ts.change}
          </button>
        )}
      </div>
      )}
      {!yearQuiz && ownSource && ownList?.plan ? <p className="hint">{ts.moreFetched}</p> : null}
      {!yearQuiz && ownSource && summary.decades.length > 1 && (
        <ul className="decades" aria-label={ts.perDecade}>
          {summary.decades.map(([decade, count]) => (
            <li key={decade}>
              <span className="bar" style={{ height: `${Math.max(6, (count / Math.max(...summary.decades.map(([, n]) => n))) * 100)}%` }} />
              <span className="n">{count}</span>
              <span className="d">{ts.decade(decade)}</span>
            </li>
          ))}
        </ul>
      )}

      <section className="panel players">
        <h2>{ts.whoPlays}</h2>
        <ChoiceChips label={ts.whoPlays} options={[false, true]} value={solo} onSelect={props.onSoloChange} nameOf={(alone) => (alone ? ts.everyoneAlone : ts.inTeams)} />
        <p className="hint">{solo ? ts.everyoneAloneDetail : ts.inTeamsDetail}</p>
        <ul className="player-list">
          {typed.map((name, i) => (
            <li key={i}>
              <input
                aria-label={ts.playerName(i + 1)}
                value={name}
                maxLength={MAX_TEAM_NAME}
                autoFocus={solo && !name}
                onChange={(e) => setTyped(typed.map((p, j) => (j === i ? e.target.value : p)))}
              />
              {(solo || players.length > 1) && (
                <button className="ghost" aria-label={ts.remove(name)} onClick={() => setTyped(typed.filter((_, j) => j !== i))}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {typed.length < 8 && (
          <button className="ghost add" onClick={() => setTyped([...typed, solo ? '' : t.app.defaultTeam(players.length + 1)])}>
            {ts.addPlayerButton}
          </button>
        )}
      </section>

      {props.invite}

      {!props.newYear && (
      <section className="panel modes">
        <h2>{t.modes.title}</h2>
        <ModePicker mode={gameMode} onSelect={pickMode} yearQuiz={season ? undefined : { chosen: yearQuiz, onSelect: () => pickYearQuiz(true) }} extras={extras} onToggle={(e) => setChosenExtras((cur) => (cur.includes(e) ? cur.filter((x) => x !== e) : [...cur, e]))} />
      </section>
      )}

      <section className="panel rules">
        <h2>{ts.rulesTitle}</h2>
        <div className="options">
          {!yearQuiz && (
          <>
          <div className="option">
        <label className="field">
          <span>{duel ? t.duel.toWin : gameMode === 'buzz' ? t.modes.buzzToWin : usesStars(rules) ? t.modes.pointsToWin : ts.cardsToWin}</span>
          <input type="number" min={3} max={30} value={target} onChange={(e) => setTarget(Math.max(3, Math.min(30, Number(e.target.value) || 10)))} />
        </label>
          </div>
        {gameMode === 'shared' && (
          <>
            <OptionRow
              title={t.modes.orderTitle}
              options={[false, true]}
              value={takeTurns}
              onSelect={setTakeTurns}
              nameOf={(turns) => (turns ? t.modes.orderTurns : t.modes.orderAtOnce)}
              detail={takeTurns ? t.modes.orderTurnsDetail : t.modes.orderAtOnceDetail}
            />
            <OptionRow
              title={t.modes.cardTitle}
              options={[true, false]}
              value={sameCard}
              onSelect={setSameCard}
              nameOf={(same) => (same ? t.modes.cardSame : t.modes.cardOwn)}
              detail={sameCard ? t.modes.cardSameDetail : t.modes.cardOwnDetail}
            />
          </>
        )}
        {gameMode === 'buzz' && (
          <>
            <OptionRow
              title={t.modes.answerTimeTitle}
              options={ANSWER_SECONDS}
              value={answerSeconds}
              onSelect={setAnswerSeconds}
              nameOf={t.modes.answerTime}
              detail={answerSeconds ? t.modes.answerTimeDetail : t.modes.answerTimeNoneDetail}
            />
            <OptionRow
              title={t.modes.wrongTitle}
              options={[false, true]}
              value={wrongCosts}
              onSelect={setWrongCosts}
              nameOf={t.modes.wrongName}
              detail={wrongCosts ? t.modes.wrongCostsDetail : t.modes.wrongFreeDetail}
            />
          </>
        )}
        {duel && (
          <OptionRow
            title={t.duel.measureTitle}
            options={MEASURES}
            value={measure}
            onSelect={setMeasure}
            nameOf={(m) => t.duel.measure[m]}
            detail={
              <>
                {t.duel.measureDetail[measure]} {plays && t.duel.songsCounted(plays.countedSongs(songs, measure).length, songs.length)}
              </>
            }
          />
        )}
        {gameMode !== 'intro' && !duel && (
          <OptionRow
            title={t.modes.startTitle}
            options={SONG_STARTS}
            value={songStart}
            onSelect={setSongStart}
            nameOf={(start) => starts[start].name}
            detail={starts[songStart].detail}
          />
        )}
          </>
          )}
          <OptionRow
            title={t.sound.title}
            options={[false, true]}
            value={videoMode}
            onSelect={(on) => {
              const next = on ? 'on' : 'off';
              saveVideos(next);
              setVideos(next);
            }}
            nameOf={(on) => (on ? t.sound.video : fromYouTube ? t.sound.youtube : t.sound.spotify)}
            detail={
              <>
                {videoMode ? (fromYouTube ? t.sound.videoDetailYouTube : t.sound.videoDetail) : fromYouTube ? t.sound.youtubeDetail : t.sound.spotifyDetail} {!oneScreen && t.sound.changeLater}
              </>
            }
          >
        <p className="hint">
          {mode === 'youtube'
            ? ts.playsYouTube
            : mode === 'premium'
            ? premium === 'yes' ? ts.playsPremium : ts.playsMaybePremium
            : loggedIn && blockedUntil
              ? ts.playsBlocked(new Date(blockedUntil).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }))
              : loggedIn
              ? ts.playsNotPremium
              : ts.playsGuest}
        </p>
          </OptionRow>
          {!oneScreen && (
          <OptionRow
            title={t.tv.screenTitle}
            options={[false, true]}
            value={tvScreen}
            onSelect={pickScreen}
            nameOf={(on) => (on ? t.tv.screenTv : t.tv.screenUsual)}
            detail={tvScreen ? t.tv.screenTvDetail : t.tv.screenUsualDetail}
          />
          )}
        </div>
      </section>

      <div className="start-bar">
        {/* In the bar, as the button is in reach far from the end of the page. */}
        {errorLine}
        <p className="hint">{ts.ready(yearQuiz ? t.newYear.setupTitle : [gameMode, ...extras].map((m) => t.modes[m]).join(' + '), names.length, props.phones)}</p>
        <button className="primary big" onClick={start}>
          {ts.startGame}
        </button>
      </div>
    </SetupPage>
  );
}

/** One screen of the setup: the steps, the way back and the title, then what is asked. */
function SetupPage(props: { stepBar: ReactNode; back?: ReactNode; title?: string; className?: string; children: ReactNode }) {
  return (
    <main className={`setup flow ${props.className ?? ''}`.trim()}>
      {props.stepBar}
      {props.back}
      {props.title && <h2 className="screen-title">{props.title}</h2>}
      {props.children}
    </main>
  );
}

/** One of the rules: its title, the choices as chips, and what the chosen one means. */
function OptionRow<T extends string | number | boolean>({ title, detail, children, ...chips }: { title: string; detail: ReactNode; options: readonly T[]; value: T; onSelect: (value: T) => void; nameOf: (option: T) => string; children?: ReactNode }) {
  return (
    <div className="option">
      <h3 className="start-title">{title}</h3>
      <ChoiceChips label={title} {...chips} />
      <p className="hint start-detail">{detail}</p>
      {children}
    </div>
  );
}

function ModeOption<T extends string>(props: { value: T; current: T | null; onSelect: (v: T) => void; title: string; detail: string; tag?: string }) {
  const selected = props.value === props.current;
  return (
    <button role="radio" aria-checked={selected} className={`mode ${selected ? 'selected' : ''}`} onClick={() => props.onSelect(props.value)}>
      <strong>{props.title}</strong>
      <span>{props.detail}</span>
      {props.tag && <span className="tag ok">{props.tag}</span>}
    </button>
  );
}

function DeckOption(props: { title: string; detail: string; count?: string; image?: string | null; checked: boolean; onToggle: () => void }) {
  return (
    <button
      role="checkbox"
      aria-checked={props.checked}
      className={`mode deck ${props.image !== undefined ? 'with-cover' : ''} ${props.checked ? 'selected' : ''}`}
      onClick={props.onToggle}
    >
      <span className="tick" aria-hidden="true">
        {props.checked ? '✓' : ''}
      </span>
      {props.image !== undefined && (props.image ? <img className="cover" src={props.image} alt="" loading="lazy" /> : <span className="cover" aria-hidden="true" />)}
      <strong>{props.title}</strong>
      {props.count && <span className="count">{props.count}</span>}
      <span className="detail">{props.detail}</span>
    </button>
  );
}
