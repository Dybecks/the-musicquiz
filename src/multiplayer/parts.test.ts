import { describe, expect, it } from 'vitest';
import { inParts, joinParts } from './parts';

/** PeerJS's own limit. */
const LIMIT = 16300;
const bytes = (data: unknown) => new TextEncoder().encode(JSON.stringify(data)).byteLength;

describe('messages in parts', () => {
  it('sends a small message as it is', () => {
    const message = { type: 'state', view: {} };
    expect(inParts(message)).toEqual([message]);
    expect(joinParts()(message)).toBe(message);
  });

  it('splits a big message into parts PeerJS takes, and puts it together again', () => {
    // Quotes, Swedish letters and emoji: they take more bytes than characters.
    const message = { type: 'state', songs: Array.from({ length: 400 }, (_, i) => ({ id: i, title: 'Så "öde" 🦊漢字' })) };
    expect(bytes(message)).toBeGreaterThan(LIMIT);
    const parts = inParts(message);
    expect(Math.max(...parts.map(bytes))).toBeLessThan(LIMIT);
    const whole = joinParts();
    expect(parts.map(whole).filter((m) => m !== undefined)).toEqual([message]);
  });

  it('drops a message with a missing part, and takes the next one', () => {
    const message = { text: 'a'.repeat(30000) };
    const parts = inParts(message);
    const whole = joinParts();
    expect([parts[0], parts[2]].map(whole)).toEqual([undefined, undefined]);
    expect(parts.map(whole).at(-1)).toEqual(message);
  });
});
