/**
 * PeerJS refuses a message over about 16 kB, and reports it as an error on the
 * connection. The game with many teams and long timelines is bigger than that,
 * and so are the songs a phone sends from its Spotify: those go in parts.
 */

/** PeerJS's limit is 16300 bytes. */
const MAX_BYTES = 16000;
/** Characters in one part: at most 3 bytes each, so a part always fits. */
const PART_LENGTH = 5000;
/** More parts than any message of the game has: not from the game. */
const MAX_PARTS = 400;

interface Part {
  type: 'part';
  /** Which part, from 0, of how many. */
  n: number;
  of: number;
  text: string;
}

/** The message as it is when it fits, else its parts. */
export function inParts(message: unknown): unknown[] {
  const json = JSON.stringify(message);
  if (json.length * 3 < MAX_BYTES || new TextEncoder().encode(json).byteLength < MAX_BYTES) return [message];
  const of = Math.ceil(json.length / PART_LENGTH);
  return Array.from({ length: of }, (_, n): Part => ({ type: 'part', n, of, text: json.slice(n * PART_LENGTH, (n + 1) * PART_LENGTH) }));
}

const isPart = (data: unknown): data is Part => !!data && typeof data === 'object' && (data as Part).type === 'part';

/**
 * Puts one connection's parts together again. Gives each whole message, and
 * undefined while parts are missing. They arrive in order.
 */
export function joinParts(): (data: unknown) => unknown {
  let texts: string[] = [];
  return (data) => {
    if (!isPart(data)) return data;
    if (data.n === 0) texts = [];
    if (data.n !== texts.length || typeof data.text !== 'string' || !(data.of <= MAX_PARTS)) {
      texts = [];
      return undefined;
    }
    texts.push(data.text);
    if (texts.length < data.of) return undefined;
    const json = texts.join('');
    texts = [];
    try {
      return JSON.parse(json);
    } catch {
      return undefined;
    }
  };
}
