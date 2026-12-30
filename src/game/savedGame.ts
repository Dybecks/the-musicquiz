/**
 * The game kept in this browser, so a reload carries on with it.
 *
 * The deck can hold every song in the catalogue (close to a million characters),
 * while a turn only takes songs off its front. So the deck has a place of its
 * own, written when it is dealt or changed, and the game itself, saved at every
 * change, just says how many songs are left of it.
 */
import type { GameState, Song } from './engine';

const GAME_KEY = 'mq.game';
const DECK_KEY = 'mq.gameDeck';
/** Where the deck was for a short while. It is Setup's place for the chosen lists, so saving a game erased them. */
const OLD_DECK_KEY = 'mq.deck';
/** Which deck is in DECK_KEY: another tab may have put its own there. */
const DECK_ID_KEY = 'mq.deckId';

type SavedGame = Omit<GameState, 'deck'> & { deck?: Song[]; deckId?: string; deckLeft?: number };

/** The deck in DECK_KEY, as last written or read here. */
let kept: { id: string; songs: readonly Song[] } | null = null;

/** Whether `deck` is what is left of `whole` after taking songs off its front. */
function isRestOf(deck: readonly Song[], whole: readonly Song[]): boolean {
  const taken = whole.length - deck.length;
  return taken >= 0 && deck.every((s, i) => s === whole[taken + i]);
}

export function saveGame(game: GameState | null): void {
  try {
    if (!game) {
      kept = null;
      for (const key of [GAME_KEY, DECK_KEY, DECK_ID_KEY]) localStorage.removeItem(key);
      return;
    }
    const { deck, ...rest } = game;
    if (!kept || !isRestOf(deck, kept.songs) || localStorage.getItem(DECK_ID_KEY) !== kept.id) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      kept = null;
      localStorage.setItem(DECK_KEY, JSON.stringify(deck));
      localStorage.setItem(DECK_ID_KEY, id);
      kept = { id, songs: deck };
    }
    localStorage.setItem(GAME_KEY, JSON.stringify({ ...rest, deckId: kept.id, deckLeft: deck.length } satisfies SavedGame));
  } catch {
    /* storage full or not allowed: the game goes on, but a reload can't bring it back */
  }
}

/** Moves a deck an earlier version put among Setup's choices to its own place. */
function moveOldDeck(): void {
  const old = localStorage.getItem(OLD_DECK_KEY);
  // The chosen lists are a list of names; a deck is a list of songs.
  if (!old?.startsWith('[{')) return;
  localStorage.removeItem(OLD_DECK_KEY);
  if (localStorage.getItem(DECK_KEY) === null) localStorage.setItem(DECK_KEY, old);
}

export function loadGame(): GameState | null {
  try {
    moveOldDeck();
    const saved = JSON.parse(localStorage.getItem(GAME_KEY) ?? 'null') as SavedGame | null;
    if (!saved) return null;
    const { deckId, deckLeft = 0, ...game } = saved;
    // Saved by an earlier version, with the deck in it.
    if (game.deck) return game as GameState;
    if (!deckId || localStorage.getItem(DECK_ID_KEY) !== deckId) return null;
    const songs = JSON.parse(localStorage.getItem(DECK_KEY) ?? 'null') as Song[] | null;
    if (!Array.isArray(songs) || songs.length < deckLeft) return null;
    kept = { id: deckId, songs };
    return { ...game, deck: songs.slice(songs.length - deckLeft) };
  } catch {
    return null;
  }
}
