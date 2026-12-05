import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A stand-in for PeerJS: peers and connections that the test opens and drops by hand. */
type Handler = (...args: unknown[]) => void;
class Emitter {
  handlers = new Map<string, Handler[]>();
  on(event: string, fn: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers.get(event) ?? []) fn(...args);
  }
}
class FakeConn extends Emitter {
  open = false;
  sent: unknown[] = [];
  send(m: unknown) {
    this.sent.push(m);
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }
  /** Opens it, as when the WebRTC link comes up. */
  up() {
    this.open = true;
    this.emit('open');
  }
  /** The link drops by itself. */
  drop() {
    this.open = false;
    this.emit('close');
  }
}
class FakePeer extends Emitter {
  destroyed = false;
  disconnected = false;
  conns: FakeConn[] = [];
  reconnects = 0;
  constructor(public id?: string) {
    super();
    peers.push(this);
  }
  connect() {
    const c = new FakeConn();
    this.conns.push(c);
    return c;
  }
  reconnect() {
    this.reconnects++;
    this.disconnected = false;
    this.emit('open');
  }
  destroy() {
    this.destroyed = true;
  }
}
let peers: FakePeer[] = [];
vi.mock('peerjs', () => ({ Peer: FakePeer }));

const { joinRoom, openHost, GRACE_MS } = await import('./connection');

/** Lets the dynamic import of PeerJS in makePeer finish. */
const settle = async () => {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 10 && peers.length === 0; i++) await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  peers = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('a phone in a room', () => {
  async function joined() {
    const statuses: string[] = [];
    const link = joinRoom('ABCD', 'm1', 'Pelle', { onStatus: (s) => statuses.push(s.kind), onView: () => {} });
    await settle();
    const peer = peers[0];
    peer.emit('open');
    peer.conns[0].up();
    statuses.length = 0;
    return { statuses, link, peer };
  }

  it('shows nothing when the link drops for a moment', async () => {
    const { statuses, peer } = await joined();
    peer.conns[0].drop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(peer.conns).toHaveLength(2); // Tried again quickly.
    peer.conns[1].up();
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    expect(statuses).not.toContain('reconnecting');
  });

  it('says it is reconnecting once it has been away for a while', async () => {
    const { statuses, peer } = await joined();
    peer.conns[0].drop();
    await vi.advanceTimersByTimeAsync(GRACE_MS + 10);
    expect(statuses).toContain('reconnecting');
  });

  it('keeps an open link when only the PeerJS server goes away', async () => {
    const { statuses, peer } = await joined();
    peer.disconnected = true;
    peer.emit('error', { type: 'network' });
    peer.emit('disconnected');
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(peer.reconnects).toBe(1);
    expect(peer.conns).toHaveLength(1);
    expect(peer.conns[0].open).toBe(true);
    expect(statuses).toEqual([]);
  });
});

describe('the host', () => {
  async function hosting() {
    const left: string[] = [];
    const link = openHost('ABCD', { onStatus: () => {}, onMessage: () => {}, onLeave: (id) => left.push(id) });
    await settle();
    const peer = peers[0];
    const phone = () => {
      const c = new FakeConn();
      c.open = true;
      peer.emit('connection', c);
      c.emit('data', { type: 'hello', memberId: 'm1', name: 'Pelle' });
      return c;
    };
    return { left, link, phone };
  }

  it('keeps a phone that comes back within the grace period', async () => {
    const { left, phone } = await hosting();
    phone().drop();
    await vi.advanceTimersByTimeAsync(GRACE_MS / 2);
    phone();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(left).toEqual([]);
  });

  it('lets a phone go once it has been away for the grace period', async () => {
    const { left, phone } = await hosting();
    phone().drop();
    await vi.advanceTimersByTimeAsync(GRACE_MS - 10);
    expect(left).toEqual([]);
    await vi.advanceTimersByTimeAsync(20);
    expect(left).toEqual(['m1']);
  });
});
