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
vi.mock('mqtt', async () => (await import('./fakeMqtt')).fakeMqtt);
const { resetFakeBroker, dropHost, published } = await import('./fakeMqtt');

const { joinRoom, openHost, iceServers, GRACE_MS, OPEN_TIMEOUT_MS, RELAY_AFTER_MS } = await import('./connection');

/** Lets the dynamic import of PeerJS in makePeer finish. */
const settle = async () => {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 10 && peers.length === 0; i++) await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  peers = [];
  resetFakeBroker();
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

  it('stays on the new link after an error on the old one', async () => {
    const { peer } = await joined();
    peer.conns[0].emit('error', new Error('glitch')); // Still open: closing it must not start another round.
    await vi.advanceTimersByTimeAsync(1000);
    peer.conns[1].up();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(peer.conns).toHaveLength(2);
    expect(peer.conns[1].open).toBe(true);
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

describe('a phone joining', () => {
  async function joining() {
    const statuses: string[] = [];
    const link = joinRoom('ABCD', 'm1', 'Pelle', { onStatus: (s) => statuses.push(s.kind), onView: () => {} });
    await settle();
    return { statuses, link };
  }

  it('tries again when the connection to the host never opens', async () => {
    const { statuses } = await joining();
    const peer = peers[0];
    peer.emit('open');
    expect(peer.conns).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS + 500);
    expect(peer.conns).toHaveLength(2);
    expect(statuses).not.toContain('reconnecting');
    peer.conns[1].up();
    expect(statuses.at(-1)).toBe('connected');
  });

  it('says why it is waiting when it keeps not getting through', async () => {
    const { statuses } = await joining();
    peers[0].emit('open');
    await vi.advanceTimersByTimeAsync((OPEN_TIMEOUT_MS + 3500) * 2);
    expect(statuses).toContain('stuck');
    expect(statuses).not.toContain('reconnecting');
  });

  it('starts over with a new peer when the PeerJS server never answers', async () => {
    await joining();
    expect(peers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS + 10);
    await settle();
    expect(peers[0].destroyed).toBe(true);
    expect(peers).toHaveLength(2);
  });
});

describe('the relay, when the direct link can\'t get through', () => {
  /** Lets the phone's PeerJS load, after the host's. */
  const phoneToo = async () => {
    for (let i = 0; i < 10 && peers.length < 2; i++) {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(0);
    }
  };

  it('gets a phone into the game through the relay', async () => {
    const got: { id: string; type: string }[] = [];
    const host = openHost('ABCD', { onStatus: () => {}, onMessage: (id, m) => got.push({ id, type: m.type }), onLeave: () => {} });
    await settle();
    const views: unknown[] = [];
    const statuses: string[] = [];
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: (s) => statuses.push(s.kind), onView: (v) => views.push(v) });
    await phoneToo();
    const phonePeer = peers[1];
    phonePeer.emit('open'); // On the PeerJS server, but the link never opens.
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS + 100);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    expect(got).toContainEqual({ id: 'm1', type: 'hello' });
    expect(statuses.at(-1)).toBe('connected');
    expect(phonePeer.destroyed).toBe(true); // The direct link is given up.
    host.broadcast({ type: 'state', view: { members: [] } as never });
    await vi.advanceTimersByTimeAsync(10);
    expect(views).toHaveLength(1);
  });

  it('tries the relay long before the direct link is given up', async () => {
    const got: string[] = [];
    openHost('ABCD', { onStatus: () => {}, onMessage: (_id, m) => got.push(m.type), onLeave: () => {} });
    await settle();
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: () => {}, onView: () => {} });
    await phoneToo();
    peers[1].emit('open');
    await vi.advanceTimersByTimeAsync(RELAY_AFTER_MS + 100);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    expect(got).toEqual(['hello']);
  });

  it('leaves the relay alone when the direct link opens in time', async () => {
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: () => {}, onView: () => {} });
    await settle();
    peers[0].emit('open');
    peers[0].conns[0].up();
    await vi.advanceTimersByTimeAsync(RELAY_AFTER_MS * 2);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    expect(published).toEqual([]);
    expect(peers[0].conns[0].open).toBe(true);
  });

  it('uses another broker when the first one can\'t be reached', async () => {
    const { BROKERS } = await import('./relay');
    resetFakeBroker([BROKERS[0]]);
    const got: string[] = [];
    openHost('ABCD', { onStatus: () => {}, onMessage: (_id, m) => got.push(m.type), onLeave: () => {} });
    await settle();
    const statuses: string[] = [];
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: (s) => statuses.push(s.kind), onView: () => {} });
    await phoneToo();
    peers[1].emit('open');
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS + 100);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    expect(got).toContain('hello');
    expect(statuses.at(-1)).toBe('connected');
  });

  it('says hello again when the host has forgotten the phone', async () => {
    const got: string[] = [];
    const handlers = { onStatus: () => {}, onMessage: (_id: string, m: { type: string }) => got.push(m.type), onLeave: () => {} };
    openHost('ABCD', handlers);
    await settle();
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: () => {}, onView: () => {} });
    await phoneToo();
    peers[1].emit('open');
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS + 100);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(100);
    expect(got.filter((t) => t === 'hello')).toHaveLength(1);
    dropHost(); // The host page reloads…
    await vi.advanceTimersByTimeAsync(1000);
    openHost('ABCD', handlers); // …and opens the room again.
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(6000);
    expect(got.filter((t) => t === 'hello')).toHaveLength(2);
  });

  it('closes the relay when the direct link makes it after all', async () => {
    resetFakeBroker();
    const statuses: string[] = [];
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: (s) => statuses.push(s.kind), onView: () => {} });
    await settle();
    const peer = peers[0];
    peer.emit('open');
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS + 500);
    peer.conns[1].up();
    expect(statuses.at(-1)).toBe('connected');
    expect(peer.destroyed).toBe(false);
  });
});

describe('ICE servers', () => {
  it('uses STUN and the PeerJS relay by default', () => {
    const urls = iceServers({}).flatMap((s) => s.urls);
    expect(urls.some((u) => u.startsWith('stun:'))).toBe(true);
    expect(urls).toContain('turn:eu-0.turn.peerjs.com:3478');
  });

  it('adds a relay of your own, before the PeerJS one', () => {
    const servers = iceServers({ VITE_TURN_URLS: 'turn:a.example:3478, turns:a.example:443', VITE_TURN_USERNAME: 'u', VITE_TURN_CREDENTIAL: 'p' });
    const mine = servers.findIndex((s) => String(s.urls).includes('a.example'));
    expect(servers[mine]).toEqual({ urls: ['turn:a.example:3478', 'turns:a.example:443'], username: 'u', credential: 'p' });
    expect(mine).toBeLessThan(servers.findIndex((s) => String(s.urls).includes('peerjs')));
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

  it('gets a game too big for one PeerJS message to the phone', async () => {
    const { link, phone } = await hosting();
    const c = phone();
    link.broadcast({ type: 'state', view: { members: [], code: 'x'.repeat(40000) } as never });
    expect(c.sent.length).toBeGreaterThan(1);
    expect(Math.max(...c.sent.map((m) => JSON.stringify(m).length))).toBeLessThan(16300);
    const views: { code: string }[] = [];
    joinRoom('ABCD', 'm1', 'Pelle', { onStatus: () => {}, onView: (v) => views.push(v) });
    for (let i = 0; i < 10 && peers.length < 2; i++) {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(0);
    }
    peers[1].emit('open');
    peers[1].conns[0].up();
    for (const m of c.sent) peers[1].conns[0].emit('data', m);
    expect(views.map((v) => v.code.length)).toEqual([40000]);
  });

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
