import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { correctYear, createGame, nobodyKnows, nextTurn, type Song } from './engine';

const songs: Song[] = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: `Artist ${i}`, year: 1960 + i }));
const newGame = () => createGame({ playerNames: ['A', 'B'], targetCards: 10, songs, mode: 'buzz' });

let store: Map<string, string>;
let writes: string[];
let full: boolean;
/** Loaded afresh, like a page. */
const page = async () => {
  vi.resetModules();
  return import('./savedGame');
};

beforeEach(() => {
  store = new Map();
  writes = [];
  full = false;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('QuotaExceededError');
      writes.push(k);
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the saved game', () => {
  it('comes back after a reload as it was, turn after turn, with the deck written once', async () => {
    let game = newGame();
    (await page()).saveGame(game);
    for (let i = 0; i < 5; i++) {
      // A reload every turn: the deck read back is not written again either.
      const { loadGame, saveGame } = await page();
      expect(loadGame()).toEqual(JSON.parse(JSON.stringify(game)));
      game = nextTurn(nobodyKnows(loadGame()!));
      saveGame(game);
    }
    expect((await page()).loadGame()!.deck).toEqual(game.deck);
    expect(writes.filter((k) => k === 'mq.gameDeck')).toHaveLength(1);
  });

  it('writes the deck again when a song in it changed', async () => {
    const { saveGame } = await page();
    const game = newGame();
    saveGame(game);
    const fixed = correctYear(game, game.deck[3].id, 1900);
    expect(fixed.deck[3].year).toBe(1900);
    saveGame(fixed);
    expect((await page()).loadGame()!.deck).toEqual(fixed.deck);
  });

  it('keeps an empty deck', async () => {
    const { saveGame } = await page();
    const game = { ...newGame(), deck: [] };
    saveGame(game);
    expect((await page()).loadGame()!.deck).toEqual([]);
  });

  it('reads a game an earlier version saved', async () => {
    const game = newGame();
    store.set('mq.game', JSON.stringify(game));
    expect((await page()).loadGame()).toEqual(JSON.parse(JSON.stringify(game)));
  });

  it("leaves the lists chosen in the setup alone, through a game and a visit without one", async () => {
    store.set('mq.deck', '["swedish"]');
    const { saveGame } = await page();
    saveGame(newGame());
    expect(store.get('mq.deck')).toBe('["swedish"]');
    saveGame(null);
    const later = await page();
    expect(later.loadGame()).toBeNull();
    later.saveGame(null);
    expect(store.get('mq.deck')).toBe('["swedish"]');
  });

  it("reads a game whose deck was saved in the setup's place, and frees that place", async () => {
    const { saveGame } = await page();
    const game = newGame();
    saveGame(game);
    store.set('mq.deck', store.get('mq.gameDeck')!);
    store.delete('mq.gameDeck');
    expect((await page()).loadGame()!.deck).toEqual(game.deck);
    expect(store.has('mq.deck')).toBe(false);
    expect((await page()).loadGame()!.deck).toEqual(game.deck);
  });

  it('writes its deck again after another tab saved its own', async () => {
    const here = await page();
    const game = newGame();
    here.saveGame(game);
    (await page()).saveGame(newGame());
    here.saveGame(game);
    expect((await page()).loadGame()!.deck).toEqual(game.deck);
  });

  it('removes everything when the game is left', async () => {
    const { saveGame, loadGame } = await page();
    saveGame(newGame());
    saveGame(null);
    expect(store.size).toBe(0);
    expect(loadGame()).toBeNull();
  });

  it('goes on when the storage is full', async () => {
    const { saveGame } = await page();
    full = true;
    expect(() => saveGame(newGame())).not.toThrow();
  });
});
